"""Dense, plush coat for the smooth-coated otter."""
import numpy as np
from scipy import ndimage
from asset import hexc, lowpass, merge, mix, norm, ss, LUM
import atlas as AT
import grow as G
from grow import tangent
from ck.tex import fbm

LOOKS = {
    'e': dict(tone='#524036', keep=0.15, strand=0.16, len=0.7, round=0.6, occ=0.3, bump=0.2, value=1.08, plush=(1.1, 0.5, 0.5, 0.5)),
    'f': dict(tone='#504036', keep=0.1, strand=0.15, len=0.6, round=0.7, occ=0.35, bump=0.15, value=1.12, plush=(1.25, 0.6, 0.6, 0.45)),
    'g': dict(tone='#544136', keep=0.35, strand=0.17, len=0.8, round=0.6, occ=0.3, bump=0.3, value=1.08, smooth=0.7, plush=(1.0, 0.5, 0.5, 0.55)),
}


def strands(seed, across, along, n=1024, warp=6.0):
    """Tileable field of combed strands running down the rows, unit variance."""
    rng = np.random.default_rng(seed)
    f = ndimage.gaussian_filter(rng.standard_normal((n, n)), (along, across), mode='wrap')
    f /= f.std()
    w = ndimage.gaussian_filter(rng.standard_normal((n, n)), 40, mode='wrap'); w /= w.std()
    y, x = np.mgrid[0:n, 0:n].astype(float)
    f = ndimage.map_coordinates(f, [y, x + w * warp], order=1, mode='wrap')
    return f / f.std()


def sample(f, x, y):
    return ndimage.map_coordinates(f, [y, x], order=1, mode='wrap')


class Tail:
    """Centre line and half width of the tail along its length."""

    def __init__(self, V):
        z = np.linspace(0.25, V[:, 2].max(), 60)
        lo, hi, mid = [], [], []
        for q in z:
            s = V[np.abs(V[:, 2] - q) < 0.025]
            if len(s) < 4:
                s = V[np.argsort(np.abs(V[:, 2] - q))[:12]]
            lo.append(s[:, 0].min()); hi.append(s[:, 0].max()); mid.append((s[:, 1].min() + s[:, 1].max()) / 2)
        sm = lambda v: ndimage.gaussian_filter1d(np.array(v), 1.5, mode='nearest')
        self.z, self.lo, self.hi, self.mid = z, sm(lo), sm(hi), sm(mid)

    def frame(self, P):
        lo, hi, mid = (np.interp(P[:, 2], self.z, v) for v in (self.lo, self.hi, self.mid))
        return np.clip((P[:, 0] - (lo + hi) / 2) / np.maximum((hi - lo) / 2, 0.008), -1, 1), P[:, 1] - mid

    def round(self, P, N, w, k):
        """Shading normals of a rounder section than the flattened mesh."""
        u, _ = self.frame(P)
        a = np.clip(u, -1, 1) * 1.25
        R = norm(np.c_[np.sin(a), np.cos(a), N[:, 2] * 0.8])
        t = w * k * ss(-0.3, 0.3, N[:, 1]) * ss(0.3, 0.45, P[:, 2])
        return norm(mix(N, R, t))


