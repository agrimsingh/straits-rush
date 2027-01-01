"""Rebuild the covering of a baked creature.

    tools/vehicles/coat/run.sh [id ...] [--variant c,d]

Without ids every creature is built; without --variant each gets its shipped look.
"""
import argparse, os, pickle, sys
import numpy as np
from scipy import ndimage
from scipy.spatial import cKDTree

from asset import Asset, GBuf, Mesh, Surface, components, hexc, lowpass, merge, mix, norm, ss, srgb, thin, LUM, ROOT
import atlas as AT
import grow as G
from grow import tangent
from ck.tex import fbm, stamp, _bin, cells as voronoi
from ck.feathers import _vanes

OUT = os.path.join(ROOT, 'public/__cursor/assets/vehicles/coat')
SRC = {'mika': 'vehicles/hero/heromika2/mika-medium.bin'}
CACHE = os.path.expanduser('~/.cache/coat')


class Body:
    """The main skin of a creature with per-vertex and per-texel views of it."""

    def __init__(self, a, pick=None, seed=1):
        self.a = a
        self.m = a.lods[0]
        self.comp = components(self.m)
        self.rng = np.random.default_rng(seed)
        self.is_body = self.comp == 0 if pick is None else pick(self)
        self.skin = self.m.sub(self.is_body[self.m.f].all(1))
        self.surf = Surface(self.skin)

    def gbuf(self, extra):
        self.g = GBuf(self.a, self.skin, extra, self.m.sub(~self.is_body[self.m.f].all(1)))
        return self.g

    def vtex(self, img, m=None):
        return self.a.tex(img, (m or self.skin).uv)

    def gear_dist(self, P, sel):
        """Distance to other parts of the model chosen by sel (per vertex of the full mesh)."""
        if not sel.any():
            return np.full(len(P), 9.0)
        o = Surface(self.m.sub(sel[self.m.f].all(1)), 0.004)
        return o.tree.query(P, workers=-1)[0]

    def at(self, A, t, b):
        return self.surf.at(A, t, b)


def carry(a, src):
    """Copy coat tags from the detailed mesh to the lower levels."""
    tree = cKDTree(src.v)
    for l in a.lods[1:]:
        _, i = tree.query(l.v, k=4)
        # prefer a neighbour facing the same way
        sc = (src.n[i] * l.n[:, None]).sum(-1) - np.linalg.norm(src.v[i] - l.v[:, None], axis=-1) * 20
        j = i[np.arange(len(l)), sc.argmax(1)]
        for k in ('c0', 'c1', 'c3'):
            setattr(l, k, getattr(src, k)[j].copy())


