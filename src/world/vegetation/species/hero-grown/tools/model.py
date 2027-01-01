"""Grow a 3D tree: trunk, limbs and branches as tubes, foliage as domed sections spread through the masses each limb carries."""
import math
import numpy as np
from scipy import ndimage as ndi
from atlas import ANG, COLS, FAMILIES, PER

# h, w, clear, trunk (radius) in metres. fork: where the trunk splits, as a share of h. rise: limb elevation in degrees.
# waist: height of the widest part of the crown. lump: irregularity of the envelope. fill: foliage density.
# tint: multiplier on the family's foliage. bark: multiplier on the bark.
def sp(fam, h, w, clear, trunk, fork=0.25, rise=(38, 58), waist=0.4, lump=0.28, fill=1.0, tint=(1, 1, 1), bark=1.0, limbs=4):
    return dict(fam=fam, h=h, w=w, clear=clear, trunk=trunk, fork=fork, rise=rise, waist=waist, lump=lump, fill=fill, tint=tint, bark=bark, limbs=limbs)

SPECIES = {
    'rain-tree': sp('fine', 17.5, 26, 6.5, 0.6, 0.17, (22, 40), 0.5, 0.22, 0.85, (1.0, 1.0, 0.95), 0.95, 5),
    'angsana': sp('drooping', 17, 16, 4.5, 0.45, 0.23, (30, 50), 0.4, 0.3, 1.0, (1.02, 1.0, 0.95)),
    'tembusu': sp('open', 16, 12, 4.6, 0.38, 0.26, (40, 62), 0.4, 0.34, 1.0, (1.05, 1.0, 0.95), 0.8),
    'yellow-flame': sp('fine', 14, 13, 4.0, 0.36, 0.24, (32, 52), 0.42, 0.3, 0.95, (1.0, 1.03, 0.92), 1.05),
    'sea-almond': sp('open', 13, 12, 4.0, 0.33, 0.25, (25, 45), 0.38, 0.3, 0.95, (1.08, 1.02, 0.98), 1.05),
    'mahogany': sp('dense', 18, 13, 4.4, 0.44, 0.25, (40, 60), 0.42, 0.26, 1.0, (0.98, 1.0, 1.0)),
    'trumpet-tree': sp('open', 13, 9, 3.8, 0.28, 0.27, (42, 62), 0.42, 0.32, 0.9, (1.05, 1.05, 1.0), 1.1),
    'young-street-tree': sp('dense', 8, 4.6, 2.4, 0.14, 0.3, (45, 65), 0.4, 0.25, 0.9, (1.15, 1.12, 1.08), 1.15, 3),
    'pulai': sp('open', 20, 11, 6.0, 0.4, 0.3, (35, 55), 0.4, 0.3, 0.95, (1.0, 1.0, 1.0), 1.15),
    'gelam': sp('open', 13, 7, 3.6, 0.26, 0.28, (50, 68), 0.4, 0.32, 0.85, (1.08, 1.08, 1.12), 1.6, 3),
    'hopea': sp('dense', 14, 9, 4.5, 0.3, 0.28, (42, 62), 0.36, 0.26, 1.0, (1.05, 1.05, 1.05), 0.9),
    'sterculia': sp('open', 12, 7.5, 4.3, 0.26, 0.3, (42, 62), 0.4, 0.28, 1.0, (1.02, 1.05, 1.05), 1.0),
}
# Trunk habits: lean (m at the fork on a 12 m tree), bow, girth, fork shift (share of h), extra limbs, stagger of the fork (m).
HABITS = [
    dict(lean=0.2, bow=0.1, girth=1.1, fork=-0.04, limbs=-1, stagger=0.5),
    dict(lean=0.55, bow=0.08, girth=0.98, fork=0.0, limbs=0, stagger=0.9),
    dict(lean=0.35, bow=0.18, girth=1.04, fork=0.03, limbs=1, stagger=0.8),
    dict(lean=0.65, bow=-0.1, girth=0.95, fork=-0.02, limbs=0, stagger=1.0),
]
# Per level: share of sections kept and their scale.
LODS = [(1.0, 1.0), (0.6, 1.2), (0.36, 1.45), (0.24, 1.85)]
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


