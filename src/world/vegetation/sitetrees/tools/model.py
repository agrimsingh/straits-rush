"""Grow the trees of Commerce Street: kauri pines and flame trees. Each form has its own branching habit.
Foliage fills leafy masses at the branch ends with sprays of the shared `hero-b` atlases; sprays.json copies their layout."""
import json, math, os
import numpy as np
from scipy import ndimage as ndi

SPRAYS = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'sprays.json')))
MEAN = np.array([0.052, 0.073, 0.034])
UP = np.array([0.0, 1, 0])


def unit(v):
    return v / (np.linalg.norm(v, axis=-1, keepdims=True) + 1e-9)


class Mesh:
    def __init__(s):
        s.P, s.N, s.U, s.C, s.W, s.I, s.n = [], [], [], [], [], [], 0

    def add(s, P, N, U, C, W, I):
        s.P.append(P); s.N.append(N); s.U.append(U); s.C.append(C); s.W.append(W); s.I.append(np.asarray(I) + s.n); s.n += len(P)

    def done(s):
        return [np.concatenate(x) for x in (s.P, s.N, s.U, s.C, s.W, s.I)]


def tube(m, pts, rad, sides, v, H, flare=0.0, knot=0.0, tile=1.3):
    pts = np.asarray(pts); k = len(pts)
    T = unit(np.gradient(pts, axis=0))
    a = unit(np.cross(T[0], [0.3, 0.1, 0.9]))
    ang = np.linspace(0, 2 * math.pi, sides + 1)
    P, N, U = [], [], []
    lobes = v * 6.28
    rep = max(1, round(2 * math.pi * rad[0] / tile))
    for i in range(k):
        a = unit(a - T[i] * (a @ T[i])); b = np.cross(T[i], a)
        d = np.cos(ang)[:, None] * a + np.sin(ang)[:, None] * b
        r = rad[i] * np.ones(sides + 1)
        y = pts[i][1]
        if flare:
            r = r * (1 + math.exp(-max(y, 0) / 0.6) * flare * (0.5 + 0.5 * np.sin(ang * 4 + lobes) ** 2))
        if knot:
            r = r * (1 + knot * np.sin(ang * 3 + lobes + y * 1.7) * np.sin(y * 2.3 + lobes * 2))
        if i: v += np.linalg.norm(pts[i] - pts[i - 1]) / tile
        P.append(pts[i] + d * r[:, None]); N.append(d)
        U.append(np.stack([ang / (2 * math.pi) * rep, np.full(sides + 1, v)], 1))
    I = []
    for i in range(k - 1):
        for j in range(sides):
            q = i * (sides + 1) + j
            I += [q, q + 1, q + sides + 1, q + 1, q + sides + 2, q + sides + 1]
    P = np.concatenate(P)
    W = np.zeros((len(P), 4)); W[:, 0] = np.clip(P[:, 1] / H, 0, 1) * 0.8; W[:, 1] = lobes / 6.28
    W[:, 3] = np.clip(np.hypot(P[:, 0], P[:, 2]) / H, 0, 0.5)
    m.add(P, np.concatenate(N), np.concatenate(U), np.ones((len(P), 4)), W, I)


def hz(a, r=1.0, y=0.0):
    return np.array([math.cos(a) * r, y, math.sin(a) * r])


def along(pts, t):
    u = np.clip(t, 0, 1) * (len(pts) - 1); i = min(int(u), len(pts) - 2)
    return pts[i] + (pts[i + 1] - pts[i]) * (u - i)


def taper(r0, r1, n, k=1.0):
    return r0 + (r1 - r0) * np.linspace(0, 1, n) ** k


