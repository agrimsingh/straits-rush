"""Coverings for the junglefowl, colugo and mud crab."""
import os, sys
import numpy as np
from scipy import ndimage
from asset import GBuf, Surface, components, hexc, lowpass, merge, mix, norm, ss, LUM, HERE
import atlas as AT
import grow as G
from grow import tangent
from ck.tex import fbm, cells as voronoi, stamp


def H():
    import build
    return build


def comp_info(a, m, comp):
    cnt = np.bincount(comp)
    mean = lambda x: (np.bincount(comp, x) / cnt)[comp]
    return cnt[comp], mean


def n01(P, size, o=3, seed=0):
    return np.clip((fbm(P, size, o, seed) - 0.5) * 2.2 + 0.5, 0, 1)


def part_gbuf(a, m, sel, extra=None):
    keep = sel[m.f].all(1)
    return GBuf(a, m.sub(keep), extra, m.sub(~keep))


def flat_stamps(P, N, lo, hi, L, W, density, D, rng, height=0.5, jitter=0.15):
    """Fur stamps over a flat layout."""
    lo, hi = np.asarray(lo, float), np.asarray(hi, float)
    k = int(np.prod(hi - lo) * density)
    O = np.c_[lo + rng.random((k, 2)) * (hi - lo), np.zeros(k)]
    d = norm(np.tile([*D, 0.0], (k, 1)) + rng.normal(0, jitter, (k, 3)) * [1, 1, 0])
    l = L * rng.uniform(0.7, 1.3, k); w = W * rng.uniform(0.7, 1.3, k)
    return stamp(P, N, O - d * l[:, None] * 0.4, d, np.tile([0, 0, 1.0], (k, 1)), l, w, rng.uniform(-1, 1, k), height, curl=rng.normal(0, 0.08, k), layer=rng.random(k))