def subset(mesh, per, keep):
    """Keep some items of a packed batch of `per` vertices each."""
    return mesh.sub(keep[mesh.f[:, 0] // per])


def eye_dist(a, P):
    e = a.J['eyeR']
    q = P * [1, 1, 1]; q[:, 0] = np.abs(q[:, 0])
    return np.linalg.norm(q - e, axis=1)


def grade(c, target, src, sat=1.0):
    """Shift colours so that `src` lands on `target`."""
    return c * (hexc(target) / hexc(src))


def desat(c, k):
    l = (c @ LUM)[..., None]
    return np.maximum(l + (c - l) * k, 0)


def fur_stamps(b, P, N, weight, flow, L, W, density, height, rng, jitter=0.12):
    fw = weight[b.skin.f].mean(1)
    k = int((b.surf.area * fw).sum() * density)
    t, bb = b.surf.scatter(k, rng, fw)
    O, ON = b.at(b.skin.v, t, bb), norm(b.at(b.skin.n, t, bb))
    D = tangent(b.at(flow, t, bb) + rng.normal(0, jitter, (k, 3)), ON)
    l = (L(O) if callable(L) else np.full(k, L)) * rng.uniform(0.7, 1.3, k)
    w = (W(O) if callable(W) else np.full(k, W)) * rng.uniform(0.7, 1.3, k)
    return stamp(P, N, O - D * l[:, None] * 0.4, D, ON, l, w, rng.uniform(-1, 1, k), height, curl=rng.normal(0, 0.08, k), layer=rng.random(k))


def vane_stamps(P, N, O, D, ON, L, W, rng, point=0.4, fray=0.15):
    n = len(O)
    S = np.zeros((n, 15))
    S[:, 0:3], S[:, 3:6], S[:, 6:9] = O, D, ON
    S[:, 9], S[:, 10], S[:, 11] = L, W, rng.random(n) * 50
    S[:, 12], S[:, 13], S[:, 14] = rng.uniform(0, 0.1, n), rng.normal(0, 0.15, n), np.maximum(L * 0.3, W * 1.3)
    R = np.sqrt((L * 0.75) ** 2 + (W * 1.6) ** 2 + S[:, 14] ** 2)
    cell = float(np.median(R) * 2)
    start, bi = _bin(np.ascontiguousarray(O), R, cell)
    o = np.zeros((len(P), 9))
    _vanes(np.ascontiguousarray(P), np.ascontiguousarray(N), S, start, bi, cell, float(point), float(fray), o)
    return o


# ------------------------------------------------------------------ otter
def mika(a, var):
    import otter
    if var in otter.LOOKS:
        return otter.otter(a, var)
    b = Body(a); s = b.skin; rng = b.rng
    bold = var in ('b', 'd')
    wet = var in ('c', 'd')
    tailw = a.weight(s, 'tail')
    headw = a.weight(s, lambda n: n in ('head', 'neck') or n.startswith('ear'))
    flow = G.flow_field(a, s, head_from=(0, 0.99, -0.08), down=0.4)
    # old modelled tufts
    comp = b.comp
    fz = b.vtex(a.fuzz, b.m)
    cc = b.vtex(a.col, b.m) @ LUM
    cnt = np.bincount(comp)
    cmean = lambda x: (np.bincount(comp, x) / cnt)[comp]
    tuft = (comp > 0) & (cmean(fz) > 0.5) & (cmean(cc) < 0.2) & (cnt[comp] < 60) & (a.weight(b.m, lambda n: n.startswith('lid')) < 0.5)
    whisk = (comp > 0) & (cnt[comp] < 70) & (cmean(fz) < 0.1) & (cmean(b.m.v[:, 2]) < 0.05)
    gear = (comp > 0) & ~tuft & ~whisk
    g = b.gbuf(np.c_[tailw, headw, flow])
    P, N = g.P, g.N
    tl, hd, F = g.X[:, 0], g.X[:, 1], norm(g.X[:, 2:5])
    c, f, nt, r, ao = g.get(a.col), g.get(a.fuzz), g.get(a.nrm), g.get(a.rough), g.get(a.ao)
    mask = ss(0.2, 0.35, f)
    de = eye_dist(a, P)
    mask *= ss(0.014, 0.02, de)

    low = lowpass(g, c, mask, 14)
    lum = low @ LUM
    pale = ss(0.13, 0.3, lum)
    det = np.clip((c @ LUM) / np.maximum(lum, 1e-3), 0.5, 1.8)
    # Cooler, greyer brown after the photographs.
    target = mix(hexc({'a': '#4f4037', 'b': '#4c403a', 'c': '#4a3c33', 'd': '#463a34'}[var]) / hexc('#5a4231'), hexc('#b0a08c') / hexc('#c2b096'), pale)
    base = low * target
    if wet:
        # countershading: darker along the spine, paler toward the flanks
        dors = ss(0.55, 0.98, N[:, 1]) * (1 - pale)
        flank = ss(0.6, 0.0, N[:, 1]) * (1 - pale)
        base = base * (1 - 0.15 * dors + 0.3 * flank)[:, None]
    broad = fbm(P, 0.09, 3, 11) - 0.5
    damp = ss(0.42, 0.62, fbm(P, 0.07, 2, 5))
    if wet:
        damp = np.clip(0.35 + damp, 0, 1) if bold else damp * 0.8 + 0.2

    vf = ss(0.2, 0.35, b.vtex(a.fuzz))
    idx = np.nonzero(mask > 0.01)[0]
    size = lambda Q: np.where(Q[:, 2] > 0.4, 1.25, np.where(Q[:, 1] > 0.85, 0.75, 0.6))
    sc = (1.35 if bold else 1.0) * (1.3 if wet else 1.0)
    o1 = fur_stamps(b, P[idx], N[idx], vf, flow, lambda Q: 0.034 * size(Q) * sc, lambda Q: 0.0065 * size(Q) * sc, 90000 / sc ** 2, 0.5, rng)
    o2 = fur_stamps(b, P[idx], N[idx], vf, flow, lambda Q: 0.018 * size(Q), lambda Q: 0.0022 * size(Q), 400000, 0.35, rng, 0.2)
    clump = np.zeros(len(P)); tipv = np.zeros(len(P)); fine = np.zeros(len(P)); grad = np.zeros((len(P), 3))
    clump[idx] = np.clip(o1[:, 0], 0, 2.5) / 1.2 - 0.8 + 0.5 * o1[:, 4]
    tipv[idx] = ss(0.45, 0.95, o1[:, 5]) * (o1[:, 4] * 0.5 + 0.5)
    fine[idx] = o2[:, 4] * 0.6 + o2[:, 8] * 0.8
    grad[idx] = o1[:, 1:4] * 0.9 + o2[:, 1:4] * 0.6
    k = (1.3 if bold else 1.0) * (1.2 if wet else 1.0)
    nc = base * np.clip(1 + (0.3 * clump + 0.18 * fine) * k + (0.8 if wet else 0.5) * (det - 1) + 0.6 * broad - 0.25 * damp, 0.4, 1.9)[:, None]
    nc = nc + (tipv * (0.4 + 0.6 * damp) * 0.012 * k)[:, None] * [0.95, 0.97, 1.0]
    nr = np.clip(0.55 - 0.2 * damp - 0.1 * clump - 0.06 * tipv, 0.3, 0.8)
    nao = np.clip(ao * (0.92 + 0.12 * clump), 0, 1)
    nn = g.grad(grad * k)
    a._orig = a.col.copy()
    a.col = g.put(a.col, nc, mask); a.rough = g.put(a.rough, nr, mask); a.ao = g.put(a.ao, nao, mask); a.nrm = g.put(a.nrm, nn, mask)

    # tags
    vm = ss(0.2, 0.35, b.vtex(a.fuzz)) * ss(0.014, 0.022, eye_dist(a, s.v))
    vd = ss(0.42, 0.62, fbm(s.v, 0.07, 2, 5))
    G.mark(s, G.BASE_FUR, vm, flow, rough=0.5, spec=0.35 + 0.45 * vd)

    # grown clumps
    gd = b.gear_dist(s.v, gear)
    clear = ss(0.006, 0.02, gd) * ss(0.02, 0.035, eye_dist(a, s.v))
    ear = np.linalg.norm(np.c_[np.abs(s.v[:, 0]), s.v[:, 1:]] - a.J['earR'], axis=1)
    clear *= ss(0.012, 0.025, ear)
    face = ss(0.0, 0.07, s.v[:, 2])
    region = np.maximum(ss(0.3, 0.7, tailw), ss(0.5, 0.8, headw) * face * ss(0.9, 0.94, s.v[:, 1]))
    # nothing under the tail where it rests, nor inside the tail port
    region *= np.where(tailw > 0.5, ss(-0.6, -0.2, s.n[:, 1]) * ss(0.36, 0.48, s.v[:, 2]), 1)
    w = vm * clear * region
    istail = lambda Q: Q[:, 2] > 0.4
    sp = lambda Q: np.where(istail(Q), 0.0125, 0.0105) * (1.1 if bold else 1) * (1.3 if wet else 1)
    Q, QN, t, bb = G.scatter(b.surf, w, sp, rng)
    D = norm(b.at(flow, t, bb) + rng.normal(0, 0.13, Q.shape))
    T = istail(Q)
    L = np.where(T, 0.04, 0.024) * rng.uniform(0.75, 1.3, len(Q)) * sc
    L *= np.where(T, 1 - 0.4 * ss(1.0, 1.18, Q[:, 2]), 1)
    W = L * 0.3
    col, occ, _ = G.sample_col(a, b.surf, Q + tangent(D, QN) * L[:, None] * 0.3, 5)
    col = col * rng.uniform(0.75, 1.2, (len(Q), 1))
    if wet:
        # sleek coat: clumps gather toward the silhouette and lie flat on top
        keepc = rng.random(len(Q)) < (0.35 + 0.65 * ss(0.9, 0.4, QN[:, 1]))
        Q, QN, D, T, L, W, col, occ = (x[keepc] for x in (Q, QN, D, T, L, W, col, occ))
    lift = np.where(T, 0.10, 0.10) * rng.uniform(0.6, 1.5, len(Q)) * (1.5 if bold else 1)
    qd = ss(0.42, 0.62, fbm(Q, 0.07, 2, 5))
    if wet:
        qd = np.clip(0.3 + qd, 0, 1)
        W = L * 0.24
        lift = lift * (0.5 + 0.8 * ss(0.9, 0.4, QN[:, 1]))
    cards = G.blades(b.surf, Q, QN, D, L, W, lift, kind=G.FUR, cells=[AT.FUR, AT.FUR2, AT.FUR3], col=col, ao=np.clip(occ * 1.05, 0, 1),
                     rough=0.55 - 0.2 * qd, spec=0.35 + 0.5 * qd, rows=3, cols=2, curl=0.6, roll=0.25, sink=0.12, shade_mix=0.75, root_ao=0.6, rng=rng)
    rest = b.m.sub(~(b.is_body | tuft)[b.m.f].all(1))
    # nose leather and lids
    nose = (rest.v[:, 2] < 0.03) & (np.abs(rest.v[:, 0]) < 0.035) & (rest.v[:, 1] > 0.98) & (rest.v[:, 1] < 1.045)
    G.mark(rest, G.BASE_KERATIN, nose * 1.0, np.tile([0, 0, 1.0], (len(rest), 1)), rough=0.3, spec=0.6)
    full = merge([s, rest])
    carry(a, full)
    keep = rng.random(len(Q)) < 0.3
    a.lods = [merge([full, cards]), merge([a.lods[1], subset(cards, 6, keep)]), a.lods[2]]
    print('clumps', len(Q))
    if wet:
        return dict(spec=2.4 if bold else 1.8, sheen=1.2 if bold else 0.9, sss=0.5, back=0.8, width=0.2, detail=1.2,
                    tip=0.4 if bold else 0.3, ambient=1.0 if bold else 0.7, sheenColor='#e6e8ec', tipColor='#b0a8a2', sssColor='#ff9a70', root=0.7, cut=0.42)
    return dict(spec=1.3 if bold else 1.0, sheen=0.9 if bold else 0.7, sss=0.5, back=0.6, width=0.3, detail=1.3 if bold else 1.0,
                tip=0.35 if bold else 0.25, ambient=0.8 if bold else 0.6, sheenColor='#e6e8ec', tipColor='#a39890', sssColor='#ff9a70', root=0.65, cut=0.42)


# ------------------------------------------------------------------ pangolin
def boro_layout(k=1.0):
    os.makedirs(CACHE, exist_ok=True)
    fn = os.path.join(CACHE, f'boro2-{k}.pkl')
    if os.path.exists(fn):
        return pickle.load(open(fn, 'rb'))
    from creatures import boro
    got = {}
    orig, hl = boro.armor_layout, boro.harness_lines

    def grab(*x):
        lay, T = orig(*x); got['lay'] = lay; return lay, T

    def grab2(*x):
        got['H'] = hl(*x); return got['H']
    boro.armor_layout, boro.harness_lines = grab, grab2
    from ck.scales import Layout, _fn
    wrap = Layout.wrap

    def bigger(self, tr, size, **kw):
        f = _fn(size)
        kk = k if kw.get('name') in ('back', 'tail') else 1 + (k - 1) * 0.4
        if kw.get('name') == 'tail':
            kw['chevron'] = 0.35
        return wrap(self, tr, lambda t: f(t) * (kk if f(t) > 0.04 else 1 + (kk - 1) * 0.6), **kw)
    Layout.wrap = bigger
    try:
        boro.build()
    finally:
        Layout.wrap = wrap; boro.armor_layout, boro.harness_lines = orig, hl
    lay = got['lay']
    d = dict(S=lay.S, group=lay.group, names=lay.names, ang=lay.ang, u=lay.u, row=lay.row, lines=got['H']['lines'], pouch=got['H']['pouch'])
    pickle.dump(d, open(fn, 'wb'))
    return d


def shield(t, point=0.5):
    """Half width of a pangolin scale along its length: broad shoulders, rounded or bluntly pointed tip."""
    sh = 0.5
    up = 0.62 + 0.38 * np.sin(np.clip(t / sh, 0, 1) * np.pi / 2)
    x = np.clip((t - sh) / (1 - sh), 0, 1)
    rnd = np.sqrt(np.maximum(1 - x ** 2.4, 0))
    shp = (1 - x ** 1.7) ** 0.8
    return np.where(t < sh, up, rnd * (1 - point) + shp * point)


def plates(surf, C, D, N, L, W, lift, col, ao, rough, spec, rng, rows=6, cols=5, point=0.4, keel=1.0, bias=None, thick=0.06, dome=0.22):
    k = len(C)
    D = tangent(D, N)
    B = np.cross(D, N)   # so that cross(B, D) = N
    v = np.linspace(0, 1, rows)
    t = 0.2 + 0.8 * (1 - (1 - v) ** 1.25)
    x = np.sin(np.linspace(-1, 1, cols) * np.pi / 2)
    pt = np.broadcast_to(point, (k,))
    w = np.maximum(shield(t[None], pt[:, None]), 0.06)
    # small chips along the free edge
    chip = 1 - 0.06 * (rng.random((k, rows, 2)) < 0.25) * (t > 0.55)[None, :, None]
    side = x[None, None] * w[..., None] * np.where(x[None, None] > 0, chip[..., :1], chip[..., 1:])
    tt = np.broadcast_to(t[None, :, None], side.shape)
    along = (tt - 0.5) * L[:, None, None]
    across = side * W[:, None, None]
    Q = C[:, None, None] + D[:, None, None] * along[..., None] + B[:, None, None] * across[..., None]
    q, n, _ = surf.snap(Q.reshape(-1, 3))
    q, n = q.reshape(Q.shape), n.reshape(Q.shape)
    ok = (((n * N[:, None, None]).sum(-1) > 0.4) & (np.linalg.norm(q - Q, axis=-1) < W[:, None, None] * 1.2))[..., None]
    # plates are stiffer than the skin: blend toward the flat frame near the tip
    stiff = (0.1 + 0.25 * ss(0.5, 1, tt))[..., None]
    Qs = np.where(ok, q * (1 - stiff) + Q * stiff, Q)
    Ns = np.where(ok, norm(n + N[:, None, None]), N[:, None, None])
    kl = np.broadcast_to(keel, (k,))[:, None, None]
    rise = L[:, None, None] * (lift[:, None, None] * np.clip((tt - 0.25) / 0.75, 0, 1) ** 1.3 - 0.06 * np.clip(1 - (tt - 0.2) / 0.3, 0, 1) + 0.03)
    if bias is not None:
        rise = rise + bias[:, None, None]
    cam = W[:, None, None] * (dome * (1 - side ** 2) * 0.8 - 0.1 + 0.07 * kl * np.exp(-(side / 0.22) ** 2) * ss(0.3, 0.8, tt))
    Gp = Qs + Ns * (rise + cam)[..., None]
    # fold the rim under so the edge has thickness
    inner = Gp.copy()
    cen = Gp[:, rows // 2:rows // 2 + 1, cols // 2:cols // 2 + 1]
    edge = np.zeros((rows, cols), bool); edge[:, 0] = edge[:, -1] = edge[-1] = True
    th = (thick * W)[:, None, None, None]
    Gp2 = np.where(edge[None, ..., None], Gp - Ns * th + (cen - Gp) * 0.04, Gp)
    NN = G.grid_normals(Gp2)
    NN = np.where((NN * Ns).sum(-1, keepdims=True) < -0.2, -NN, NN)
    NN = norm(NN + Ns * 0.25)
    uv = np.stack([x[None, None].repeat(rows, 1).repeat(k, 0) * 0.5 + 0.5, tt], -1)
    vi = surf.vert(surf.near(C - D * L[:, None] * 0.2))
    A = ao[:, None, None] * (0.35 + 0.65 * ss(0.4, 0.8, tt)) * np.where(edge, 0.85, 1.0)
    return G.pack(Gp2, NN, uv, G.SCALE, rng.choice([AT.SCALE, AT.SCALE2, AT.SCALE3], k), rng.random(k), col, A, surf.m.j[vi], surf.m.w[vi],
                  rough, spec, 0.5, D)


def boro(a, var):
    from ck.scales import Layout
    from creatures.boro import LOOK, GUARD
    b = Body(a); s = b.skin; rng = b.rng
    bold = var in ('b', 'd')
    big = var in ('c', 'd')
    d = boro_layout({'a': 1.3, 'b': 1.45, 'c': 1.45, 'd': 1.65}[var])
    lay = Layout(3); lay.S, lay.group, lay.names, lay.ang, lay.u, lay.row = d['S'], d['group'], d['names'], d['ang'], d['u'], d['row']
    S = lay.S
    grp = np.array(lay.names)[lay.group]
    C, D, N, L, W = S[:, :3], S[:, 3:6], S[:, 6:9], S[:, 9].copy(), S[:, 10].copy()
    print('scales', len(S), {n: int((grp == n).sum()) for n in lay.names})

    # old rim plates
    comp = b.comp
    cnt = np.bincount(comp)
    dom = np.array([a.names[np.bincount(b.m.j[comp == i, 0]).argmax()] for i in range(comp.max() + 1)])
    old = (comp > 0) & np.isin(cnt[comp], [35, 70]) & ~np.char.startswith(dom[comp], 'foot')
    gear = (comp > 0) & ~old & ~np.char.startswith(dom[comp], 'eye') & ~np.char.startswith(dom[comp], 'lid') & ~np.char.startswith(dom[comp], 'foot')
    gtree = cKDTree(Surface(b.m.sub(gear[b.m.f].all(1)), 0.004).P)

    # palette after commons-118177925 and 182865867: grey-brown keratin, paler worn rims
    lo_c, hi_c = (hexc('#463a30'), hexc('#7a6856')) if not bold else (hexc('#544a42'), hexc('#8c7e70'))
    if big:
        lo_c, hi_c = (hexc('#463a2f'), hexc('#7c6a58')) if not bold else (hexc('#544a41'), hexc('#8e8072'))
    r1, r2 = rng.random(len(S)), rng.random(len(S))
    patch = fbm(C, 0.16, 2, 3)
    tone = np.clip(0.5 + (r1 - 0.5) * 0.7 + (patch - 0.5) * 1.6, 0, 1)
    col = mix(lo_c, hi_c, tone)
    col *= (1 + (r2 - 0.5)[:, None] * [0.12, 0, -0.12])
    col *= (1 - 0.25 * ss(0.5, 0.25, C[:, 1]))[:, None]

    # base maps: rebake with the same palette, and darken what lies under real plates
    g = b.gbuf(np.c_[a.weight(s, lambda n: n.startswith(('hand', 'fingers')))])
    P, PN = g.P, g.N
    c, r, ao, nt = g.get(a.col), g.get(a.rough), g.get(a.ao), g.get(a.nrm)
    o = lay.sample(P, PN, LOOK.shape)
    hit = o[:, 0] >= 0
    sid = np.maximum(o[:, 0].astype(int), 0)
    t, edge, gap = o[:, 1], o[:, 3], o[:, 4]

    # which scales become geometry
    tipP = C + D * L[:, None] * 0.45
    gd = np.minimum(gtree.query(C)[0], gtree.query(tipP)[0])
    gd = np.minimum(gd, gtree.query(C - D * L[:, None] * 0.2)[0])
    Bs = np.cross(N, D)
    for sg in (-1, 1):
        gd = np.minimum(gd, gtree.query(C + sg * Bs * W[:, None])[0])
    gd = gd - W * 0.3
    free = ss(0.0, 0.04, gd)
    under_tail = (grp == 'tail') & (N[:, 1] < -0.55)
    hidden = (grp == 'back') & (C[:, 1] < 0.5) & (N[:, 2] > -0.3)
    real = ~under_tail & ~hidden & ~np.char.startswith(grp, 'leg') & (gd > 0.0)
    real &= ~((grp == 'tail') & (C[:, 2] < 0.36))
    real &= ~((grp == 'back') & (N[:, 2] < -0.5) & (C[:, 1] < 0.7))

    occ = ss(0.0, 0.5, gap)
    rim = (1 - ss(0.03, 0.25, edge)) * ss(0.4, 0.7, t)
    nc = col[sid] * (0.55 + 0.5 * ss(0.2, 0.8, t))[:, None] * (0.6 + 0.4 * occ)[:, None] * (1 + 0.08 * o[:, 8])[:, None]
    nc = mix(nc, hexc('#b3a390'), rim * 0.5)
    nc = np.where(real[sid][:, None], nc * 0.45, nc)
    # bare skin: pinker grey
    skin = desat(c, 0.6) * 0.85
    hand = g.X[:, 0]
    e, wr = a.J['foreArmR'], a.J['handR']
    along = (np.c_[np.abs(P[:, 0]), P[:, 1:]] - wr) @ norm(e - wr)
    leather = ((hand > 0.3) | ((along < GUARD[1] + 0.005) & (np.linalg.norm(np.c_[np.abs(P[:, 0]), P[:, 1:]] - wr, axis=1) < 0.2) & (P[:, 1] > 0.45))).astype(float)
    bare = (~hit) & (leather < 0.5)
    out = np.where(hit[:, None], nc, np.where(bare[:, None], skin, c))
    a.col = g.put(a.col, out)
    a.ao = g.put(a.ao, np.where(hit, ao * np.where(real[sid], 0.6, 0.7 + 0.3 * occ), ao))
    a.rough = g.put(a.rough, np.where(hit, 0.5, r))

    vo = lay.sample(s.v, s.n, LOOK.shape)
    vh = vo[:, 0] >= 0
    vs = np.maximum(vo[:, 0].astype(int), 0)
    valong = (np.c_[np.abs(s.v[:, 0]), s.v[:, 1:]] - wr) @ norm(e - wr)
    vleath = (a.weight(s, lambda n: n.startswith(('hand', 'fingers'))) > 0.3) | ((valong < GUARD[1] + 0.005) & (np.linalg.norm(np.c_[np.abs(s.v[:, 0]), s.v[:, 1:]] - wr, axis=1) < 0.2) & (s.v[:, 1] > 0.45))
    G.mark(s, G.BASE_KERATIN, vh * 1.0, D[vs], rough=0.45, spec=0.4, extra=0.3)
    G.mark(s, G.BASE_SKIN, (~vh & ~vleath) * 1.0, D[vs], rough=0.6, spec=0.25, extra=0.0)

    i = np.nonzero(real)[0]
    grow_ = 1.15 if not bold else 1.2
    edge_t = (grp[i] == 'tail') & (np.abs(lay.ang[i]) > 65) & (np.abs(lay.ang[i]) < 120)
    lift = (0.07 if not bold else 0.11) * rng.uniform(0.8, 1.25, len(i)) * (0.3 + 0.7 * free[i]) + 0.05 * edge_t
    if big:
        lift = lift * (1.1 if not bold else 1.3)
    _, occ0, _ = G.sample_col(a, b.surf, C[i], 8)
    vao = np.clip(0.75 + 0.6 * (occ0 - 0.4), 0.55, 1.0)
    bias = S[i, 11] * 0.004 + rng.uniform(0, 0.0015, len(i))
    Di = norm(D[i] + rng.normal(0, 0.05, (len(i), 3)))
    args = (b.surf, C[i], Di, N[i], L[i] * grow_, W[i] * grow_, lift, col[i], vao, (0.48 if big else 0.36) + 0.16 * r2[i], (0.3 if big else 0.5) + 0.2 * r1[i])
    pt = np.where(edge_t, 0.85, 0.5 + 0.3 * r2[i])
    if big:
        # small plates on the head and arms need fewer segments
        fine = L[i] < 0.07
        parts = []
        for sel, (rw, cl) in ((~fine, (6, 5)), (fine, (4, 5))):
            sub = [x if n == 0 else x[sel] for n, x in enumerate(args)]
            parts.append(plates(*sub, rng, point=pt[sel], keel=S[i, 16][sel], bias=bias[sel], dome=0.3, thick=0.1, rows=rw, cols=cl))
        pl = merge(parts)
    else:
        pl = plates(*args, rng, point=pt, keel=S[i, 16], bias=bias)
    rest = b.m.sub(~(b.is_body | old)[b.m.f].all(1))
    full = merge([s, rest])
    carry(a, full)
    j = np.nonzero((grp[i] == 'tail') | ((grp[i] == 'back') & (C[i, 1] > 0.75)))[0]
    sub = [x if n == 0 else x[j] for n, x in enumerate(args)]
    pl1 = plates(*sub, rng, rows=3, cols=3, point=pt[j], bias=bias[j], thick=0.0)
    a.lods = [merge([full, pl]), merge([a.lods[1], pl1]), a.lods[2]]
    print('plates', len(i))
    if big:
        return dict(spec=0.8, sheen=0.5, sss=0.8, back=0.6, width=0.5, detail=1.3, tip=0.5, ambient=0.5,
                    sheenColor='#fff4e8', tipColor='#b4a492', sssColor='#ff9c78', root=0.35)
    return dict(spec=1.2 if bold else 1.0, sheen=0.5, sss=0.8, back=0.8, width=0.5, detail=1.2 if bold else 1.0, tip=0.5 if bold else 0.4, ambient=0.5,
                sheenColor='#fff4e8', tipColor='#b8a892', sssColor='#ff9c78', root=0.4)


# ------------------------------------------------------------------ hornbill
def vela(a, var):
    from creatures import vela as V
    b = Body(a); s = b.skin; rng = b.rng
    bold = var in ('b', 'd')
    # calm: deeper, matter head plumage without speckled highlights
    calm = {'f': 1.0, 'g': 0.6}.get(var, 0.0)
    tailv = var in ('e', 'f', 'g')
    big = var in ('c', 'd', 'e') or tailv
    comp = b.comp
    card = b.m.s[:, 3] > 0.5
    tailp = (comp > 0) & (a.weight(b.m, 'tail') > 0.5)
    billp = (comp > 0) & (b.m.v[:, 2] < 0.16) & (b.m.v[:, 1] > 0.93) & (np.abs(b.m.v[:, 0]) < 0.045) & (b.vtex(a.fuzz, b.m) < 0.05) & (np.bincount(comp)[comp] > 300)

    def flowf(P, N):
        L = V.HEAD.local(P); L[:, 0] = np.abs(L[:, 0])
        fl = V.HEAD.d(V.flow_head(L)); fl[P[:, 0] < 0, 0] *= -1
        z = P[:, 2]
        bf = norm(np.c_[np.sign(P[:, 0]) * 0.15, -0.5 * ss(0.0, 0.3, z) - 0.2, np.where(z < 0.15, -1.0, 1.0)])
        return norm(mix(bf, fl, ss(0.8, 0.84, P[:, 1])))
    flow = flowf(s.v, s.n)
    armw = a.weight(s, lambda n: 'Arm' in n or n.startswith(('hand', 'fingers')))
    g = b.gbuf(np.c_[armw])
    P, N = g.P, g.N
    c, f, r, ao = g.get(a.col), g.get(a.fuzz), g.get(a.rough), g.get(a.ao)

    def plume(P, f, arm):
        return ss(0.44, 0.48, f) * (arm < 0.5) * ((P[:, 1] > 0.84) | (P[:, 1] < 0.53))
    mask = plume(P, f, g.X[:, 0])
    vm = plume(s.v, b.vtex(a.fuzz), armw)
    low = lowpass(g, c, mask, 8)
    white = ss(0.1, 0.3, low @ LUM) * (P[:, 1] < 0.8)

    def fsize(Q):
        L = V.HEAD.local(Q)
        h = 0.03 + 0.03 * ss(0.5, -4.0, L[:, 2]) + 0.012 * ss(-3, -7, L[:, 1])
        return np.where(Q[:, 1] > 0.8, h * 0.8, 0.07) * (1.15 if bold else 1.0) * (1.3 if big else 1.0)

    # baked under-plumage
    idx = np.nonzero(mask > 0.01)[0]
    O, ON, t, bb = G.scatter(b.surf, vm, lambda Q: fsize(Q) * 0.32, rng, over=5)
    D = tangent(flowf(O, ON) + rng.normal(0, 0.12, O.shape), ON)
    Lb = fsize(O) * rng.uniform(0.85, 1.15, len(O))
    o = vane_stamps(P[idx], N[idx], O - D * Lb[:, None] * 0.5, D, ON, Lb, Lb * 0.26, rng, 0.55, 0.2)
    hit = o[:, 0] > 0
    sid = np.maximum(o[:, 0].astype(int) - 1, 0)
    rr = rng.random(len(O))[sid]
    occ = np.where(hit, 0.55 + 0.45 * ss(0, 0.5, o[:, 4]), 0.55)
    black = hexc('#2a2e34' if bold else '#24272c') if big else hexc('#1e2024')
    cream = hexc('#d8d3c8')
    base = mix(np.broadcast_to(black, c.shape), cream, white)
    nc = base.copy(); nr = r.copy(); nao = ao.copy(); grad = np.zeros((len(P), 3))
    nc[idx] = base[idx] * ((0.8 + 0.45 * rr) * (0.7 + 0.3 * occ) * (1 + 0.06 * o[:, 8]) * (0.85 + 0.3 * o[:, 1]))[:, None]
    nr[idx] = np.where(white[idx] > 0.5, 0.7, 0.42 + 0.1 * rr)
    nao[idx] = ao[idx] * occ
    grad[idx] = o[:, 5:8] * 0.8
    if calm:
        hm = (P[idx, 1] > 0.8)[:, None] * calm
        soft = black * 0.8 * ((0.92 + 0.16 * rr) * (0.85 + 0.15 * occ) * (0.92 + 0.16 * o[:, 1]))[:, None]
        nc[idx] = mix(nc[idx], soft, hm[:, 0])
        nr[idx] = mix(nr[idx], 0.62, hm[:, 0])
        nao[idx] = mix(nao[idx], ao[idx] * (0.5 + 0.5 * occ), hm[:, 0])
        grad[idx] *= 1 - 0.6 * hm
    a.col = g.put(a.col, nc, mask); a.rough = g.put(a.rough, nr, mask); a.ao = g.put(a.ao, nao, mask); a.nrm = g.put(a.nrm, g.grad(grad), mask)

    G.mark(s, G.BASE_FEATHER, vm, flow, rough=0.45, spec=0.5, extra=0.6)
    vw = ss(0.1, 0.3, b.vtex(a.col) @ LUM)
    s.c3[vm > 0, 2] *= 1 - vw[vm > 0]
    if calm:
        hv = (vm > 0) & (s.v[:, 1] > 0.8)
        s.c3[hv, 0] = 0.45 + 0.2 * calm; s.c3[hv, 1] = 0.5 - 0.3 * calm; s.c3[hv, 2] = 0.6 - 0.35 * calm

    # grown feathers
    gd = b.gear_dist(s.v, billp)
    w = vm * ss(0.004, 0.015, gd) * ss(0.025, 0.04, eye_dist(a, s.v))
    bare = s.v[(vm < 0.5) & (s.v[:, 1] > 0.95)]
    w *= ss(0.006, 0.016, cKDTree(bare).query(s.v)[0])
    w *= (s.v[:, 1] > 0.9) | (s.v[:, 2] > 0.3)
    Q, QN, t, bb = G.scatter(b.surf, w, lambda Q: fsize(Q) * 0.36, rng)
    L = fsize(Q) * rng.uniform(0.85, 1.25, len(Q))
    D = norm(flowf(Q, QN) + rng.normal(0, 0.14, Q.shape))
    col, occ0, _ = G.sample_col(a, b.surf, Q, 6)
    head = Q[:, 1] > 0.8
    wh = ((col @ LUM) > 0.15) & ~head
    Lh = V.HEAD.local(Q)
    nape = head & ((Lh[:, 2] < -1.8) | ((Lh[:, 1] < -3.5) & (Lh[:, 2] < 0)))
    # stop feathers running into the collar
    L = np.where(head, np.minimum(L, np.maximum(Q[:, 1] - 0.875, 0.015)), L)
    colr = np.where(wh[:, None], cream, black * 1.15) * rng.uniform(0.8, 1.3, (len(Q), 1))
    # crest bone keeps the startle ruffle
    vi = b.surf.vert(b.surf.near(Q))
    j, wt = s.j[vi].copy(), s.w[vi].copy()
    hi, ci = a.names.index('head'), a.names.index('crest')
    sw = (j == hi) & (nape & (Q[:, 1] > 0.95))[:, None]
    j[sw] = ci
    occ0 = np.clip(occ0 * 1.25, 0.5, 1)
    out = []
    groups = [
        (head & ~nape, dict(cells=[AT.CONTOUR, AT.CONTOUR2], lift=0.06, wf=0.3, rough=0.45, spec=0.5, extra=0.5, curl=0.7)),
        (nape, dict(cells=[AT.SHAG, AT.SHAG2, AT.HACKLE2], lift=0.11 if not bold else 0.16, wf=0.3, rough=0.48, spec=0.5, extra=0.5, curl=0.5)),
        (~head & ~wh, dict(cells=[AT.CONTOUR, AT.CONTOUR2], lift=0.08, wf=0.32, rough=0.45, spec=0.55, extra=0.8, curl=0.7)),
        (~head & wh, dict(cells=[AT.DOWN, AT.CONTOUR], lift=0.18, wf=0.34, rough=0.72, spec=0.2, extra=0.0, curl=0.4)),
    ]
    if calm:
        colr[head] = black * 0.95 * (1 + (colr[head, :1] / (black[0] * 1.15) - 1.05) * (1 - 0.6 * calm))
        D[head] = norm(mix(D[head], flowf(Q[head], QN[head]), 0.6 * calm))
        for _, kw in groups[:2]:
            kw.update(rough=kw['rough'] + 0.18 * calm, spec=0.5 - 0.3 * calm, extra=0.5 - 0.3 * calm)
    low1 = []
    for sel, kw in groups:
        n = sel.sum()
        if not n:
            continue
        lift = kw.pop('lift') * rng.uniform(0.7, 1.4, n) * (1.6 if big else 1); wf = kw.pop('wf') * (1.15 if big else 1)
        Lm = L[sel] * (1.25 if kw['cells'][0] == AT.SHAG else 1.0)
        k_ = calm if head[sel].all() else 0.0
        m = G.blades(b.surf, Q[sel], QN[sel], D[sel], Lm, Lm * wf, lift, kind=G.FEATHER, col=colr[sel], ao=occ0[sel], rows=4, cols=3,
                     camber=0.2, roll=0.15 * (1 - 0.6 * k_), sink=0.1, shade_mix=0.8 + 0.18 * k_, root_ao=0.6 + 0.2 * k_, rng=rng, jw=(j[sel], wt[sel]), **kw)
        out.append(m); low1.append(subset(m, 12, rng.random(n) < 0.35))

    rest = b.m.sub(~(b.is_body | card)[b.m.f].all(1))
    rc = components(rest)
    rtail = a.weight(rest, 'tail') > 0.5
    rbill = (np.bincount(rc)[rc] > 300) & ~rtail
    G.mark(rest, G.BASE_KERATIN, rbill * 1.0, np.tile([0, -0.2, -1.0], (len(rest), 1)), rough=0.3, spec=0.6, extra=0.8)
    tw = ss(0.1, 0.3, b.vtex(a.col, rest) @ LUM)
    if tailv:
        import more
        more.vela_tail(a, rest, rtail)
    G.mark(rest, G.BASE_FEATHER, rtail * 1.0, np.tile([0, 0, 1.0], (len(rest), 1)), rough=0.4 + 0.3 * tw, spec=0.7 - 0.4 * tw, extra=1 - tw)
    if tailv:
        s_ = rtail & (tw < 0.5)
        rest.c3[s_, 2] = 0.4; rest.c3[s_, 1] = 0.5
    # layered upper tail coverts over the root of the tail
    ts = Surface(rest.sub(rtail[rest.f].all(1)), 0.004)
    cov = []
    for row, (z, n, ln) in enumerate(((0.46, 5, 0.13), (0.50, 6, 0.11), (0.44, 4, 0.09)) if not tailv else ((0.56, 6, 0.16), (0.53, 7, 0.13), (0.50, 6, 0.11))):
        for q in range(n):
            x = (q - (n - 1) / 2) / ((n - 1) / 2)
            cov.append((x, z + rng.normal(0, 0.01), ln * rng.uniform(0.9, 1.1), row))
    top = ts.N[:, 1] > 0.5
    tp = ts.P[top]; ttree = cKDTree(tp[:, [0, 2]])
    cv = []
    for x, z, ln, row in cov:
        near = tp[np.abs(tp[:, 2] - z) < 0.02]
        half = (near[:, 0].max() - near[:, 0].min()) / 2; mid = (near[:, 0].max() + near[:, 0].min()) / 2
        p = tp[ttree.query([mid + x * half * 0.8, z])[1]]
        cv.append((p, norm([x * 0.25, 0, 1]), ln, row))
    cP = np.array([c_[0] for c_ in cv]); cD = np.array([c_[1] for c_ in cv]); cL = np.array([c_[2] for c_ in cv]); cR = np.array([c_[3] for c_ in cv])
    tsurf = Surface(rest.sub((rtail & (rest.n[:, 1] > 0.3))[rest.f].all(1)), 0.004)
    cm = G.blades(tsurf, cP, np.tile([0, 1.0, 0], (len(cP), 1)), cD, cL, 0.024 if not tailv else 0.026, np.array([0.07, 0.04, 0.1] if not tailv else [0.04, 0.07, 0.1])[cR], kind=G.FEATHER,
                  cells=[AT.CONTOUR, AT.CONTOUR2], col=black * 1.2 * rng.uniform(0.85, 1.2, (len(cP), 1)), ao=0.95, rough=0.38, spec=0.7, extra=1.0 if not tailv else 0.5,
                  rows=6, cols=3, camber=0.25, sink=0.03, curl=0.5, shade_mix=0.5, root_ao=0.6, rng=rng)
    full = merge([s, rest])
    carry(a, full)
    a.lods = [merge([full, *out, cm]), merge([a.lods[1], *low1, cm]), a.lods[2]]
    print('feathers', len(Q))
    if calm:
        return dict(spec=2.0 - 0.6 * calm, sheen=2.0 - 0.8 * calm, sss=0.5, back=1.5 - 0.6 * calm, width=0.4 + 0.2 * calm, detail=1.5 - 0.6 * calm, tip=0.6 - 0.35 * calm,
                    ambient=2.4 - 1.0 * calm, sheenColor='#dfe8f0', tipColor='#a0a8b4', sssColor='#ffb090', irid=1.2 - 0.3 * calm, iridA='#56788a', iridB='#5a5c90',
                    root=0.5 + 0.2 * calm, cut=0.45)
    if big:
        return dict(spec=2.6 if bold else 2.0, sheen=2.6 if bold else 2.0, sss=0.5, back=1.5, width=0.4, detail=1.5, tip=0.6, ambient=3.2 if bold else 2.4,
                    sheenColor='#dfe8f0', tipColor='#a0a8b4', sssColor='#ffb090', irid=1.6 if bold else 1.2, iridA='#56788a', iridB='#5a5c90', root=0.5, cut=0.45)
    return dict(spec=1.6 if bold else 1.2, sheen=1.3 if bold else 1.0, sss=0.5, back=0.8, width=0.35, detail=1.2, tip=0.35, ambient=1.8 if bold else 1.4,
                sheenColor='#dfe8f0', tipColor='#8a9098', sssColor='#ffb090', irid=1.0 if bold else 0.7, iridA='#4a7a80', iridB='#4c5a88', root=0.6, cut=0.45)


BUILDERS = dict(mika=mika, boro=boro, vela=vela)
SHIPPED = dict(mika='e', boro='c', vela='g', kip='e', lumi='e', brine='e')

if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('ids', nargs='*'); ap.add_argument('--variant')
    o = ap.parse_args()
    sys.modules["build"] = sys.modules[__name__]
    import more
    BUILDERS.update(kip=more.kip, lumi=more.lumi, brine=more.brine)
    for i in o.ids or SHIPPED:
        for v in o.variant.split(',') if o.variant else [None]:
            a = Asset(os.path.join(ROOT, 'public/__cursor/assets', SRC.get(i, f'vehicles/racers/{i}/{i}.bin')))
            k = BUILDERS[i](a, v or SHIPPED[i])
            a.write(os.path.join(OUT, f'{i}-{v}.bin' if v else f'{i}.bin'), k)