def otter(a, var):
    import build as B
    o = LOOKS[var]
    b = B.Body(a); s = b.skin; rng = b.rng
    tailw = a.weight(s, 'tail')
    headw = a.weight(s, lambda n: n in ('head', 'neck') or n.startswith('ear'))
    flow = G.flow_field(a, s, head_from=(0, 0.99, -0.08), down=0.4)
    comp = b.comp
    fz = b.vtex(a.fuzz, b.m); cc = b.vtex(a.col, b.m) @ LUM
    cnt = np.bincount(comp)
    cmean = lambda x: (np.bincount(comp, x) / cnt)[comp]
    tuft = (comp > 0) & (cmean(fz) > 0.5) & (cmean(cc) < 0.2) & (cnt[comp] < 60) & (a.weight(b.m, lambda n: n.startswith('lid')) < 0.5)
    whisk = (comp > 0) & (cnt[comp] < 70) & (cmean(fz) < 0.1) & (cmean(b.m.v[:, 2]) < 0.05)
    gear = (comp > 0) & ~tuft & ~whisk
    tail = Tail(s.v[tailw > 0.5])

    g = b.gbuf(np.c_[tailw, headw])
    P, N = g.P, g.N
    tl, hd = g.X[:, 0], g.X[:, 1]
    c, f, nt, ao = g.get(a.col), g.get(a.fuzz), g.get(a.nrm), g.get(a.ao)
    mask = ss(0.2, 0.35, f) * ss(0.014, 0.02, B.eye_dist(a, P))

    low = lowpass(g, c, mask, 14)
    low = mix(low, lowpass(g, c, mask, 30), ss(0.5, 0.9, tl) * 0.7)
    lum = low @ LUM
    pale = ss(0.13, 0.3, lum)
    det = np.clip((c @ LUM) / np.maximum(lum, 1e-3), 0.5, 1.8)
    # Keep the value of the original coat and move only its hue.
    tone = hexc(o['tone']) / hexc('#5a4231')
    tone = tone / ((tone * hexc('#5a4231')) @ LUM / (hexc('#5a4231') @ LUM)) * o['value']
    base = low * mix(tone, hexc('#b8a894') / hexc('#c2b096'), pale)

    # Combed strands in the coordinates of each part: along the tail, down the back of the head.
    u, _ = tail.frame(P)
    ang = np.arctan2(P[:, 0], P[:, 2] - 0.16)
    tx, ty = u * 82 + P[:, 0] * 250, P[:, 2] * 1000
    hx, hy = ang * 110, -P[:, 1] * 1000 + P[:, 2] * 400
    ox, oy = (P[:, 0] + P[:, 2]) * 700, -P[:, 1] * 1000
    X = np.where(tl > 0.5, tx, np.where(hd > 0.5, hx, ox)); Y = np.where(tl > 0.5, ty, np.where(hd > 0.5, hy, oy))
    ln = o['len']
    big, mid, fine = strands(1, 6, 40 * ln, warp=10), strands(2, 2.6, 18 * ln), strands(3, 1.2, 8 * ln, warp=3)
    st = sample(big, X, Y) * 0.25 + sample(mid, X, Y) * 0.7 + sample(fine, X, Y) * 0.5
    st = np.clip(st / st.std(), -2.2, 2.2)
    broad = (fbm(P, 0.1, 2, 11) - 0.5) * 2

    top = ss(0.3, 0.8, tl) * ss(-0.3, 0.3, N[:, 1])
    flank = ss(0.35, 1.05, np.abs(u)) * top
    root = ss(0.52, 0.36, P[:, 2]) * top
    shade = 1 - o['occ'] * flank - 0.25 * root + 0.15 * (1 - ss(0.0, 0.7, np.abs(u))) * top
    # a little rounding on the back of the head
    side = ss(0.05, 0.11, np.abs(P[:, 0])) * ss(0.4, 0.8, hd) * ss(0.12, 0.2, P[:, 2])
    shade = shade * (1 - 0.5 * o['occ'] * side) * (1 - 0.12 * ss(0.3, 0.8, hd) * (1 - pale))

    k = o['strand'] * np.where(tl > 0.5, 1.0, 0.8)
    val = np.clip(1 + k * st + o['keep'] * (det - 1) + 0.08 * broad, 0.5, 1.7)
    nc = base * (val * shade)[:, None]
    nr = np.clip(0.6 - 0.06 * st - 0.1 * (det - 1), 0.4, 0.8)
    # The original occlusion carries coarse streaks; keep only its broad shading.
    aos = mix(ao, lowpass(g, ao, mask, 10), o.get('smooth', 0.85))
    nao = np.clip(aos * (1 - 0.25 * flank) * (0.98 + 0.04 * st), 0, 1)
    nn = g.bump(nt * o['bump'], st * 0.0005)
    a.col = g.put(a.col, nc, mask); a.rough = g.put(a.rough, nr, mask); a.ao = g.put(a.ao, nao, mask); a.nrm = g.put(a.nrm, nn, mask)

    vm = ss(0.2, 0.35, b.vtex(a.fuzz)) * ss(0.014, 0.022, B.eye_dist(a, s.v))
    vu, _ = tail.frame(s.v)
    crown = ss(0.75, 0.1, np.abs(vu)) * ss(0.5, 0.9, tailw) * ss(0.2, 0.6, s.n[:, 1]) * ss(0.4, 0.6, s.v[:, 2])
    G.mark(s, G.BASE_FUR, vm, flow, rough=0.5, spec=np.where(tailw > 0.5, 0.7, 0.4), extra=crown)
    s.n = tail.round(s.v, s.n, tailw, o['round'])
    b.surf.N = norm(b.surf.at(s.n, b.surf.t, b.surf.b))

    # Short pile along the flanks softens the outline.
    w = vm * ss(0.5, 0.8, tailw) * ss(0.7, 0.9, np.abs(vu)) * ss(-0.6, -0.2, s.n[:, 1]) * ss(0.42, 0.52, s.v[:, 2])
    w *= ss(0.006, 0.02, b.gear_dist(s.v, gear))
    Q, QN, t, bb = G.scatter(b.surf, w, 0.009, rng)
    qu, _ = tail.frame(Q)
    D = norm(np.c_[np.sign(qu) * 0.12, np.zeros(len(Q)), np.ones(len(Q))] + rng.normal(0, 0.08, Q.shape))
    L = 0.032 * rng.uniform(0.75, 1.25, len(Q)) * (1 - 0.45 * ss(0.95, 1.18, Q[:, 2]))
    col, occ, _ = G.sample_col(a, b.surf, Q + tangent(D, QN) * L[:, None] * 0.3, 5)
    col = col * rng.uniform(0.95, 1.1, (len(Q), 1))
    lift = 0.08 * rng.uniform(0.7, 1.3, len(Q))
    cards = G.blades(b.surf, Q, QN, D, L, L * 0.3, lift, kind=G.FUR, cells=[AT.PLUSH, AT.PLUSH2], col=col, ao=np.clip(occ, 0, 1),
                     rough=0.6, spec=0.6, rows=3, cols=2, curl=0.7, roll=0.1, sink=0.1, shade_mix=1.0, root_ao=0.9, rng=rng)
    rest = b.m.sub(~(b.is_body | tuft)[b.m.f].all(1))
    nose = (rest.v[:, 2] < 0.03) & (np.abs(rest.v[:, 0]) < 0.035) & (rest.v[:, 1] > 0.98) & (rest.v[:, 1] < 1.045)
    G.mark(rest, G.BASE_KERATIN, nose * 1.0, np.tile([0, 0, 1.0], (len(rest), 1)), rough=0.3, spec=0.6)
    full = merge([s, rest])
    B.carry(a, full)
    for l in a.lods[1:]:
        l.n = tail.round(l.v, l.n, a.weight(l, 'tail'), o['round'])
    keep = rng.random(len(Q)) < 0.3
    a.lods = [merge([full, cards]), merge([a.lods[1], B.subset(cards, 6, keep)]), a.lods[2]]
    print('clumps', len(Q))
    return dict(spec=0.7, sheen=0.35, sss=0.5, back=0.5, width=0.6, detail=0.7, tip=0.1, ambient=0.3,
                sheenColor='#f4ece6', tipColor='#a89888', sssColor='#ff9a70', root=0.9, cut=0.42, plush=list(o['plush']))