# ------------------------------------------------------------------ junglefowl
def kip(a, var):
    B = H()
    from creatures import kip_feathers as Kf, kip_head as Hd, kip_gear as Kg
    b = B.Body(a); s = b.skin; rng = b.rng; m = b.m
    bold = var in ('d', 'e')
    rich = var == 'e'
    cnt, mean = comp_info(a, m, b.comp)
    card = m.s[:, 3] > 0.5
    oldh = (b.comp > 0) & ~card & (cnt == 18) & (mean(m.v[:, 1]) > 0.8)

    def local(P):
        L = Hd.HEAD.local(P); L[:, 0] = np.abs(L[:, 0]); return L

    def masks(P, arm):
        L = local(P)
        hack = ss(-0.012, -0.008, Kg.collar_d(P)) * (arm < 0.5)
        face = Hd.face_mask(L, 0.0) * hack
        lobe = ss(1.05, 0.95, Hd.lobe_dist(L)) * (L[:, 0] > 1.2) * hack
        return np.clip(hack - face - lobe, 0, 1), face

    def flowf(P):
        h = ss(0.99, 1.05, P[:, 1])
        f = norm(np.c_[P[:, 0] * 4, -1 + 0.6 * h, 0.25 + 1.2 * h])
        return norm(mix(f, np.tile([0, 0.4, 1.0], (len(P), 1)), (P[:, 1] < 0.7) * 1.0))
    armw = a.weight(s, lambda n: 'Arm' in n or n.startswith(('hand', 'fingers')))
    rumpw = np.clip(s.s[:, 2] * 2, 0, 1)
    vm, vf = masks(s.v, armw)
    flow = flowf(s.v)
    G.mark(s, G.BASE_FEATHER, np.maximum(vm, rumpw), flow, rough=0.5, spec=0.45, extra=rumpw)
    G.mark(s, G.BASE_SKIN, vf, flow, rough=0.45, spec=0.35, extra=0.4)

    # radius of the neck around its axis
    axis_z = lambda y: np.interp(y, [0.8, 0.94, 1.0, 1.1], [0.195, 0.185, 0.18, 0.175])
    neck = s.sub(((s.v[:, 1] > 0.78) & (armw < 0.3))[s.f].all(1))
    ns = Surface(neck, 0.002)
    Q = ns.P
    ang = np.arctan2(Q[:, 0], -(Q[:, 2] - axis_z(Q[:, 1])))
    rad = np.hypot(Q[:, 0], Q[:, 2] - axis_z(Q[:, 1]))
    NA, NY, y0, y1 = 96, 90, 0.8, 1.14
    ia = ((ang % (2 * np.pi)) / (2 * np.pi) * NA).astype(int) % NA
    iy = np.clip(((Q[:, 1] - y0) / (y1 - y0) * NY).astype(int), 0, NY - 1)
    R = np.zeros((NA, NY)); np.maximum.at(R, (ia, iy), rad)
    idx = ndimage.distance_transform_edt(R == 0, return_distances=False, return_indices=True)
    R = ndimage.gaussian_filter(R[idx[0], idx[1]], 1.0, mode=('wrap', 'nearest'))
    rat = lambda A, Y: ndimage.map_coordinates(R, [(A % (2 * np.pi)) / (2 * np.pi) * NA - 0.5, (Y - y0) / (y1 - y0) * NY - 0.5], order=1, mode='grid-wrap')

    spec = [(1.115, 0.035, 22, 0.0055, 0), (1.1, 0.042, 28, 0.006, 0), (1.085, 0.05, 32, 0.0065, 0), (1.06, 0.065, 36, 0.007, 0),
            (1.035, 0.08, 40, 0.0072, 1), (1.01, 0.09, 42, 0.0075, 1), (0.985, 0.1, 44, 0.008, 2), (0.96, 0.11, 46, 0.0085, 2),
            (0.94, 0.1, 48, 0.009, 3), (0.915, 0.1, 48, 0.0095, 3)]
    K = 6; t = np.linspace(0, 1, K)
    SS, NN, WW, CC = [], [], [], []
    for r, (yy, L, n, hw, cell) in enumerate(spec):
        if rich:
            n, hw = int(n * 0.85), hw * 1.2
        A0 = (np.arange(n) + 0.5 * (r % 2) + rng.uniform(-0.25, 0.25, n)) / n * 2 * np.pi
        ys = yy + rng.uniform(-0.016, 0.016, n)
        Ls = L * 1.2 * rng.uniform(0.9, 1.15, n)
        cy = Kg.collar_y(A0)
        end = np.maximum(ys - Ls, cy + 0.005)
        if r >= len(spec) - 2:
            over = rng.uniform(-0.012, 0.01, n) + (rng.random(n) < 0.35) * rng.uniform(0.01, 0.024 if bold else 0.02, n)
            end = cy - over + (0.025 if r == len(spec) - 2 else 0)
        Y = ys[:, None] + (end - ys)[:, None] * t
        A = A0[:, None] + rng.normal(0, 0.06, (n, 1)) * t
        D = np.stack([np.sin(A), 0 * A, -np.cos(A)], -1)
        C = np.stack([0 * Y, Y, axis_z(Y)], -1)
        rr = rat(A.ravel(), Y.ravel()).reshape(n, K)
        for j in range(1, K):
            rr[:, j] = np.maximum(rr[:, j], rr[:, j - 1] - 0.004)
        Hp = C + D * rr[..., None]
        Lh = local(Hp[:, 0]); Lh2 = local(Hp[:, 1])
        ok = (Hd.face_mask(Lh, 0.2) < 0.1) & (Hd.lobe_dist(Lh) > 1.15) & (Hd.face_mask(Lh2, 0.2) < 0.3)
        layer = (len(spec) - r) * 0.0006
        flare = (0.005 if bold else 0.0035) * t ** 2 * rng.uniform(0.3, 1.6, (n, 1))
        lift = -0.004 + (0.0065 + layer) * ss(0, 0.35, t) + flare
        if rich:
            # a fuller cape that flares over the collar
            lift = lift + (0.002 + 0.006 * ss(1.08, 0.9, Y)) * ss(0, 0.6, t)
        SS.append((C + D * (rr + lift)[..., None])[ok]); NN.append(D[ok])
        WW.append(hw * rng.uniform(0.9, 1.15, n)[ok] * 1.15)
        CC.append(np.clip(cell + rng.integers(-1, 1, n) + (rng.random(n) < 0.5), 0, 3)[ok])
    S, SN, W, cell = map(np.concatenate, (SS, NN, WW, CC))
    k = len(S)
    c0 = np.array([hexc(h[0]) for h in Kf.HACKLE])[cell]; c1 = np.array([hexc(h[1]) for h in Kf.HACKLE])[cell]
    c0 = c0 * 0.55 + c1 * 0.45
    colr = c0[:, None, None] + (c1 - c0)[:, None, None] * ss(0.0, 0.8, t)[None, :, None, None]
    colr = np.repeat(colr * rng.uniform(0.9, 1.1, (k, 1, 1, 1)) * [0.92, 1.04, 1.1], 3, 2)
    if rich:
        # deeper copper at the nape, brighter gold toward the tips, as in inat-113527374
        g0 = ss(1.1, 0.9, S[:, :, 1])
        c0 = mix(np.broadcast_to(hexc('#7e3010'), (k, 3)).copy(), hexc('#a8561a'), g0[:, 0])
        c1 = mix(np.broadcast_to(hexc('#b85a1c'), (k, 3)).copy(), hexc('#d69430'), g0[:, -1])
        colr = c0[:, None, None] + (c1 - c0)[:, None, None] * ss(0.1, 0.9, t)[None, :, None, None]
        colr = np.repeat(colr * rng.uniform(0.85, 1.12, (k, 1, 1, 1)), 3, 2)
    vi = ns.vert(ns.near(S[:, 0]))
    hk = G.ribbons(S, SN, W, kind=G.FEATHER, cells=[AT.LANCE, AT.LANCE, AT.LANCE2, AT.LANCE3] if not rich else [AT.LANCE, AT.LANCE2, AT.LANCE2, AT.LANCE3], col=colr, ao=1.0, jw=(neck.j[vi], neck.w[vi]),
                   rough=0.42, spec=0.6, camber=0.2, shade_mix=0.8 if not rich else 0.72, root_ao=0.75 if not rich else 0.68, rng=rng, taper=[0.8, 1, 1, 0.9, 0.75, 0.5])
    G.follow_skin(ns, hk)

    # dark coverts over the rump, where the sickles spring
    w2 = (rumpw > 0.5) * (s.n[:, 1] > -0.3) * (s.v[:, 2] > 0.4)
    Q2, N2, _, _ = G.scatter(b.surf, w2 * 1.0, 0.018, rng)
    k2 = len(Q2)
    L2 = rng.uniform(0.07, 0.12, k2)
    D2 = norm(np.c_[Q2[:, 0] * 4, np.full(k2, 0.6), np.ones(k2)] + rng.normal(0, 0.1, (k2, 3)))
    cv = G.blades(b.surf, Q2, N2, D2, L2, L2 * 0.2, 0.1, kind=G.FEATHER, cells=[AT.LANCE, AT.HACKLE], col=hexc('#0c1412') * rng.uniform(0.8, 1.3, (k2, 1)),
                  ao=0.9, rough=0.45, spec=0.4, extra=0.8, rows=4, cols=3, camber=0.25, roll=0.2, sink=0.1, curl=0.3, shade_mix=0.6, root_ao=0.6, rng=rng, follow=False)

    # extra shorter sickles fill the fan between the main plumes
    S3, N3, W3 = [], [], []
    for sg in (1, -1):
        for x, top, ln in ((0.048, 0.745, 1.08), (0.105, 0.68, 0.95)) + (((0.07, 0.715, 1.02),) if rich else ()):
            path = [(sg * 0.012, 0.45, 0.41), (sg * 0.022, 0.52, 0.53), (sg * x * 0.6, top - 0.11, 0.61), (sg * x * 0.9, top - 0.015, 0.73),
                    (sg * x, top, 0.85), (sg * x, top - 0.04, ln - 0.08), (sg * x, top - 0.1, ln)]
            S3.append(Kf.resample(path, 14)); N3.append(np.tile(norm([sg * 0.8, 1.0, 0.3] if not rich else [sg * 0.6, 1.0, 0.6]), (14, 1))); W3.append(0.034 if not rich else 0.038)
    S3, N3, W3 = np.array(S3), np.array(N3), np.array(W3)
    tt = np.linspace(0, 1, 14)
    prof = np.maximum(Kf.profile(tt, 0.35), 0.05)
    root = a.names.index('root')
    jw3 = (np.tile([root, 0, 0, 0], (len(S3), 1)), np.tile([1.0, 0, 0, 0], (len(S3), 1)))
    ex = G.ribbons(S3, N3, W3, kind=G.FEATHER, cells=[AT.FLIGHT], col=np.tile(hexc('#0e1a16' if not rich else '#0a100e'), (len(S3), 1)), ao=0.95, jw=jw3, rough=0.45, spec=0.4 if not rich else 0.25,
                   extra=np.broadcast_to(((0.4 + 0.6 * ss(0.15, 0.5, tt)) * (0.7 if rich else 1))[None, :, None], (len(S3), 14, 3)), camber=0.15, shade_mix=0.5, root_ao=0.6, rng=rng, taper=prof)

    keep = ~(b.is_body | oldh)
    rest = m.sub(keep[m.f].all(1))
    rc = components(rest)
    rcard = rest.s[:, 3] > 0.5
    rfl = a.weight(rest, lambda n: n == 'comb' or n.startswith('jiggle')) > 0.5
    rcnt, rmean = comp_info(a, rest, rc)
    rbill = (rcnt > 140) & (rmean(rest.v[:, 2]) < 0.1) & (rmean(rest.v[:, 1]) > 1.0) & (rmean(a.tex(a.fuzz, rest.uv)) < 0.1)
    # flow along each plume
    F = tangent(norm(np.c_[rest.v[:, 0] * 2, 0.9 - 2.2 * ss(0.6, 1.1, rest.v[:, 2]), np.ones(len(rest))]), rest.n)
    G.mark(rest, G.BASE_FEATHER, rcard * 1.0, F, rough=0.45, spec=0.4, extra=np.maximum(rest.s[:, 0], 0.6))
    G.mark(rest, G.BASE_SKIN, rfl * 1.0, np.tile([0, 1.0, 0], (len(rest), 1)), rough=0.45, spec=0.4, extra=0.7)
    G.mark(rest, G.BASE_KERATIN, rbill * 1.0, np.tile([0, 0, -1.0], (len(rest), 1)), rough=0.35, spec=0.5, extra=0.5)

    # a deeper, less uniform red on the comb and wattles
    g = part_gbuf(a, rest, rfl)
    c = g.get(a.col)
    mot = n01(g.P, 0.03, 3, 4)
    a.col = g.put(a.col, B.desat(c, 0.85) * (0.72 + 0.3 * mot)[:, None])

    full = merge([s, rest])
    B.carry(a, full)
    a.lods = [merge([full, hk, cv, ex]), merge([a.lods[1], B.subset(hk, K * 3, rng.random(k) < 0.3), ex]), a.lods[2]]
    print('hackles', k, 'coverts', k2)
    if rich:
        return dict(spec=1.6, sheen=0.5, sss=0.8, back=0.8, width=0.3, detail=1.3, tip=0.25, ambient=0.4,
                    sheenColor='#ffe8c8', tipColor='#c0a880', sssColor='#ff7050', irid=1.15, root=0.75, cut=0.45, cull=1, ramp=1)
    return dict(spec=1.8 if bold else 1.4, sheen=0.7, sss=0.8, back=0.8, width=0.35, detail=1.2, tip=0.3, ambient=0.7,
                sheenColor='#ffe8c8', tipColor='#b8a080', sssColor='#ff7050', irid=1.0, root=0.8, cut=0.45, cull=1, ramp=1)