class Tree:
    def __init__(s, R, H, W, clear):
        s.R, s.H, s.W, s.clear = R, H, W, clear
        s.wood, s.masses = [], []
        s.C = None

    def limb(s, a, b, r0, r1, rank=1, bend=(0, 0.1, 0), n=8, wob=0.04):
        L = np.linalg.norm(b - a); R = s.R
        bend = np.asarray(bend, float)
        c1 = a + (b - a) * 0.33 + bend * L + R.normal(0, wob, 3) * L
        c2 = a + (b - a) * 0.7 + bend * L * 0.6 + R.normal(0, wob, 3) * L
        t = np.linspace(0, 1, n)[:, None]
        p = (1 - t) ** 3 * a + 3 * (1 - t) ** 2 * t * c1 + 3 * (1 - t) * t ** 2 * c2 + t ** 3 * b
        s.wood.append((p, taper(r0, r1, n, 0.8), rank, R.random()))
        return p

    def trunk(s, top, r0, r1, lean=(0, 0), bow=0.06, n=12, kink=0.0):
        R = s.R
        ys = np.concatenate([[-0.5, 0.0], np.linspace(0.25, top, n)])
        la = hz(R.uniform(0, 6.28)); ph = R.uniform(0, 6.28, 2)
        pts = []
        for y in ys:
            t = max(y, 0) / top
            p = np.array([lean[0] * t ** 1.3, y, lean[1] * t ** 1.3]) + la * bow * math.sin(math.pi * t)
            p += kink * t * np.array([math.sin(t * 5 + ph[0]), 0, math.sin(t * 4 + ph[1])])
            pts.append(p)
        pts = np.array(pts)
        s.wood.append((pts, np.array([r0 + (r1 - r0) * (max(y, 0) / top) ** 1.1 for y in ys]), 0, R.random()))
        s.axis = lambda y: np.array([np.interp(y, ys, pts[:, i]) for i in range(3)])
        s.rad = lambda y: r0 + (r1 - r0) * (max(y, 0) / top) ** 1.1
        return pts

    def mass(s, c, rx, ry, d, w=1.0):
        """A leafy mass of radii rx, ry at the end of a branch growing along d."""
        s.masses.append((np.asarray(c, float), rx, ry, unit(np.asarray(d, float)), w))


