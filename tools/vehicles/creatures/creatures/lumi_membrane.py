"""Lumi's gliding membrane: soft sheets on a lattice of control bones.

Each sheet spans two rails. A rail point is a blend of two anchors on body bones, so the edges
stay attached to neck, arms, flank and legs. src/vehicles/racers/lumi/membrane.ts places the
lattice every frame; `lattice` below must match its folded shape.
"""
import numpy as np
from scipy.interpolate import RectBivariateSpline, RegularGridInterpolator
from scipy.spatial import cKDTree
from ck import geo
from ck.creature import Source
from ck.mesh import Mesh
from ck.rig import B
from ck.sculpt import norm
from ck.surface import col, mix
from ck.tex import sstep, tri_frames
from creatures.lumi_kit import Kit, coat, strands, sub_uv

lerp = lambda a, b, t: np.asarray(a, float) + (np.asarray(b, float) - np.asarray(a, float)) * t


def pin(bone, p):
    return (bone, np.asarray(p, float), bone, np.asarray(p, float), 0.0)


def at(a):
    return lerp(a[1], a[3], a[4])


def along(pts, t):
    """Point at fraction t of a polyline of (bone, pos)."""
    P = np.array([p for _, p in pts], float)
    arc = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
    s = t * arc[-1]
    i = min(np.searchsorted(arc, s, 'right') - 1, len(P) - 2)
    w = (s - arc[i]) / (arc[i + 1] - arc[i])
    return (pts[i][0], P[i], pts[i + 1][0], P[i + 1], float(w))


def sheets(neck_pt):
    S, E, W = B['upperArmR'].copy(), B['foreArmR'].copy(), B['handR'].copy()
    H, K, F = B['thighR'].copy(), B['shinR'].copy(), B['footR'].copy()

    def arm(t):
        # Anchors ride the bone axis so twist cannot tear them.
        return pin('upperArmR', lerp(S, E, t)) if t < 1 else pin('foreArmR', lerp(E, W, t - 1))

    body = [('chest', (0.1, 0.73, 0.2)), ('chest', (0.108, 0.64, 0.2)), ('spine', (0.108, 0.55, 0.195)),
            ('hips', (0.115, 0.46, 0.17)), ('thighR', lerp(H, K, 0.3) + [0.015, 0.005, 0]),
            ('thighR', lerp(H, K, 0.75) + [0.015, 0.005, 0]), ('shinR', lerp(K, F, 0.12) + [0.012, 0.005, 0]),
            ('shinR', lerp(K, F, 0.3) + [0.01, 0.005, 0])]
    n = 9
    flank = [(arm(0.12 + 1.84 * i / (n - 1)), along(body, i / (n - 1))) for i in range(n)]
    wrist = lerp(E, W, 0.95)
    m = 7
    arms = [pin('chest', (0.07, 0.79, 0.2))] + [arm(0.05 + 1.88 * i / (m - 2)) for i in range(m - 1)]
    cape = [(a, ('neck', np.asarray(neck_pt, float), 'foreArmR', wrist, i / (m - 1))) for i, a in enumerate(arms)]
    return [dict(name='Flank', ribs=flank, cols=7, cape=0, sag=0.0, scallop=0.36),
            dict(name='Cape', ribs=cape, cols=4, cape=1, sag=0.93, scallop=0.0)]


def lattice(sh, A=None, Bp=None, open_=0.0):
    """Lattice in the bind pose, right side. Mirrors membrane.ts."""
    A = np.array([at(a) for a, _ in sh['ribs']]) if A is None else A
    Bp = np.array([at(b) for _, b in sh['ribs']]) if Bp is None else Bp
    n, c = len(A), sh['cols']
    shut = 1 - open_
    root = (A[0] + Bp[0]) / 2
    G = np.zeros((n, c, 3))
    for i in range(n):
        u = i / (n - 1)
        bow = np.sin(np.pi * u)
        b = lerp(Bp[i], A[i], sh['sag'] * shut + 0.22 * sh['cape'] * bow * open_)
        mid = (A[i] + b) / 2
        for j in range(c):
            v = j / (c - 1)
            env = np.sin(np.pi * v)
            p = lerp(A[i], b, v)
            if not sh['cape']:
                p = p + (root - mid) * sh['scallop'] * env ** 0.8 * u ** 2
                # slack hangs beside the flank in soft pleats
                hang = env * shut * (0.35 + 0.65 * u)
                p = p + np.array([0.03, -0.035, 0.0]) * hang
                p = p + np.array([0.022, 0.012, 0.0]) * (1 if j % 2 else -1) * env * shut * (0.4 + 0.6 * u)
                p = p + np.array([0.03, 0, 0]) * open_ * env * u * u
            G[i, j] = p
    return G