# ------------------------------------------------------------------ colugo
def colugo_coat(P, seed=0, scale=1.0, marks=1.0, across=None):
    """Grey-olive colugo fur: soft mottling, fine wavy barring and a few pale lichen marks."""
    Q = P / scale + seed * 3.1
    n = len(P)
    warp = np.c_[fbm(Q, 0.06, 2, 1), fbm(Q, 0.06, 2, 2), fbm(Q, 0.06, 2, 3)] - 0.5
    R = Q + warp * 0.07
    big, mid, grit = n01(R, 0.12, 3, 4), n01(R, 0.04, 3, 5), fbm(Q, 0.01, 2, 9)
    c = mix(np.broadcast_to(hexc('#5a574b'), (n, 3)).copy(), hexc('#8a8572'), ss(0.1, 0.9, big))
    c = mix(c, hexc('#6e6f58'), ss(0.4, 0.9, n01(Q, 0.09, 2, 6)) * 0.4)
    c = mix(c, hexc('#45423a'), ss(0.55, 0.95, mid) * 0.45)
    ax = across if across is not None else Q[:, 1]
    bar = np.sin((ax + warp[:, 0] * 0.08 + (mid - 0.5) * 0.02) * 2 * np.pi / 0.022)
    c = c * (1 + 0.13 * bar * (0.4 + 0.6 * ss(0.2, 0.8, mid)))[:, None] * (0.88 + 0.24 * grit)[:, None]
    rag = (mid - 0.5) * 0.35 + (grit - 0.5) * 0.4
    ce = voronoi(R, 0.1, 8)
    brk = fbm(R, 0.016, 2, 12)
    p = ss(0.36, 0.2, ce[:, 0] + rag) * (ce[:, 2] > 0.62) * (0.6 + 0.4 * ss(0.35, 0.6, brk))
    c = mix(c, hexc('#c2bdae'), p * 0.75 * marks)
    ce = voronoi(Q + warp * 0.02, 0.03, 7)
    fl = ss(0.24, 0.12, ce[:, 0] + (grit - 0.5) * 0.2) * (ce[:, 2] > 0.7)
    return mix(c, hexc('#cfc9b6'), fl * 0.8 * marks)