def agathis(R, v, opt):
    """Agathis robusta: a straight leader to the tip, ringed by uneven whorls of short branches that end in tufts."""
    # height, width, clear trunk, widest point, fullness, gaps, taper, whorl step, tint
    H, W, clear, waist, full, gap, taper_, step, tint = [
        (11.5, 3.9, 2.3, 0.27, 1.0, 0.07, 1.45, 0.54, (1.23, 1.29, 1.22)),
        (11.0, 4.3, 2.1, 0.30, 1.12, 0.04, 1.65, 0.5, (1.19, 1.26, 1.24)),
        (12.0, 3.6, 2.5, 0.30, 1.0, 0.08, 1.5, 0.54, (1.26, 1.3, 1.2)),
        (10.5, 3.6, 2.5, 0.32, 0.92, 0.13, 1.45, 0.6, (1.35, 1.35, 1.15)),
        (9.0, 2.9, 2.4, 0.35, 0.85, 0.18, 1.35, 0.52, (1.34, 1.36, 1.17)),
    ][v]
    thin = v == 4
    T = Tree(R, H, W, clear)
    T.trunk(H - 0.5, 0.09 if thin else 0.13, 0.015, lean=(0.1 * (v % 3), R.normal(0, 0.06)), bow=0.03, n=12, kink=0.05)
    ch = H - clear
    def prof(t):
        if t < waist: return 0.7 + 0.3 * math.sin(t / waist * math.pi / 2)
        u = (t - waist) / (1 - waist)
        return max(0.06, (1 - u ** taper_) ** 1.0)
    notch = [(R.uniform(0.15, 0.8), R.uniform(0, 6.28)) for _ in range(1 + int(gap * 10))]
    y = clear + 0.45; az = R.uniform(0, 6.28); w_ = 0
    while y < H - 0.8:
        t = (y - clear) / ch
        nb = (5 if thin else 6) if t < 0.6 else 5 if t < 0.85 and not thin else 4
        az += R.uniform(0.5, 1.2)
        wk = R.uniform(0.9, 1.08)
        for j in range(nb):
            a = az + j * 2 * math.pi / nb + R.uniform(-0.35, 0.35)
            r = W * 0.5 * prof(t) * wk * R.uniform(0.88, 1.1) * (1 + 0.07 * math.cos(a))
            s0 = T.axis(y + R.uniform(-0.12, 0.12))
            if R.random() < gap or any(abs(t - nt) < 0.05 and math.cos(a - na) > 0.55 for nt, na in notch):
                if not thin: T.mass(s0 + hz(a, r * 0.4, 0.1), 0.45, 0.35, hz(a, 1, 0.3), 0.7)
                continue
            rise = R.uniform(0.0, 0.3) + 0.45 * t
            rx = (min(0.72, 0.33 + r * 0.27) if not thin else min(0.5, 0.3 + r * 0.2)) * R.uniform(0.9, 1.1)
            e = s0 + hz(a, max(0.1, r - rx * 0.7), r * rise * 0.5)
            rank = 2 if (j + w_) % (2 if thin else 3) == 0 and t < 0.75 else 3
            p = T.limb(s0, e, max(0.016, T.rad(y) * 0.3), 0.008, rank, (0, -0.08, 0), 4, 0.03)
            T.mass(e, rx, rx * (0.62 if thin else 0.7), hz(a, 1, rise + 0.15))
            if thin and r > 0.8: T.mass(along(p, 0.6) + UP * 0.05, rx * 0.7, rx * 0.4, hz(a + 0.5, 1, rise + 0.3), 0.6)
            if r > 1.1 and not thin:
                sg = 1 if (j + w_) % 2 else -1
                T.mass(along(p, 0.55) + hz(a + sg * 1.4, 0.3, 0.05), rx * 0.8, rx * 0.56, hz(a + sg * 0.7, 1, rise + 0.2), 0.7)
                if full > 1.05: T.mass(along(p, 0.6) + hz(a - sg * 1.4, 0.3, 0.0), rx * 0.75, rx * 0.5, hz(a - sg * 0.7, 1, rise + 0.2), 0.6)
        y += step * R.uniform(0.88, 1.15); w_ += 1
    T.mass(T.axis(H - 1.3), 0.42 if not thin else 0.3, 0.6, UP)
    T.mass(T.axis(H - 0.6), 0.22, 0.45, UP, 0.8)
    T.tint, T.bark, T.up, T.depth = tint, 1.15, 0.5, 0.2
    T.lift, T.hang, T.lie = 0.25, 0.15, 0.5
    T.area = 225 * full * (W / 4.0) ** 1.2 * (H / 11) * opt['fill']
    T.levels = opt['thin'] if thin else opt['ag']
    return T