def reference(sh):
    """The same lattice with the arm spread, used only to lay out UVs."""
    S, E, W = B['upperArmR'], B['foreArmR'], B['handR']
    l1, l2 = np.linalg.norm(E - S), np.linalg.norm(W - E)
    E2 = S + norm((1, 0.25, -0.1)) * l1
    W2 = E2 + norm((1, 0.45, -0.15)) * l2

    def mv(b, p):
        if b == 'upperArmR':
            return S + (E2 - S) * ((p - S) @ (E - S)) / l1 ** 2
        if b == 'foreArmR':
            return E2 + (W2 - E2) * ((p - E) @ (W - E)) / l2 ** 2
        return p
    f = lambda a: lerp(mv(a[0], a[1]), mv(a[2], a[3]), a[4])
    return lattice(sh, np.array([f(a) for a, _ in sh['ribs']]), np.array([f(b) for _, b in sh['ribs']]), 1.0)


def unwrap(G0, G1, k=0.6):
    """Flatten a compromise between the folded and open lattices. Returns metres (n, c, 2)."""
    L = lambda G, ax: np.linalg.norm(np.diff(G, axis=ax), axis=2)
    dv = np.maximum(lerp(L(G0, 1), L(G1, 1), k), 0.012)
    du = np.maximum(lerp(L(G0, 0), L(G1, 0), k), 0.012)
    n, c, _ = G0.shape
    x = np.c_[np.zeros(n), np.cumsum(dv, 1)]
    x -= x[:, -1:] * 0.35
    step = du.mean(1)
    # let each column keep some of its own length, without folding
    y = np.r_[np.zeros((1, c)), np.cumsum(0.6 * step[:, None] + 0.4 * du, 0)]
    Q = np.stack([x, y], -1)
    return Q - Q.reshape(-1, 2).min(0)


def resample(G, sub, smooth=True):
    n, c, k = G.shape
    gi, gj = np.arange(n), np.arange(c)
    I = np.linspace(0, n - 1, (n - 1) * sub + 1); J = np.linspace(0, c - 1, (c - 1) * sub + 1)
    ii, jj = np.meshgrid(I, J, indexing='ij')
    if smooth and sub > 1:
        P = np.stack([RectBivariateSpline(gi, gj, G[..., q], kx=3, ky=min(3, c - 1))(I, J) for q in range(k)], -1)
    else:
        P = RegularGridInterpolator((gi, gj), G)((ii, jj))
    return P, ii, jj