def deepen(c, low, k):
    """Raise local contrast around a blurred copy."""
    return np.maximum(low * 0.95 + (c - low) * k, 0)


def lichen(c, P, seed, amt=1.0):
    """A few soft-edged pale patches and crisp cream flecks."""
    Q = P + seed * 2.7
    warp = (np.c_[fbm(Q, 0.04, 2, 61), fbm(Q, 0.04, 2, 62), fbm(Q, 0.04, 2, 63)] - 0.5) * 0.05
    grit = fbm(Q, 0.008, 2, 64) - 0.5
    ce = voronoi(Q + warp, 0.11, 65)
    p = ss(0.33, 0.2, ce[:, 0] + grit * 0.4) * (ce[:, 2] > 0.7) * (0.5 + 0.5 * ss(0.35, 0.6, fbm(Q, 0.015, 2, 66)))
    c = mix(c, hexc('#c8c3b0'), p * 0.6 * amt)
    ce = voronoi(Q + warp * 0.4, 0.035, 67)
    fl = ss(0.26, 0.16, ce[:, 0] + grit * 0.2) * (ce[:, 2] > 0.78)
    return mix(c, hexc('#d8d2be'), fl * 0.85 * amt)


def lumi(a, var):
    B = H()
    from creatures.lumi import head_flow
    from creatures.lumi_head import HEAD
    from creatures import lumi_gear as LG
    b = B.Body(a); s = b.skin; rng = b.rng; m = b.m
    bold = var in ('d', 'e')
    rich = var == 'e'
    k = 1.3 if bold else 1.0
    card = m.s[:, 3] > 0.5
    flow = norm(mix(G.flow_field(a, s), head_flow(s.v), ss(0.82, 0.9, s.v[:, 1])))
    g = b.gbuf(np.c_[flow])
    P, N = g.P, g.N
    c, f, ao = g.get(a.col), g.get(a.fuzz), g.get(a.ao)
    mask = ss(0.6, 0.75, f) * ss(0.03, 0.045, B.eye_dist(a, P))
    vm = ss(0.6, 0.75, b.vtex(a.fuzz))
    idx = np.nonzero(mask > 0.01)[0]
    size = lambda Q: np.where(Q[:, 1] > 0.86, 0.75, 1.1)
    o1 = B.fur_stamps(b, P[idx], N[idx], vm, flow, lambda Q: 0.035 * size(Q), lambda Q: 0.007 * size(Q), 90000, 0.5, rng, 0.15)
    o2 = B.fur_stamps(b, P[idx], N[idx], vm, flow, lambda Q: 0.018 * size(Q), lambda Q: 0.0028 * size(Q), 300000, 0.35, rng, 0.2)
    clump = np.zeros(len(P)); fine = np.zeros(len(P)); grad = np.zeros((len(P), 3))
    clump[idx] = np.clip(o1[:, 0], 0, 2.5) / 1.2 - 0.8 + 0.5 * o1[:, 4]
    fine[idx] = o2[:, 4] * 0.6 + o2[:, 8] * 0.8
    grad[idx] = o1[:, 1:4] * 0.8 + o2[:, 1:4] * 0.6

    hd = ss(0.84, 0.9, P[:, 1])
    L = HEAD.local(P); L[:, 0] = np.abs(L[:, 0])
    base = mix(colugo_coat(P, 0, 1.0), mix(colugo_coat(P, 5, 0.7, 0.5), hexc('#a39c88'), 0.3), hd)
    belly = (1 - hd) * ss(-0.2, -0.7, N[:, 2]) * ss(0.13, 0.09, np.abs(P[:, 0])) * (P[:, 2] > 0.03)
    throat = hd * ss(-2.4, -4.2, L[:, 1]) * ss(-4, 0, L[:, 2])
    base = mix(base, hexc('#aaa08c'), np.maximum(belly, throat) * 0.7)
    # keep the overall brightness of the original coat
    sel = mask > 0.5
    gain = np.clip((c[sel] @ LUM).mean() / (base[sel] @ LUM).mean(), 0.7, 1.3)
    # keep the original markings, deepen them and lay the new pile over
    low = lowpass(g, c, mask, 16)
    old = deepen(c, low, 1.5)
    nc = mix(old, base * gain, 0.25) * 0.92 * np.clip(1 + (0.3 * clump + 0.18 * fine) * k, 0.45, 1.7)[:, None]
    nc = lichen(nc, P, 0, 1 - 0.6 * hd)
    a.col = g.put(a.col, nc, mask); a.nrm = g.put(a.nrm, g.grad(grad * 1.3 * k), mask); a.ao = g.put(a.ao, np.clip(ao * (0.93 + 0.1 * clump), 0, 1), mask)
    G.mark(s, G.BASE_FUR, vm, flow, rough=0.75, spec=0.25)

    def vest_clear(P):
        """Distance outside the vest."""
        th = np.arctan2(np.abs(P[:, 0]), -(P[:, 2] - LG.ZC)) / np.pi
        d = np.maximum(LG.LO(th) - P[:, 1], P[:, 1] - LG.HI(th))
        far = np.hypot(P[:, 0], P[:, 2] - LG.ZC)
        return np.where((far > 0.19) & (P[:, 1] < 0.8), 1.0, d)

    L = HEAD.local(s.v); L[:, 0] = np.abs(L[:, 0])
    ear = np.linalg.norm(np.c_[np.abs(s.v[:, 0]), s.v[:, 1:]] - a.J['earR'], axis=1)
    w = vm * ss(3.5, 1.5, L[:, 2]) * ss(0.03, 0.045, B.eye_dist(a, s.v)) * ss(0.015, 0.025, ear)
    w *= ss(0.42, 0.5, s.v[:, 1]) * (s.v[:, 2] > -0.1) * (vest_clear(s.v) > 0.005)
    Q, QN, t, bb = G.scatter(b.surf, w, lambda Q: np.where(Q[:, 1] > 0.86, 0.0105, 0.013), rng)
    D = tangent(b.at(flow, t, bb) + rng.normal(0, 0.15, Q.shape), QN)
    Ln = np.where(Q[:, 1] > 0.86, 0.024, 0.036) * rng.uniform(0.75, 1.3, len(Q)) * (1.15 if bold else 1) 
    # fur above the vest stops at its edge
    vc = vest_clear(Q)
    above = Q[:, 1] > 0.75
    Ln = np.where(above, np.minimum(Ln, np.maximum(vc + 0.004, 0.008)), Ln)
    ok = (vest_clear(Q + D * Ln[:, None]) > -0.004) & (vc > 0.008)
    Q, QN, D, Ln = Q[ok], QN[ok], D[ok], Ln[ok]
    col, occ, _ = G.sample_col(a, b.surf, Q, 2)
    kw = dict(kind=G.FUR, cells=[AT.PLUSH, AT.PLUSH2], rough=0.75, spec=0.25, rows=3, cols=2, curl=0.5, roll=0.25, sink=0.12, shade_mix=0.85, root_ao=0.75, rng=rng)
    cards = G.blades(b.surf, Q, QN, D, Ln, Ln * 0.36, (0.13 if rich else 0.11) * rng.uniform(0.6, 1.4, len(Q)) * k, col=col * 0.95 * rng.uniform(0.85, 1.12, (len(Q), 1)), ao=np.clip(occ, 0, 1), **kw)

    rest = m.sub(~(b.is_body | card)[m.f].all(1))
    rf = ss(0.5, 0.7, a.tex(a.fuzz, rest.uv))
    G.mark(rest, G.BASE_FUR, rf, G.flow_field(a, rest), rough=0.75, spec=0.25)

    # tail web: both faces share texels
    tw = a.weight(rest, 'tail') > 0.5
    top = tw & (rest.n[:, 1] > 0)
    others = rest.sub(~tw[rest.f].all(1))
    tm = rest.sub(top[rest.f].all(1))
    gt = GBuf(a, tm, None, others)
    T = np.c_[gt.P[:, 0], gt.P[:, 2], np.zeros(len(gt.P))]; TN = np.tile([0, 0, 1.0], (len(T), 1))
    lo, hi = T[:, :2].min(0) - 0.03, T[:, :2].max(0) + 0.03
    o = flat_stamps(T, TN, lo, hi, 0.05, 0.009, 60000, (0, 1), rng)
    o3 = flat_stamps(T, TN, lo, hi, 0.025, 0.004, 200000, (0, 1), rng, 0.35)
    cl = np.clip(o[:, 0], 0, 2.5) / 1.2 - 0.8 + 0.5 * o[:, 4]
    told = gt.get(a.col)
    tc = colugo_coat(T, 9, 1.0, 1.0, across=T[:, 1])
    tc = lichen(mix(deepen(told, lowpass(gt, told, np.ones(len(told)), 10), 1.4), tc * (told @ LUM).mean() / (tc @ LUM).mean(), 0.3), T, 3) * (0.88 if rich else 0.75)
    if rich:
        tc = lichen(tc, T, 11)
    # the tail itself shows as a darker line down the middle
    tc = tc * (1 - 0.2 * np.exp(-(T[:, 0] / 0.025) ** 2))[:, None]
    tc = tc * np.clip(1 + (0.28 * cl + 0.24 * o3[:, 8]) * k, 0.5, 1.6)[:, None]
    to3 = lambda v: np.c_[v[:, 0], np.zeros(len(v)), v[:, 1]]
    a.col = gt.put(a.col, tc)
    a.nrm = gt.put(a.nrm, gt.grad(to3(o[:, 1:4] * 0.9 + o3[:, 1:4] * 0.6) * k))
    a.ao = gt.put(a.ao, np.clip(gt.get(a.ao) * ((0.97 if rich else 0.85) + 0.15 * cl), 0, 1))
    G.mark(rest, G.BASE_FUR, tw * 1.0, np.tile([0, 0, 1.0], (len(rest), 1)), rough=0.75, spec=0.25)
    rest.c1[tw, :3] = norm(np.c_[rest.v[tw, 0] * 2, np.zeros(tw.sum()), np.ones(tw.sum())]) * 0.5 + 0.5

    ts = Surface(tm, 0.004)
    Q2, N2, _, _ = G.scatter(ts, ss(0.42, 0.5, tm.v[:, 2]), 0.013, rng)
    D2 = norm(np.c_[Q2[:, 0] * 1.5, np.zeros(len(Q2)), np.ones(len(Q2))] + rng.normal(0, 0.12, Q2.shape))
    L2 = 0.04 * rng.uniform(0.75, 1.3, len(Q2)) * (1.15 if bold else 1)
    # let tips cross the edge only a little
    dist = ts.tree.query(Q2 + D2 * L2[:, None])[0]
    L2 = np.maximum(L2 - np.maximum(dist - 0.012, 0), 0.015)
    c2, oc2, _ = G.sample_col(a, ts, Q2, 2)
    tcards = G.blades(ts, Q2, N2, D2, L2, L2 * 0.36, 0.08 * rng.uniform(0.6, 1.4, len(Q2)) * k, col=c2 * 0.92 * rng.uniform(0.85, 1.12, (len(Q2), 1)), ao=np.clip(oc2, 0, 1), **kw)

    # membrane: repaint in its own flat layout, one face only
    web = a.weight(rest, 'web') > 0.5
    for side in ('webFlankR', 'webCapeR'):
        fm = (a.weight(rest, side) > 0.5)[rest.f].all(1)
        _, first = np.unique(np.round(rest.uv[rest.f[fm]].mean(1) * 4000), axis=0, return_index=True)
        one = np.zeros(len(rest.f), bool); one[np.nonzero(fm)[0][first]] = True
        gw = GBuf(a, rest.sub(one), None, rest.sub(~web[rest.f].all(1)))
        yy, xx = np.nonzero(gw.cov)
        Wq = np.c_[xx, yy, np.zeros(len(xx))] * 0.0022
        WN = np.tile([0, 0, 1.0], (len(Wq), 1))
        ow = flat_stamps(Wq, WN, Wq[:, :2].min(0) - 0.03, Wq[:, :2].max(0) + 0.03, 0.05, 0.01, 40000, (0.3, 1), rng)
        cw = np.clip(ow[:, 0], 0, 2.5) / 1.2 - 0.8 + 0.5 * ow[:, 4]
        old = gw.get(a.col)
        wc = colugo_coat(Wq, 3 if 'Flank' in side else 4, 1.3, 1.0)
        wc = wc * np.clip((old @ LUM).mean() / (wc @ LUM).mean(), 0.7, 1.3)
        a.col = gw.put(a.col, lichen(mix(deepen(old, lowpass(gw, old, np.ones(len(old)), 12), 1.4), wc, 0.25), Wq * 0.8, 6) * 0.92 * np.clip(1 + 0.25 * cw * k, 0.5, 1.6)[:, None])
    G.mark(rest, G.BASE_FUR, web * 1.0, np.tile([0, -1.0, 0], (len(rest), 1)), rough=0.75, spec=0.25)

    full = merge([s, rest])
    B.carry(a, full)
    a.lods = [merge([full, cards, tcards]), merge([a.lods[1], B.subset(cards, 6, rng.random(len(Q)) < 0.3), B.subset(tcards, 6, rng.random(len(Q2)) < 0.3)]), a.lods[2]]
    print('clumps', len(Q), len(Q2), 'gain', gain)
    if rich:
        return dict(spec=0.7, sheen=0.7, sss=0.4, back=0.5, width=0.7, detail=1.2, tip=0.25, ambient=0.8,
                    sheenColor='#eef0e6', tipColor='#a0a094', sssColor='#ffd0b0', root=0.75, cut=0.42, cull=1)
    return dict(spec=0.7, sheen=0.6, sss=0.4, back=0.5, width=0.7, detail=1.0, tip=0.2, ambient=0.6,
                sheenColor='#eef0e6', tipColor='#a0a094', sssColor='#ffd0b0', root=0.78, cut=0.42, cull=1)