def flame(R, v, opt):
    """Flame tree: an upright stem that forks into rising limbs under a wide, uneven, pointed dome of broad leaves."""
    # height, width, clear trunk, fork, widest point, fullness, limbs, lop, taper
    H, W, clear, fork, waist, full, nl, lop, tp = [
        (10.5, 9.0, 3.0, 2.6, 0.34, 0.9, 4, 0.14, 1.4),
        (10.0, 8.2, 3.0, 2.7, 0.36, 1.05, 4, 0.08, 1.7),
        (10.0, 6.8, 3.0, 2.8, 0.40, 0.9, 3, 0.12, 1.5),
        (10.0, 5.0, 3.1, 3.0, 0.40, 0.75, 3, 0.10, 1.4),
    ][v]
    T = Tree(R, H, W, clear)
    T.trunk(H - 1.2, 0.16 if v < 3 else 0.13, 0.03, lean=(0.2, 0.08), bow=0.06, n=12, kink=0.1)
    ch = H - clear
    C = T.axis(clear + ch * waist)
    def prof(t):
        if t < waist: return 0.72 + 0.28 * math.sin(t / waist * math.pi / 2)
        u = (t - waist) / (1 - waist)
        return max(0.08, (1 - u ** tp) ** 0.95)
    az = R.uniform(-0.4, 0.4)
    k0 = (W / 10) ** 0.7 * (1.0 if v == 3 else 1)

    def bough(a0, e, b, r0, rank=2, n=3):
        q = T.limb(a0, e, r0, 0.015, rank, (0, 0.1, 0), 5)
        d = unit(e - a0)
        rx = R.uniform(0.95, 1.25) * k0
        T.mass(e, rx, rx * 0.72, d)
        sg = 1 if R.random() < 0.5 else -1
        c = along(q, 0.7); side = unit(hz(b + sg * 1.0, 1, R.uniform(-0.15, 0.45)))
        c2 = c + side * 1.15 * k0
        T.wood.append((np.array([c, (c + c2) / 2 + UP * 0.08, c2]), np.array([0.022, 0.015, 0.008]), 3, R.random()))
        T.mass(c2, rx * 0.85, rx * 0.62, side, 0.8)
        if n > 2:
            side = unit(hz(b - sg * 0.8, 1, R.uniform(0.2, 0.8)))
            c = along(q, 0.85); c3 = c + side * 0.95 * k0
            T.wood.append((np.array([c, (c + c3) / 2 + UP * 0.06, c3]), np.array([0.02, 0.014, 0.008]), 3, R.random()))
            T.mass(c3, rx * 0.8, rx * 0.6, side, 0.7)

    for i in range(nl):
        a = az + i * 2 * math.pi / nl + R.uniform(-0.3, 0.3)
        y0 = fork + i * 0.25
        k_ = (1 + lop * math.cos(a)) * R.uniform(0.88, 1.1)
        r = W * 0.5 * k_
        mid = T.axis(clear + ch * 0.18) + hz(a, r * 0.42)
        p = T.limb(T.axis(y0), mid, T.rad(y0) * 0.62, 0.06, 1, (0, -0.04, 0), 7)
        for j, (off, t, rr) in enumerate(((0, 0.16, 0.84), (-0.6, 0.26, 0.82), (0.6, 0.32, 0.82), (0.1, 0.46, 0.78), (-0.3, 0.57, 0.7))):
            if v == 3 and j == 4: continue
            if full < 1 and j == 4 and i % 2: continue
            b = a + off * (4 / nl) + R.uniform(-0.15, 0.15)
            t += R.uniform(-0.06, 0.06)
            e = T.axis(clear + ch * t) + hz(b, W * 0.5 * prof(t) * rr * k_)
            bough(along(p, 0.6 + 0.1 * j), e, b, 0.045, 1 if j < 3 else 2, 2 if v == 3 else 3)
    n = 11 if v < 3 else 12
    for i in range(n):
        t = 0.45 + 0.45 * i / (n - 1)
        az += 2.4 + R.uniform(-0.3, 0.3)
        y = clear + ch * t
        r = W * 0.5 * prof(t) * R.uniform(0.8, 1.12)
        y0 = y - 0.5 - r * 0.4
        bough(T.axis(y0), T.axis(y) + hz(az, r * 0.75), az, T.rad(y0) * 0.55, 2, 2 if t > 0.8 else 3)
    T.mass(T.axis(H - 1.0), 0.7 * k0, 0.9, UP)
    # Inner masses close the heart of the fuller crowns.
    for k in range(int(16 * max(0, full - 0.8))):
        t = R.uniform(0.2, 0.6); a = R.uniform(0, 6.28)
        T.mass(T.axis(clear + ch * t) + hz(a, W * 0.5 * prof(t) * R.uniform(0.3, 0.55)), 1.0 * k0, 0.8, hz(a, 1, 0.3), 0.8)
    T.C = C
    T.tint, T.bark, T.up, T.depth = (1.3, 1.38, 1.24), 1.2, 0.55, 0.22
    T.lift, T.hang, T.lie = 0.28, 0.1, 0.48
    T.area = 6.0 * math.pi * (W / 2) ** 2 * full * opt['fill'] * (1.45 if v == 3 else 1)
    T.levels = opt['fl']
    return T