def add_membrane(cr, neck_pt):
    SH = sheets(neck_pt)
    layout, data = [], []
    enc = lambda a: [a[0], *[round(float(x), 4) for x in a[1]], a[2], *[round(float(x), 4) for x in a[3]], round(a[4], 4)]
    rects = [(0.0, 0.0, 1.0, 0.72), (0.0, 0.73, 1.0, 1.0)]
    for sh, rect in zip(SH, rects):
        G = lattice(sh)
        n, c, _ = G.shape
        for i in range(n):
            for j in range(c):
                cr.bone(f'web{sh["name"]}R{i * c + j}', 'root', G[i, j], mirror=True)
        layout.append(dict(name='web' + sh['name'], cols=c, cape=sh['cape'], sag=sh['sag'], scallop=sh['scallop'],
                           ribs=[[enc(a), enc(b)] for a, b in sh['ribs']]))
        Q = unwrap(G, reference(sh), 1.0 if sh['cape'] else 0.6)
        if sh['cape']:
            Q = Q[..., ::-1].copy()
        data.append((sh, G, Q, rect, cr.skel.index(f'web{sh["name"]}R0')))

    def wts(base, n, c, ii, jj):
        fi, fj = ii.ravel(), jj.ravel()
        i0 = np.minimum(fi.astype(int), n - 2); j0 = np.minimum(fj.astype(int), c - 2)
        a, b = fi - i0, fj - j0
        Wt = np.zeros((len(fi), len(cr.skel.bones))); r = np.arange(len(fi))
        for di, dj, w in ((0, 0, (1 - a) * (1 - b)), (1, 0, a * (1 - b)), (0, 1, (1 - a) * b), (1, 1, a * b)):
            Wt[r, base + 2 * ((i0 + di) * c + j0 + dj)] += w
        return Wt

    def free_edge(sh, Q):
        E = Q[:, -1] if sh['cape'] else Q[-1]
        E = np.concatenate([lerp(E[i], E[i + 1], np.linspace(0, 1, 8)[:, None]) for i in range(len(E) - 1)])
        return E

    kit = Kit(cr)

    def make(l):
        for s, (sh, G, Q, rect, base) in enumerate(data):
            n, c, _ = G.shape
            sub = (2, 1, 1)[l]
            P, ii, jj = resample(G, sub)
            T, _, _ = resample(Q, sub, False)
            if l == 2:
                rows = np.unique(np.r_[np.arange(0, n, 2), n - 1]); cols = np.unique(np.r_[np.arange(0, c, 2), c - 1])
                P, T, ii, jj = (X[rows][:, cols] for X in (P, T, ii, jj))
            ext = Q.reshape(-1, 2).max(0)
            uv = T / ext
            W = wts(base, n, c, ii, jj)
            u, v = ii / (n - 1), jj / (c - 1)
            thin = (sstep(0.35, 1.0, v) * np.sin(np.pi * u) if sh['cape'] else sstep(0.6, 1.0, u) * (0.4 + 0.6 * np.sin(np.pi * v))).ravel()
            # both faces share the mottled coat
            for f in (False, True):
                kit.add(geo.grid(P, uv=uv, flip=f), W, rect, thin=thin)
        return kit.done()

    def paint(tx):
        Q = np.zeros((tx.n, 3)); edge = np.zeros(tx.n); flow = np.zeros((tx.n, 3)); inner = np.zeros(tx.n)
        vQ = np.zeros((len(tx.src.v), 3)); vF = np.zeros((len(tx.src.v), 3))
        part = next(p for p in cr.parts if p.name == 'membrane')
        vuv = (tx.src.uv * cr.res - part.tmap[0]) @ part.tmap[2].T
        for s, (sh, G, Qs, rect, base) in enumerate(data):
            ext = Qs.reshape(-1, 2).max(0)
            E = cKDTree(free_edge(sh, Qs))
            root = Qs[0].mean(0)
            sel, a, b = sub_uv(tx, rect)
            q = np.c_[a, b][sel] * ext
            Q[sel] = np.c_[q, np.full(len(q), 2.0 + s)]
            edge[sel] = E.query(q)[0]
            d = q - root
            inner[sel] = np.linalg.norm(d, axis=1)
            bias = [0.1, 0.02] if sh['cape'] else [0.02, 0.1]
            fl = norm(d + bias)
            flow[sel] = np.c_[fl, np.zeros(len(q))]
            r = np.array(rect); vq = (vuv - r[:2]) / (r[2:] - r[:2])
            vs = np.all((vq > -0.01) & (vq < 1.01), 1)
            vQ[vs] = np.c_[vq[vs] * ext, np.full(vs.sum(), 2.0 + s)]
            vF[vs] = np.c_[norm(vQ[vs, :2] - root + bias), np.zeros(vs.sum())]
        c = coat(Q, 1.35, 20)
        glow = sstep(0.1, 0.0, edge)
        c = mix(c, c * [1.15, 1.0, 0.9], glow * 0.6)
        tx.fill(c)
        # grow strands in the flat layout
        keep = tx.src
        F = keep.f[vQ[keep.f[:, 0], 2] > 0]
        _, first = np.unique(np.round(vQ[F].mean(1) * 1e4), axis=0, return_index=True)
        N = np.tile([0, 0, 1.0], (len(vQ), 1))
        src = Source(Mesh(vQ, F[first], N, keep.uv), keep.F, keep.b)
        src.tri, src.res = keep.tri, keep.res
        src.texel_size = lambda idx: 0.0022
        P0, N0 = tx.P, tx.N
        tx.src, tx.P, tx.N, tx.flow = src, Q, np.tile([0, 0, 1.0], (tx.n, 1)), flow
        tx.fur(length=0.022, depth=0.6, clump=0.6, clump_len=0.04, contrast=0.2, tip=0.1, density=1.2, rough=0.72, fuzz=0.85, gloss=0.2, jitter=0.12)
        # carry the relief back into bind space
        T, Bt = (norm(x) for x in tri_frames(keep.v, keep.uv, keep.f))
        g = tx.grad
        tx.grad = T[keep.tri] * g[:, :1] + Bt[keep.tri] * g[:, 1:2]
        tx.src, tx.P, tx.N = keep, P0, N0
        tx.occl *= 0.75 + 0.25 * sstep(0.0, 0.2, inner)

    cr.add_mesh('membrane', make, paint, tile=(400, 480), bone=kit.weights, ao=0)

    return layout


def paint_tufts(tx, tones):
    k = len(tones)
    q = tx.uv[:, 0] * k
    i = np.minimum(q.astype(int), k - 1)
    u, v = q - i, tx.uv[:, 1]
    a, sh = strands(u, v, 3)
    a2, _ = strands(u, v, 5)
    tx.alpha = np.where(i % 2 == 0, a, a2)
    C = np.array([col(t) for t in tones])[i]
    tx.fill(C * sh[:, None], rough=0.75, fuzz=0.9, gloss=0.2)