# ------------------------------------------------------------------ mud crab
def brine(a, var):
    B = H()
    sys.path.append(os.path.join(HERE, '..', 'brine'))
    import carapace as C
    from layout import CARA
    m = a.lods[0]; comp = components(m)
    cnt, mean = comp_info(a, m, comp)
    shell = (mean(a.tex(a.fuzz, m.uv)) < 0.1) & (mean(a.tex(a.rough, m.uv)) > 0.15) & (cnt > 200)
    b = B.Body(a, pick=lambda b: shell); s = b.skin; rng = b.rng
    bold = var in ('d', 'e')
    rich = var == 'e'
    k = 1.4 if bold else 1.0
    isbody = (comp[np.unique(m.f[shell[m.f].all(1)])] == 0) * 1.0
    g = b.gbuf(np.c_[isbody])
    P = g.P
    c, r, ao, nt = g.get(a.col), g.get(a.rough), g.get(a.ao), g.get(a.nrm)
    body = g.X[:, 0] > 0.5

    M = C.maps()
    Lc = CARA.local(P); Q = Lc[:, [0, 2]]
    edge = -M.at(M.d, Q); rel = M.at(M.relief, Q)
    mid = (M.at(M.top, Q) + M.at(M.bot, Q)) * 0.5
    seam = Lc[:, 1] - (mid * ss(0, 12, edge) - 2.5 * ss(2, 14, edge))
    dors = ss(-0.6, 0.4, seam) * body

    warp = np.c_[fbm(P, 0.08, 2, 21), fbm(P, 0.08, 2, 22), fbm(P, 0.08, 2, 23)] - 0.5
    Pw = P + warp * 0.06
    big, med, fine = n01(Pw, 0.12, 3, 3), n01(Pw, 0.04, 3, 4), n01(P, 0.014, 2, 5)
    # deeper olive-brown cuticle with marbled mottling
    deep, olive, moss = hexc('#2e3019'), hexc('#56552c'), hexc('#6e6a38')
    nc = mix(np.broadcast_to(deep, c.shape).copy(), olive, ss(0.1, 0.9, big))
    nc = mix(nc, moss, ss(0.5, 0.95, med) * 0.6)
    groove = ss(0.0, -0.7, rel)
    high = ss(0.5, 1.8, rel)
    nc = mix(nc, deep * 0.6, groove * 0.7)
    nc = mix(nc, hexc('#74703e'), high * 0.45 * k)
    # pale flecks gathered toward the rear margin
    v = voronoi(Pw, 0.022, 4)
    rear = ss(5, -15, Q[:, 1])
    fleck = ss(0.32, 0.15, v[:, 0] + (fine - 0.5) * 0.2) * (v[:, 2] > 0.75 - 0.15 * rear)
    nc = mix(nc, hexc('#8c8650'), fleck * 0.35 * k)
    # fine parallel lines along the rear lip
    lip = ss(5, 1, edge) * ss(-12, -20, Q[:, 1])
    lines = 0.5 + 0.5 * np.sin(edge * 5)
    nc = nc * (1 + 0.25 * (lines - 0.5) * lip)[:, None]
    nc = mix(nc, hexc('#6a5234'), ss(6, 0.5, edge) * 0.4)
    keepd = np.clip((c @ LUM) / np.maximum(lowpass(g, c, body * 1.0, 6) @ LUM, 1e-3), 0.6, 1.5)
    out = mix(c, nc * keepd[:, None], dors * 0.85)
    # limbs: marbling and a touch less saturation
    lc = c * np.clip(1 + (0.5 * (med - 0.5) + 0.3 * (big - 0.5)) * k, 0.6, 1.5)[:, None]
    out = mix(out, lc, (~body) * 1.0)
    out = mix(out, c * np.clip(1 + 0.5 * (med - 0.5) * k, 0.6, 1.5)[:, None], body * (1 - dors))

    # wet patches and drier, scuffed ones
    wetp = ss(0.35, 0.7, n01(Pw, 0.09, 3, 31))
    nr = np.clip(r + (0.08 - 0.2 * wetp) * k * (0.5 + 0.5 * body) - 0.03 * dors, 0.16, 0.8)
    if rich:
        # deeper marbling over the whole shell and a wetter film
        out = out * np.clip(1 + 0.5 * (big - 0.5) + 0.3 * (med - 0.5), 0.65, 1.4)[:, None]
        out = mix(out, out * [1.0, 1.05, 0.9], body * 1.0)
        nr = np.clip(nr, 0.2, 0.8)
    # broad undulation of the cuticle breaks up reflections
    h = (0.003 * (n01(Pw, 0.09, 2, 41) - 0.5) + 0.0006 * (med - 0.5)) * k * (0.4 + 0.6 * dors)
    h = h + 0.004 * rel * dors * k + 0.0008 * lines * lip * dors
    a.col = g.put(a.col, out); a.rough = g.put(a.rough, nr); a.nrm = g.put(a.nrm, g.bump(nt, h))
    a.ao = g.put(a.ao, ao * (1 - 0.25 * groove * dors))

    vr = b.vtex(a.rough)
    G.mark(s, G.BASE_KERATIN, np.ones(len(s)), np.tile([0, 0, 1.0], (len(s), 1)), rough=vr, spec=np.clip(0.85 - vr, 0.3, 0.65) * (0.8 + 0.2 * isbody), extra=0.5)

    # setae fringing the legs and the lower rear margin
    legs = a.weight(s, lambda n: n.startswith(('leg', 'thigh', 'shin')))
    Lv = CARA.local(s.v); ev = -M.at(M.d, Lv[:, [0, 2]])
    fringe = isbody * (ev < 4) * (Lv[:, 2] < -2) * (Lv[:, 1] < 0.5) * (Lv[:, 1] > -5)
    gd = b.gear_dist(s.v, ~shell & (cnt > 500))
    w = np.maximum(legs * 0.4, fringe * 0.5) * ss(0.005, 0.02, gd)
    Qb, QN, t, bb = G.scatter(b.surf, w, 0.012, rng)
    D = norm(np.c_[Qb[:, 0], np.full(len(Qb), -0.8), np.full(len(Qb), 0.3)] + rng.normal(0, 0.25, Qb.shape))
    L = 0.022 * rng.uniform(0.7, 1.4, len(Qb))
    col, occ, _ = G.sample_col(a, b.surf, Qb, 4)
    br = G.blades(b.surf, Qb, QN, D, L, L * 0.4, 0.3, kind=G.FUR, cells=[AT.WISP, AT.PLUSH], col=col * 1.1, ao=np.clip(occ, 0, 1), rough=0.7, spec=0.2,
                  rows=2, cols=2, curl=0.0, roll=0.5, sink=0.1, shade_mix=0.8, rng=rng, follow=False)
    rest = m.sub(~shell[m.f].all(1))
    full = merge([s, rest])
    B.carry(a, full)
    a.lods = [merge([full, br]), a.lods[1], a.lods[2]]
    a.h['material'] = dict(a.h['material'], nightFill=1.1 if rich else 0.8)
    print('bristles', len(Qb), 'dorsal', dors.mean())
    if rich:
        return dict(spec=1.2, sheen=0.5, sss=0.7, back=0.5, width=0.5, detail=1.0, tip=0.2, ambient=0.6,
                    sheenColor='#f4f0e8', tipColor='#a09080', sssColor='#ff9060', root=0.7, cut=0.4, cull=1, wet=0.9, fill=0.8)
    return dict(spec=1.2, sheen=0.5, sss=0.7, back=0.5, width=0.5, detail=1.0, tip=0.2, ambient=0.6,
                sheenColor='#f4f0e8', tipColor='#a09080', sssColor='#ff9060', root=0.7, cut=0.4, cull=1, wet=1.2 if bold else 0.8, fill=0.6)