FORMS = [('agathis', agathis, [0, 1, 2, 3]), ('flame', flame, [0, 1, 2, 3]), ('agathis', agathis, [4])]



def rot(v, k, a):
    return v * math.cos(a) + np.cross(k, v) * math.sin(a) + k * (k @ v) * (1 - math.cos(a))


def grow(form, v, opt):
    fn = {f: g for f, g, _ in FORMS}[form]
    R = np.random.default_rng(sum(map(ord, form)) * 31 + v * 7 + 1)
    T = fn(R, v, opt)
    H, W, clear = T.H, T.W, T.clear
    cone = T.C is None
    M = np.array([m[0] for m in T.masses]); MR = np.array([[m[1], m[2], m[1]] for m in T.masses])
    MD = np.array([m[3] for m in T.masses]); MW = np.array([m[4] for m in T.masses]) * MR[:, 0] * (MR[:, 0] + MR[:, 1])
    MW /= MW.sum()
    tone = R.normal(0, 0.8, (len(M), 2))

    def outward(p):
        if cone:
            ax = np.stack([np.interp(p[:, 1], T.wood[0][0][:, 1], T.wood[0][0][:, i]) for i in range(3)], 1)
            return unit((p - ax) * [1, 0, 1] + UP * (0.25 + 0.8 * np.clip((p[:, 1:2] - H + 3) / 3, 0, 1))), ax
        return unit((p - T.C) / [W, (H - clear) * 1.2, W]), np.broadcast_to(T.C, p.shape)

    # Sky visibility from a density grid of the masses.
    g = 0.3 if cone else 0.4
    lo = M.min(0) - 3; dims = np.ceil((M.max(0) + 3 - lo) / g).astype(int)
    grid = np.zeros(dims)
    pick = R.choice(len(M), 6000, p=MW)
    smp = M[pick] + unit(R.normal(size=(6000, 3))) * MR[pick] * R.uniform(0.3, 1, (6000, 1))
    np.add.at(grid, tuple(((smp - lo) / g).astype(int).T), T.area / 6000 / g ** 2)
    grid = ndi.gaussian_filter(grid, 0.8)
    dirs = unit(np.array([[math.cos(t) * math.cos(e), math.sin(e), math.sin(t) * math.cos(e)] for e in (-0.3, 0.15, 0.6, 1.15) for t in np.linspace(0, 6.28, 7, endpoint=False) + e]))

    def ao(p):
        acc = np.zeros(len(p)); bent = np.zeros((len(p), 3))
        for dd in dirs:
            o = sum(ndi.map_coordinates(grid, ((p + dd * s * g - lo) / g - 0.5).T, order=1) for s in (1, 2, 3.5, 5.5, 8, 12))
            tr = np.exp(-o * 0.5); acc += tr * (0.4 + max(0, dd[1])); bent += tr[:, None] * dd
        return acc, unit(bent)

    o5, o95 = np.percentile(ao(smp[:2000])[0], [5, 90])
    norm = lambda o: np.clip((o - o5) / (o95 - o5), 0, 1)

    ph = R.uniform(0, 6.28, 2)
    levels = []
    for lod, (cells, scale, cover, cap) in enumerate(T.levels):
        wm, lm = Mesh(), Mesh()
        sides = [(10, 7, 4, 3), (7, 5, 3, 0), (5, 4, 3, 0), (4, 3, 0, 0)][lod]
        for j, (pts, rad, rank, vv) in enumerate(T.wood):
            if not sides[rank] or (lod == 2 and rank == 2 and j % 2) or (lod == 1 and rank == 2 and j % 3 == 0): continue
            keep = np.arange(len(pts))
            if lod and len(pts) > 4:
                keep = np.unique(np.linspace(0, len(pts) - 1, [0, 6, 4, 3][lod]).round().astype(int))
            tube(wm, pts[keep], rad[keep], sides[rank], vv, H, 0.35 if rank == 0 else 0, 0.06 if rank == 0 and lod == 0 else 0)
        G = wm.done(); y = G[0][:, 1]
        mot = 1 + 0.15 * np.sin(y * 1.9 + ph[0] + G[0][:, 0] * 2.1) * np.sin(y * 0.8 + G[0][:, 2] * 2.7 + ph[1])
        base = 0.7 + 0.3 * np.clip(y / 1.4, 0, 1)
        G[3][:, :3] = (np.array([1.0, 0.98, 0.96]) * T.bark * opt['bark'])[None] * (mot * base)[:, None]
        G[3][:, 3] = np.clip(0.55 + norm(ao(G[0])[0]) * 0.45, 0.5, 0.95)

        C_ = [SPRAYS[c] for c in cells]
        avg = np.mean([c['cover'] * c['m'] ** 2 for c in C_])
        want = T.area * cover / (avg * scale ** 2)
        if want > cap: scale *= math.sqrt(want / cap); want = cap
        n = int(want)
        # Spread the sprays evenly over the masses.
        cum = np.cumsum(MW) * n
        idx = np.minimum(np.searchsorted(cum, np.arange(n) + R.random()), len(M) - 1)
        mo, _ = outward(M)
        rel = unit(R.normal(size=(n, 3)) + mo[idx] * 0.6 + UP * 0.15)
        # Large sprays sit nearer the middle of their mass.
        shell = R.uniform(0.3, 0.85, (n, 1)) * (1 - 0.15 * lod)
        pos = M[idx] + rel * MR[idx] * shell
        out, ctr = outward(pos)
        rows = 3 if lod < 2 else 2
        P, U, Cc, Wd, F_, Tv, Th, Idx, Mi = [], [], [], [], [], [], [], [], []
        for j in range(n):
            i = idx[j]; cell = C_[R.integers(len(C_))]
            # Sprays near the tip and on small masses stay small.
            s = cell['m'] * scale * R.uniform(0.88, 1.12) * min(1.0, 0.7 + 0.6 * MR[i, 0] / (0.6 if cone else 1.0))
            o = unit(out[j] * 0.6 + rel[j] * 0.6)
            low = pos[j, 1] < clear + (H - clear) * 0.3
            d = unit(MD[i] * 0.6 + rel[j] * 0.7 + UP * T.lift + R.normal(0, 0.4, 3))
            if R.random() < T.hang * (1.6 if low else 0.6):
                d = unit(d * [1, 0, 1] * 0.9 + UP * -0.5)
            # Lay the spray along the surface of the crown, its face turned outward.
            d = unit(d - o * (d @ o) * min(0.8, T.lie + 0.08 * lod))
            face = rot(unit(o + UP * 0.35 + R.normal(0, 0.3, 3)), d, R.normal(0, 0.7))
            if lod >= 2 and j % (5 - lod) == 0:
                # The two coarsest levels also cast shadows, so some sprays lie back to face the sun.
                d = unit(d * [1, 0.2, 1] + [1e-3, 0.1, 0]); face = UP
            X = unit(np.cross(d, face)); F = np.cross(X, d)
            c = pos[j] + (ctr[j] - pos[j]) * min(0.4, max(0, (s - 1.0)) * (0.12 if cone else 0.06))
            c = c.copy(); c[1] = min(max(c[1], clear + s * 0.3), H - s * 0.35)
            O = np.array(cell['o']).reshape(6, 2)
            u0, v0, u1, v1 = cell['rect']
            if rows == 3: rt, lt = O[[0, 1, 2]], O[[5, 4, 3]]
            else:
                rt = np.array([[min(1, (O[0, 0] + O[1, 0]) / 2 + 0.05), O[0, 1]], [min(1, max(O[2, 0], (O[2, 0] + O[1, 0]) / 2 + 0.03)), O[2, 1]]])
                lt = np.array([[max(0, (O[5, 0] + O[4, 0]) / 2 - 0.05), O[0, 1]], [max(0, min(O[3, 0], (O[3, 0] + O[4, 0]) / 2 - 0.03)), O[2, 1]]])
            fl = -1 if R.random() < 0.5 else 1; tw = R.uniform(-1, 1); phase = R.random()
            cx, cy = (O[4, 0] + O[1, 0]) / 2, O[0, 1] + (O[2, 1] - O[0, 1]) * 0.55
            tv, th = tone[i] * 0.7 + R.normal(0, 0.5, 2)
            gain = MEAN / np.array(cell['mean'])
            nv = len(P)
            for r in range(rows):
                t = rt[r, 1]; f = (t - rt[0, 1]) / (rt[-1, 1] - rt[0, 1])
                for u, uu in ((-1, lt[r, 0] if fl > 0 else rt[r, 0]), (1, rt[r, 0] if fl > 0 else lt[r, 0])):
                    z = ((0.1 if r == 1 else -0.12 if r == 2 else -0.03) + u * tw * 0.08 * r) * s if rows == 3 else 0
                    q = c + X * (uu - cx) * fl * s + d * (t - cy) * s + F * z
                    q[1] = max(q[1], clear - 0.4)
                    P.append(q)
                    U.append((u0 + (u1 - u0) * (uu), v0 + (v1 - v0) * t))
                    Wd.append((min(1, max(0, q[1] / H)), phase, 0.15 + 0.6 * f, 0.5))
                    F_.append(F if F[1] >= 0 else -F); Tv.append(tv); Th.append(th); Cc.append(gain); Mi.append(i)
                    Idx.append(c)
            for r in range(rows - 1):
                a = nv + r * 2; I_ = [a, a + 1, a + 3, a, a + 3, a + 2]
                lm.I.append(np.array(I_))
        P = np.array(P); Mi = np.array(Mi)
        # Shade each corner from a point part way to its spray's centre.
        Q = P + (np.array(Idx) - P) * (0.2 + 0.1 * lod)
        occ, bent = ao(Q); e = norm(occ)
        o, _ = outward(Q)
        l = (Q - M[Mi]) / MR[Mi]
        N = unit(bent * 0.5 + o * 0.65 + l * 0.4 + np.array(F_) * 0.25 + UP * T.up)
        k = opt['vary']; D = T.depth * opt['depth']
        val = (0.86 - D * 0.7 + (0.24 + D * 0.8) * e) * (0.94 + 0.12 * np.clip(0.5 + l[:, 1] * 0.6, 0, 1)) * (1 + 0.07 * k * np.array(Tv)) * opt['gain'] * opt['lodgain'][lod]
        hue = 0.05 * k * np.array(Th)
        tint = np.array(T.tint) * np.array(Cc) * val[:, None] * np.stack([1 + hue + 0.05 * e, np.ones_like(e), 1 - hue + 0.06 * (1 - e) - 0.06 * e], 1)
        vis = opt['vis'][0] + (opt['vis'][1] - opt['vis'][0]) * np.sqrt(e)
        levels.append((G, [P, N, np.array(U), np.concatenate([tint, vis[:, None]], 1), np.array(Wd), np.concatenate(lm.I)]))
    # Bring the finished tree to its nominal size.
    P = levels[0][1][0]
    lo, hi = P.min(0), P.max(0)
    k = np.array([W * 1.08 / ((hi[0] - lo[0] + hi[2] - lo[2]) / 2), H * 1.02 / hi[1], 0]); k[2] = k[0]
    if np.abs(k[:2] - 1).max() > 0.15: print(form, v, np.round(k[:2], 2))
    k = np.clip(k, 0.8, 1.25)
    for lv in levels:
        for G in lv: G[0] = G[0] * k
    return levels, clear * k[1], T.levels