def curve(a, b, bend, n, R):
    L = np.linalg.norm(b - a)
    c1 = a + (b - a) * 0.33 + bend * L + R.normal(0, 0.06, 3) * L
    c2 = a + (b - a) * 0.7 + bend * L * 0.6 + R.normal(0, 0.07, 3) * L
    t = np.linspace(0, 1, n)[:, None]
    return (1 - t) ** 3 * a + 3 * (1 - t) ** 2 * t * c1 + 3 * (1 - t) * t ** 2 * c2 + t ** 3 * b


def grow(name, seed, habit, opt):
    """Return one (wood, leaf) pair per level, all cut from the same skeleton and foliage."""
    S = SPECIES[name]
    R = np.random.default_rng(seed)
    H, W, clear = S['h'] * R.uniform(0.96, 1.04), S['w'] * R.uniform(0.94, 1.06), S['clear']
    K = HABITS[habit % len(HABITS)]
    z = H / 12
    ch = H - clear
    cy = clear + ch * S['waist']
    ph = R.uniform(0, 6.28, 6)
    la = R.uniform(0, 6.28)
    ld = np.array([math.cos(la), 0, math.sin(la)]); sd = np.array([-ld[2], 0, ld[0]])
    lean = ld * K['lean'] * z * R.uniform(0.85, 1.15)
    off = lean[[0, 2]] * 1.3 + R.normal(0, 0.03, 2) * W

    def env(d):
        """Distance from the crown centre to its envelope along unit directions."""
        d = np.atleast_2d(d)
        ry = np.where(d[:, 1] > 0, (H - cy) * 0.97, (cy - clear) * 1.15)
        rx = W / 2 * 0.95
        r = 1 / np.sqrt((d[:, 0] ** 2 + d[:, 2] ** 2) / rx ** 2 + d[:, 1] ** 2 / ry ** 2)
        az, el = np.arctan2(d[:, 2], d[:, 0]), d[:, 1]
        l = (np.sin(2 * az + ph[0] + el * 2) * 0.5 + np.sin(3 * az + ph[1] - el * 3) * 0.35 + np.sin(5 * az + ph[2] + el * 5) * 0.25)
        return r * (1 + S['lump'] * l)

    C0 = np.array([off[0], cy, off[1]])
    r0 = S['trunk'] * K['girth'] * R.uniform(0.95, 1.05)
    fy = H * (S['fork'] - 0.03 + K['fork'])
    cap = 0.9 * min(z, 1.3)
    top = fy + cap
    ys = np.concatenate([[-0.5, 0], np.linspace(0.3, fy - 0.3, 8), [fy + 0.2, top]])
    bow = (sd * 0.8 + ld * 0.6) * K['bow'] * z

    def axis(y):
        t = max(y, 0) / fy
        return np.array([0, y, 0]) + lean * t ** 1.3 + bow * math.sin(math.pi * min(t, 1.4) * 0.7)
    tp = np.array([axis(y) for y in ys])
    tr = np.array([r0 * (1 - 0.2 * min(max(y, 0) / fy, 1)) * (1 if y <= fy else max(0.35, 1 - 0.65 * (y - fy) / cap)) for y in ys])
    at = lambda y: np.array([np.interp(y, ys, tp[:, i]) for i in range(3)])
    # (points, radii, rank, phase): rank 0 trunk, 1 limb, 2 branch, 3 twig.
    wood = [(tp, tr, 0, R.random())]

    # The trunk forks into a few stout limbs; each carries its own lobe of the crown.
    tips, masses, lobe, centres = [], [], [], []
    az = R.uniform(0, 6.28)
    nl = max(3, S['limbs'] + K['limbs'])
    nb = round(26 / nl)
    heavy = R.integers(nl)
    ext = np.array([W, ch * 1.15, W])
    for i in range(nl):
        az += 2 * math.pi / nl * R.uniform(0.7, 1.3)
        y = max(fy + 0.3 - K['stagger'] * z * (1 - i / (nl - 1)) * R.uniform(0.8, 1.1), fy * 0.6)
        a = at(y)
        lead = i == nl - 1
        el = math.radians(R.uniform(55, 75) if lead else R.uniform(*S['rise']))
        d = unit(np.array([math.cos(az) * math.cos(el), math.sin(el) - (0.1 if lead else 0.75), math.sin(az) * math.cos(el)]))
        big = 1.2 if i == heavy else R.uniform(0.8, 1.05)
        lc = C0 + d * env(d)[0] * R.uniform(0.55, 0.68)
        lc[1] = max(lc[1] + R.uniform(-0.6, 0.6) * z, clear + 1.6 * z)
        lr = 0.24 * big * (4 / nl) ** 0.3
        b = a + (lc - a) * 0.85
        rr = r0 * R.uniform(0.5, 0.66) * (4 / nl) ** 0.4
        pts = curve(a, b, np.array([0, R.uniform(0.08, 0.24), 0]) + R.normal(0, 0.06, 3), 10, R)
        wood.append((pts, rr * np.linspace(1, 0.3, len(pts)) ** 1.2, 1, R.random()))
        tips.append(pts[-4:]); masses.append((lc, lr * 0.8)); lobe.append(i); centres.append(lc)
        for j in range(nb):
            s0 = pts[int(len(pts) * R.uniform(0.55, 0.95))]
            e_d = unit(R.normal(0, 1, 3) * np.array([1, 0.7, 1]) + d * 0.7 + np.array([0, 0.25, 0]))
            e = lc + e_d * lr * ext * R.uniform(0.6, 1.05)
            e[1] = max(e[1], clear + 0.9 * z)
            q = curve(s0, e, np.array([0, 0.12, 0]), 5, R)
            wood.append((q, np.linspace(rr * 0.42, 0.03 * z, len(q)), 2, R.random()))
            tips.append(q[len(q) // 2:]); masses.append((e, R.uniform(0.1, 0.16) * big)); lobe.append(i)

    # Sections of crown near their true scale, spread through each mass.
    size = float(np.clip(max(W, ch) * 0.2, 1.8, 3.2))
    area = (W * W + 2 * W * ch) / 3
    n = int(np.clip(190 * (area / 110) / (size / 3.6) ** 2 * S['fill'] * opt['fill'], 90, 900))
    mc = np.array([m[0] for m in masses]); mr = np.array([m[1] for m in masses])
    wts = mr ** 2 / (mr ** 2).sum()
    pick = R.choice(len(mc), n, p=wts)
    d = unit(R.normal(size=(n, 3)))
    pos = mc[pick] + d * (mr[pick] * R.uniform(0.3, 1.0, n) ** 0.6)[:, None] * ext * np.array([1, 0.85, 1])
    rel = pos - C0
    dist = np.linalg.norm(rel, axis=1); lim = env(unit(rel)) * 1.08 - size * 0.25
    pos = C0 + rel * np.minimum(1, lim / dist)[:, None]
    # Foliage near the fork sits higher, which leaves the limbs in view.
    inner = np.clip(1.4 - np.hypot(pos[:, 0] - C0[0], pos[:, 2] - C0[2]) / (W * 0.3), 0, 1)
    pos[:, 1] = np.maximum(pos[:, 1], clear + size * 0.3 + inner * ch * 0.25 + R.uniform(0, 1.2, n) * z)
    # Push foliage out of a few openings so sky and limbs show through.
    for _ in range(opt['holes']):
        t = R.uniform(0, 6.28); hd_ = unit(np.array([math.cos(t), R.uniform(-0.3, 0.5), math.sin(t)]))
        hc = C0 + hd_ * env(hd_)[0] * 0.8
        q = (pos - hc) / (ext * 0.17); l = np.linalg.norm(q, axis=1) + 1e-6
        pos = hc + q / l[:, None] * np.maximum(l, 1)[:, None] * ext * 0.17
    bp = np.concatenate(tips)
    root = bp[((pos[:, None] - bp[None]) ** 2).sum(2).argmin(1)]
    for i in range(0, n, 6):
        if np.linalg.norm(pos[i] - root[i]) > 0.4:
            wood.append((np.array([root[i], (root[i] + pos[i]) / 2 + UP * 0.1, pos[i]]), np.array([0.04, 0.025, 0.012]) * z, 3, R.random()))

    # Occlusion from a coarse density grid.
    g = max(size / 5, max(W, ch) / 20); lo = pos.min(0) - size * 1.5; dims = np.ceil((pos.max(0) + size * 1.5 - lo) / g).astype(int)
    grid = np.zeros(dims)
    np.add.at(grid, tuple(((pos - lo) / g).astype(int).T), 0.1 * (size / g) ** 2)
    grid = ndi.gaussian_filter(grid, 0.8)
    dirs = unit(np.array([[math.cos(t) * math.cos(e), math.sin(e), math.sin(t) * math.cos(e)] for e in (0.1, 0.6, 1.2) for t in np.linspace(0, 6.28, 6, endpoint=False) + e]))

    def ao(p):
        acc = np.zeros(len(p))
        for dd in dirs:
            o = sum(ndi.map_coordinates(grid, ((p + dd * s * g - lo) / g - 0.5).T, order=1) for s in (1, 2, 3.3, 5, 7))
            acc += np.exp(-o * 0.35)
        return acc / len(dirs)

    occ = ao(pos)
    o10, o90 = np.percentile(occ, [10, 90])
    occ = np.clip((occ - o10) / (o90 - o10), 0, 1)
    lobe = np.array(lobe); centres = np.array(centres)
    mt = R.normal(0, 0.8, (nl, 2))[lobe] + R.normal(0, 0.6, (len(mc), 2))
    angs = np.radians(ANG)
    row = list(FAMILIES).index(S['fam'])
    cards = []
    for i in range(n):
        p = pos[i]
        out = unit((p - C0) / ext)
        loc = unit(p - mc[pick[i]])
        nrm = unit(out * 0.55 + unit(p - centres[lobe[pick[i]]]) * 0.35 + loc * 0.15 + R.normal(0, 0.08, 3))
        # Upright cards in varied headings, so some always face the viewer.
        hd = math.atan2(out[2], out[0]) + R.uniform(-1.4, 1.4)
        tilt = R.uniform(-0.1, 0.7)
        face = np.array([math.cos(hd) * math.cos(tilt), math.sin(tilt), math.sin(hd) * math.cos(tilt)])
        side = unit(np.cross(UP, face)); ax = np.cross(face, side)
        # Choose the section whose natural rim points the way this one faces out.
        o2 = np.array([nrm @ side, nrm @ ax + 0.15])
        fl = o2[0] < 0
        want = math.atan2(o2[1], abs(o2[0]))
        cell = int(np.clip(np.abs(angs - want).argmin() + R.integers(-1, 2) * (R.random() < 0.5), 0, PER - 1))
        tv, th = mt[pick[i]] * 0.6 + R.normal(0, 0.6, 2)
        k = opt['vary']
        tint = np.array(S['tint']) * opt['gain'] * (1 + 0.13 * k * tv) * np.array([1 + 0.07 * k * th, 1, 1 - 0.08 * k * th])
        vis = opt['vis'][0] + (opt['vis'][1] - opt['vis'][0]) * occ[i]
        cards.append((p, nrm, hd, tilt, cell, fl, size * R.uniform(0.8, 1.2), (*tint, vis), R.random()))

    levels = []
    for lod, (share, grow_) in enumerate(LODS):
        wm, lm = Mesh(), Mesh()
        sides = [(12, 8, 5, 3), (8, 6, 4, 0), (6, 4, 3, 0), (4, 3, 0, 0)][lod]
        for j, (pts, rad, rank, v) in enumerate(wood):
            if not sides[rank] or (lod == 2 and rank == 2 and j % 2): continue
            keep = np.arange(len(pts))
            if lod and len(pts) > 5:
                keep = np.unique(np.linspace(0, len(pts) - 1, [0, 7, 4, 3][lod]).round().astype(int))
            tube(wm, pts[keep], rad[keep], sides[rank], v, H, (0.6 if name == 'angsana' else 0.4) if rank == 0 else 0, 0.1 if rank == 0 and lod == 0 else 0)
        G = wm.done()
        y = G[0][:, 1]
        # Weathered bark: darker toward the ground and uneven along the trunk.
        mot = 1 + 0.18 * np.sin(y * 1.9 + ph[3] + G[0][:, 0] * 2.1) * np.sin(y * 0.8 + G[0][:, 2] * 2.7 + ph[4])
        base = 0.62 + 0.38 * np.clip(y / 1.6, 0, 1)
        G[3][:, :3] = (np.array([1.0, 0.97, 0.95]) * S['bark'] * opt['bark'])[None] * (mot * base)[:, None]
        G[3][:, 3] = np.clip(0.45 + ao(G[0]) * 0.6, 0.5, 0.95)
        g3 = (-1, 0, 1) if lod == 0 else (-1, 1)
        for j, (p, nrm, hd, tilt, cell, fl, s, col, phase) in enumerate(cards[:int(n * share)]):
            s = s * grow_
            # The two coarsest levels also cast shadows, so some of their cards lean back to face the sun.
            if lod >= 2 and j % (5 - lod) == 0: tilt = 1.1
            face = np.array([math.cos(hd) * math.cos(tilt), math.sin(tilt), math.sin(hd) * math.cos(tilt)])
            side = unit(np.cross(UP, face)); ax = np.cross(face, side)
            c = p + (C0 - p) * (grow_ - 1) * 0.2
            P, N, U, Wd = [], [], [], []
            for v in g3:
                for u in g3:
                    bend = (0.12 - 0.1 * (u * u + v * v)) * s if lod == 0 else 0
                    q = c + (side * u + ax * v) * s * 0.5 + face * bend
                    P.append(q)
                    N.append(unit(nrm + (side * u + ax * v) * 0.25 + UP * 0.1))
                    uu = u * 0.5 + 0.5; uu = 1 - uu if fl else uu
                    U.append(((cell + uu) / COLS, 1 - (row + 0.5 - v * 0.5) / COLS))
                    Wd.append((min(1, max(0, q[1] / H)), phase, 0.6 if u or v else 0.3, 0.55))
            k = len(g3); I = []
            for r in range(k - 1):
                for cc in range(k - 1):
                    q = r * k + cc
                    I += [q, q + 1, q + k, q + 1, q + k + 1, q + k]
            lm.add(np.array(P), np.array(N), np.array(U), np.tile(col, (len(P), 1)), np.array(Wd), I)
        levels.append((G, lm.done()))
    # Bring the finished tree to its catalog size. Card corners are empty, so measure inside them.
    P = levels[0][1][0]
    lo, hi = P.min(0), P.max(0)
    k = np.array([S['w'] * 1.12 / ((hi[0] - lo[0] + hi[2] - lo[2]) / 2), S['h'] * 1.03 / hi[1], 0])
    k[2] = k[0]
    k = np.clip(k, 0.8, 1.25)
    for lv in levels:
        for G in lv: G[0] = G[0] * k
    return levels, clear * k[1]