# ------------------------------------------------------------------ hornbill tail
def vela_tail(a, rest, rtail):
    """Give each tail feather a rounded section, a shaded overlap and a softer, worn white tip."""
    rng = np.random.default_rng(7)
    rc = components(rest)
    ids = np.unique(rc[rtail])
    # local u, v of every feather from its atlas cell
    luv = np.zeros((len(rest), 2)); white = np.zeros(len(rest), bool); layer = np.zeros(len(rest))
    mid = rest.v[rtail & (rest.v[:, 2] > 0.9), 0].mean()
    for i in ids:
        q = rc == i
        uv = rest.uv[q]
        luv[q] = (uv - uv.min(0)) / (uv.max(0) - uv.min(0))
        white[q] = (a.tex(a.col, uv) @ LUM).max() > 0.2
        tipv = rest.v[q][luv[q][:, 1] > 0.8]
        layer[q] = abs(tipv[:, 0].mean() - mid)
    # which uv axis runs along the feather
    q = rc == ids[0]
    if abs(np.corrcoef(luv[q, 0], rest.v[q, 2])[0, 1]) > abs(np.corrcoef(luv[q, 1], rest.v[q, 2])[0, 1]):
        luv = luv[:, ::-1].copy()
    if np.corrcoef(luv[q, 1], rest.v[q, 2])[0, 1] < 0:
        luv[:, 1] = 1 - luv[:, 1]
    top = rtail & (rest.n[:, 1] > 0)
    keep = top[rest.f].all(1)
    g = GBuf(a, rest.sub(keep), luv[np.unique(rest.f[keep])], rest.sub(~rtail[rest.f].all(1)))
    u, v = g.X[:, 0] * 2 - 1, g.X[:, 1]
    au = np.abs(u)
    c, ao = g.get(a.col), g.get(a.ao)
    wh = ss(0.08, 0.3, c @ LUM)
    ph = v * 40 - au * 3
    n = n01(np.c_[ph * 0.5, np.sign(u) * 5, au * 1.2 + (wh.mean())], 1.0, 3, 3)
    broad = n01(np.c_[v * 8, u * 0.8, np.zeros(len(v))], 1.0, 2, 4)
    # each vane is lit along its shaft and falls into shadow under its neighbour
    sect = 1.0 - 0.3 * ss(0.3, 1.0, au)
    shaft = np.exp(-(u / 0.12) ** 2)
    wc = hexc('#c6c0b3') * (sect * (0.8 + 0.32 * n) * (0.88 + 0.2 * broad))[:, None]
    wc = wc * (1 - 0.18 * ss(0.9, 1.0, v))[:, None]
    bc = hexc('#1e2126') * ((0.6 + 0.6 * sect) * (0.8 + 0.4 * n))[:, None] + (0.012 * shaft)[:, None]
    a.col = g.put(a.col, mix(bc, wc, wh))
    a.ao = g.put(a.ao, np.clip(ao * (0.6 + 0.4 * sect), 0, 1))
    # rounded section in the normal map: across direction in world space
    across = np.c_[np.ones(len(v)), np.zeros(len(v)), np.zeros(len(v))]
    sgn = np.sign(np.corrcoef(g.P[:, 0], u)[0, 1]) or 1
    a.nrm = g.put(a.nrm, g.grad(-across * (sgn * u * 0.5)[:, None] + np.c_[np.zeros(len(v)), np.zeros(len(v)), (n - 0.5) * 0.5]))

    # deepen the camber and the steps between feathers
    order = np.argsort(np.argsort([layer[rc == i][0] for i in ids])) // 2
    for i, k in zip(ids, order):
        q = rc == i
        x = luv[q, 0] * 2 - 1; t = luv[q, 1]
        P = rest.v[q].copy()
        P[:, 1] -= 0.006 * x ** 2 * ss(0.1, 0.5, t)
        P[:, 1] -= 0.003 * k * ss(0.2, 0.6, t)
        P[:, 1] += rng.normal(0, 0.003) * ss(0.5, 1, t)
        rest.v[q] = P
    return rest
