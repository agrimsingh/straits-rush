"""The wardrobe. Each garment is generated over a body type."""
import numpy as np
from scipy.spatial import ConvexHull
from core import *
from body import *
from cloth import *


def neckline(th, front=1.44, side=1.462, back=1.468, v=0.0):
    c = np.cos(th)
    y = side + (front - side) * np.maximum(c, 0) ** 1.5 + (back - side) * np.maximum(-c, 0)
    return y - v * np.clip(1 - np.abs(np.angle(np.exp(1j * th))) / 0.6, 0, 1)


def shell(t, ease):
    t.R = t.R + ease
    return t


def finish(t, fo, w, tint, res, fabric, seed, top=0, bot=8, floor=None, depth=0.03):
    h = fo.h
    t.R = t.R + h
    if floor is not None:
        t.R = np.maximum(t.R, floor)
    if bot:
        t = hem(t, depth, n=bot)
    if top:
        t = hem(t, 0.015, n=top, top=True)
    return cloth_patch(t, w, tint, res, fabric, h, (top, bot), seed)


NH = 32                      # texels per side of the armhole
SUB = (6, 4, 2)              # armhole subdivisions per side at each LOD


def seg_idx(a, b, k):
    i = np.floor(np.linspace(min(a, b), max(a, b), k + 1) + 0.5).astype(int)
    return (i if a < b else i[::-1])[:-1]


def loop(r0, c0, k, sgn):
    """Armhole perimeter from the armpit, forward, over the top and down the back."""
    r1, c1, cm = r0 + NH, c0 + NH, c0 + NH // 2
    cf, cb = (c0, c1) if sgn > 0 else (c1, c0)
    h = k // 2
    pts = [(np.full(h, r1), seg_idx(cm, cf, h)), (seg_idx(r1, r0, k), np.full(k, cf)), (np.full(k, r0), seg_idx(cf, cb, k)),
           (seg_idx(r0, r1, k), np.full(k, cb)), (np.full(h, r1), seg_idx(cb, cm, h))]
    r = np.concatenate([p[0] for p in pts] + [[r1]]); c = np.concatenate([p[1] for p in pts] + [[cm]])
    return r, c


def sleeve_tube(b, length, ease, loose, cuff, B0):
    """Sleeve growing out of the armhole loop B0."""
    y1 = SY - length
    yj = 1.25
    t = cut(b.arm, yj, y1)
    s = SY - t.C[..., 1]
    floor = t.R + 0.004
    e = ease + loose * ss(0.08, 0.3, s)
    if cuff:
        e = e * (1 - 0.8 * ss(length - 0.07, length - 0.055, s)) + 0.005 * g(s, length - 0.09, 0.02)
    t.R = t.R + e
    bridge(t, 4)
    # shoulder cap: quadratic blend from the loop to the first full ring
    n = 48
    E = t.P[0]
    u = np.linspace(0, 1, n, endpoint=False)[:, None, None]
    outw = np.maximum(np.sin(t.th), 0)[None, :, None]
    K = np.stack([np.maximum(B0[:, 0], E[:, 0]) + 0.006, B0[:, 1] - 0.004, (B0[:, 2] + E[:, 2]) / 2], 1)[None]
    K = mix((B0 + E)[None] / 2, K, 0.3 + 0.6 * outw)
    Q = (1 - u) ** 2 * B0 + 2 * u * (1 - u) * K + u ** 2 * E
    Cq = Q.mean(1, keepdims=True)
    Cq = mix(Cq, t.C[0], u)
    Dq = Q - Cq; Rq = np.linalg.norm(Dq, axis=-1)
    T = Tube(np.concatenate([np.broadcast_to(Cq, Q.shape), t.C]), np.concatenate([Dq / Rq[..., None], t.D]), np.concatenate([Rq, t.R]), t.th)
    return T, np.concatenate([Rq * 0, floor]), n


def joined_top_idx(H, W, r0, holes, rows_fixed, nrows, ncols):
    out = []
    for l, k in enumerate(SUB):
        f = (1, 0.47, 0.2)[l]
        def axis(n, fixed, spans, cnt):
            idx = list(sample_idx(n, cnt * f, fixed))
            for a, b in spans:
                idx = [i for i in idx if not (a - 3 <= i <= b + 3)] + list(seg_idx(a, (a + b) // 2, k // 2)) + list(seg_idx((a + b) // 2, b, k // 2)) + [b]
            return np.unique(idx)
        ri = axis(H, rows_fixed, [(r0, r0 + NH)], nrows)
        ci = axis(W, [0, W - 1], [(h[2], h[3]) for h in holes], ncols)
        ci = np.unique(np.r_[ci, 0, W - 1])
        out.append((ri, ci))
    return out


def warp_tube(t, r, c):
    C = np.broadcast_to(t.C, t.D.shape)
    M = lambda A: np.stack([ndi.map_coordinates(A[..., i], [r, c], order=1, mode='nearest') for i in range(3)], -1)
    return Tube(M(C), norm(M(t.D)), ndi.map_coordinates(t.R, [r, c], order=1, mode='nearest'), t.th)


def sleeve(b, o, seed, tp, lr, lc):
    length, fab, cuff = o['sl'], o['fab'], o.get('cuff', False)
    B0 = tp.base[lr, lc]
    t, floor, n = sleeve_tube(b, length, o['ease'], o['loose'] * (0.6 if length > 0.3 else 0.8), cuff, B0)
    # relax the cap
    P = t.P
    Ps = blur(P, (5, 3), True)
    wgt = (ss(0, 8, np.arange(len(P))) * ss(n + 15, n, np.arange(len(P))))[:, None, None]
    P = mix(P, Ps, wgt)
    D = P - t.C; t.R = np.linalg.norm(D, axis=-1); t.D = D / t.R[..., None]
    fo = Folds(t, seed)
    V = fo.v.max(); v1 = fo.v[n, 0]
    fo.scatter(5, v1 - 0.03, v1 + 0.06, 0.8, 0.10, 0.010, 0.0022, 0.3)
    if length > 0.3:
        ve = v1 + (1.25 - 1.10)
        fo.scatter(8, ve - 0.07, ve + 0.07, 0.35, 0.13, 0.011, 0.0028, 0.4)
        fo.scatter(5, ve + 0.07, V - 0.04, 0.5, 0.12, 0.010, 0.0022, 0.4)
    else:
        fo.drape(6, v1 - 0.04, V, 0.003, 0.014)
        fo.h += 0.005
    fo.crinkle(0.0006, 0.07, seed=seed)
    fo.h *= ss(0.0, 0.06, fo.v)
    p = finish(t, fo, joined_arm_w, 'top', (24 if length > 0.3 else 12, 16), fab, seed, floor=floor)
    p.base = base_surface(p).copy(); p.soft = 0
    p.base[:6] = mix(p.P[:6], p.base[:6], np.linspace(0, 1, 6)[:, None, None])
    p.base[0] = B0
    H = len(p.P)
    p.idx = []
    for l, k in enumerate(SUB):
        cols = np.concatenate([seg_idx(i * NH // 2, (i + 1) * NH // 2, k // 2) for i in range(8)] + [[4 * NH]])
        p.idx.append((sample_idx(H, p.res[0] * p.lod[l], p.rows), cols))
    # shared normals along the armhole
    seam(p, p.v - ((V - 0.06) if cuff else (V - 0.02)), p.u, stitch=0.005 if cuff else 0.004)
    seam(p, p.v - 0.012, p.u, stitch=0)
    inner = ss(0.2, -1, np.sin(t.th))[None]
    p.ao *= 1 - 0.3 * inner * ss(0.35, 0.05, p.v)
    return both(p)


def collar(shirt, fabric, seed, tint='top', stand=0.024, leaf=0.042, spread=1.0):
    """Shirt collar grown from the neckline of the shirt grid: a band and a folded leaf."""
    G, N = shirt.base[6:], shirt.N[6:]
    W = G.shape[1]
    # walk from just right of the front, round the back, to just left of the front
    order = np.r_[np.arange(W // 2 + 3, W - 1), np.arange(0, W // 2 - 2)][::3]
    G, N = G[:, order], N[:, order]
    th = np.arctan2(G[0, :, 0], -(G[0, :, 2] - 0.012))
    a = np.abs(th)
    # arc length down each column
    L = np.r_[np.zeros((1, len(order))), np.cumsum(np.linalg.norm(np.diff(G, axis=0), axis=2), 0)]
    point = g(a, 0.55, 0.35) * spread
    ln = leaf * (1 + 0.45 * point) * (0.45 + 0.55 * ss(0.1, 0.5, a))
    st = stand * (0.35 + 0.65 * ss(0.1, 1.2, a))
    rad = norm((G[0] - [0, 0, 0.012]) * [1, 0, 1])
    up = np.array([0, 1.0, 0])

    def on(d, off):
        out = np.empty_like(G[0])
        for j in range(len(order)):
            i = np.interp(d[j], L[:, j], np.arange(len(G)))
            i0 = min(int(i), len(G) - 2); t = i - i0
            out[j] = mix(G[i0, j], G[i0 + 1, j], t) + norm(mix(N[i0, j], N[i0 + 1, j], t)) * off
        return out
    base = G[0] - rad * (0.002 + 0.006 * np.abs(np.sin(th)))[:, None]
    topc = base + up * st[:, None] - rad * (0.006 + 0.012 * np.abs(np.sin(th)))[:, None]
    rows = [base - up * 0.012 - rad * 0.008, mix(base, topc, 0.5), topc, topc + rad * 0.004 + up * 0.002]
    for k in np.linspace(0.15, 1, 8):
        tgt = on(ln * k, 0.007)
        rows.append(mix(topc + rad * 0.006, tgt, ss(0, 0.6, k)) + rad * 0.004 * (1 - k))
    rows.append(on(ln, 0.002))
    rows.append(on(ln * 0.6, 0.002))
    P = np.array(rows)
    # resample to more rows
    r = np.linspace(0, len(P) - 1, 40)
    P = blur(resample(P, r, np.arange(len(order))), (1.0, 1.0))
    p = Patch(P, closed=False, inside=(0, 1.40, 0.012), mat='cloth', tint=tint, w=trunk_w, res=(8, 24), col=srgb(BASE), rough=FABRIC[fabric][0])
    p.col *= (1 + 0.03 * noise(P, 0.03, 2, seed))[..., None]
    s = np.linspace(0, 1, 40)[:, None] * np.ones(len(order))
    p.ao = 1 - 0.2 * ss(0.18, 0.1, s) - 0.4 * ss(0.85, 0.92, s)
    p.rows = [8, 33]
    p.lod = (1, 0.6, 0.35)
    return p


TOPS = {
    # sleeve length, hem y, ease, looseness, fabric, extras
    'shirt': dict(sl=0.525, hem=0.985, ease=0.005, loose=0.006, fab='shirt', collar=True, placket=True, tuck=True, cuff=True, pocket=True),
    'shirt_s': dict(sl=0.18, hem=0.86, ease=0.008, loose=0.014, fab='shirt', collar=True, placket=True, pocket=True),
    'polo_st': dict(sl=0.18, hem=0.87, ease=0.007, loose=0.011, fab='knit', collar=True, placket='short', stripe=0.05, vneck=0.035),
    'polo': dict(sl=0.17, hem=0.87, ease=0.007, loose=0.011, fab='knit', collar=True, placket='short', vneck=0.04),
    'tee': dict(sl=0.18, hem=0.87, ease=0.007, loose=0.014, fab='cotton', rib=True),
    'blouse': dict(sl=0.16, hem=0.90, ease=0.006, loose=0.012, fab='cotton', neck=1.418, rib=True),
    'tunic': dict(sl=0.52, hem=0.66, ease=0.009, loose=0.016, fab='drape', neck=1.432, flare=0.03, fall=0.02, boxy=0.016),
    'longtee': dict(sl=0.52, hem=0.88, ease=0.006, loose=0.011, fab='cotton', rib=True),
    'summer': dict(sl=0.15, hem=0.985, ease=0.006, loose=0.014, fab='drape', neck=1.415, tuck=True, vneck=0.015),
    'dress': dict(sl=0.16, hem=0.36, ease=0.006, loose=0.006, fab='drape', neck=1.418, vneck=0.02, flare=0.07, dress=True, print=0.04),
    'print_top': dict(sl=0.2, hem=0.84, ease=0.008, loose=0.016, fab='drape', neck=1.42, vneck=0.02, print=0.035, placket=True),
    'office_bl': dict(sl=0.52, hem=0.985, ease=0.006, loose=0.010, fab='shirt', collar=True, placket=True, tuck=True, vneck=0.025),
    'kid_tee': dict(sl=0.2, hem=0.82, ease=0.012, loose=0.024, fab='cotton', rib=True, stripe=0.07, neck=1.43, fall=0.04),
}


def lower_extent(b, t):
    """Radius needed for a torso tube to clear both legs."""
    need = np.zeros_like(t.R)
    low = t.C[:, 0, 1] < 1.0
    if low.any():
        F = Field()
        F.S, F.T, F.n = list(b.leg_f.S), b.leg_f.T, b.leg_f.n
        F.S = [np.r_[r[:3], 1, r[4:]] for r in F.S]
        # bridge the gap between the legs
        F.loft([(0.0, 0, 0.004, 0.14, 0.065, 0.07, 3.0), (0.5, 0, 0.0, 0.145, 0.07, 0.07, 3.0), (0.85, 0, 0.005, 0.158, 0.09, 0.095, 2.6), (0.95, 0, 0.005, 0.145, 0.088, 0.088, 2.4)])
        C = np.broadcast_to(t.C[low], t.D[low].shape).copy()
        # start inside a leg-spanning core
        need[low] = F.cast(C, t.D[low], 0.4)
    return need


def clear_hands(t, lim=0.178):
    """Softly narrow the sides where the hands hang, since the shared rig holds the arms close in."""
    dx = np.abs(t.D[..., 0])
    x = t.R * dx
    k = lim - 0.02
    xs = np.where(x > k, k + 0.02 * np.tanh((x - k) / 0.02), x)
    w = ss(1.15, 1.0, t.C[..., 1]) * ss(0.4, 0.72, t.C[..., 1])
    t.R = t.R * mix(1.0, np.where(x > k, xs / np.maximum(x, 1e-6), 1.0), w)
    return t


def extend(t, y1):
    """Continue a torso tube straight down to y1."""
    y0 = t.C[-1, 0, 1]
    n = int((y0 - y1) / 0.0025)
    if n <= 0:
        return t
    C = np.repeat(np.broadcast_to(t.C[-1:], t.D[-1:].shape), n, 0).copy()
    C[..., 1] = np.linspace(y0, y1, n + 1)[1:, None]
    return Tube(np.concatenate([np.broadcast_to(t.C, t.D.shape), C]), np.concatenate([t.D, np.repeat(t.D[-1:], n, 0)]),
                np.concatenate([t.R, np.repeat(t.R[-1:], n, 0)]), t.th)


def convex(t, w):
    """Pull the front of each ring out to its convex hull, so cloth spans the chest in one plane."""
    P = t.P
    R = t.R.copy()
    for i in np.where(w.max(1) > 0.01)[0][::2]:
        q = P[i, :-1][:, [0, 2]]; c = t.C[i, 0][[0, 2]]
        d = norm(t.D[i][:, [0, 2]])
        hull = q[ConvexHull(q).vertices] - c
        e0, e1 = hull, np.roll(hull, -1, 0)
        E = e1 - e0
        den = d[:, None, 0] * E[None, :, 1] - d[:, None, 1] * E[None, :, 0]
        den = np.where(np.abs(den) < 1e-12, 1e-12, den)
        s = (e0[None, :, 0] * E[None, :, 1] - e0[None, :, 1] * E[None, :, 0]) / den
        u = (e0[None, :, 0] * d[:, None, 1] - e0[None, :, 1] * d[:, None, 0]) / den
        r = np.where((u >= -1e-6) & (u <= 1 + 1e-6) & (s > 0), s, 0).max(1)
        r0 = np.linalg.norm(q - c, axis=1)
        k = np.maximum(r[:-1] / np.maximum(r0, 1e-6), 1); k = np.r_[k, k[0]]
        for j in (i, min(i + 1, len(R) - 1)):
            R[j] = t.R[j] * mix(1, k, w[j])
    t.R = blur(R, (2, 2), True)
    return t


def placket(p, v0, end, w, seed, fab, step):
    """Raised placket strip with solid buttons, laid on the front of the shirt."""
    c = p.P.shape[1] // 2
    rows = np.where((v0[:, c] > 0.012) & (v0[:, c] < end))[0]
    cols = np.arange(c - 6, c + 7)
    G = p.base[rows][:, cols]; N = norm(blur(p.N, 3, True))[rows][:, cols]
    x = np.linspace(-1, 1, len(cols))[None]
    s = np.linspace(0, 1, len(rows))[:, None]
    lift = 0.0025 * ss(1.0, 0.75, np.abs(x)) * ss(0, 0.03, s) * ss(1, 0.97, s) - 0.001
    q = Patch(G + N * lift[..., None], False, G - N * 0.1, mat='cloth', tint='top', w=w, res=(max(5, len(rows) // 8), 4), col=srgb(BASE), rough=FABRIC[fab][0])
    q.col = p.col[rows][:, cols].copy()
    q.ao = p.ao[rows][:, cols] * (0.85 + 0.15 * ss(1, 0.7, np.abs(x)))
    q.lod = (1, 0.6, 0.4); q.maxlod = 1
    out = [q]
    a = np.linspace(0, 2 * np.pi, 13)[None]
    rr = np.array([0.0062, 0.006, 0.0052, 0.0005])[:, None]; hh = np.array([0.0, 0.0015, 0.0028, 0.003])[:, None]
    first = None
    for k in np.arange(0.05, end - 0.02, step):
        i = int(np.argmin(np.abs(v0[:, c] - k)))
        o = p.base[i, c] + p.N[i, c] * 0.002; n = p.N[i, c]
        t1 = norm(np.cross(n, [0, 1, 0])); t2 = np.cross(n, t1)
        B = o + n * hh[..., None] + (np.cos(a)[..., None] * t1 + np.sin(a)[..., None] * t2) * rr[..., None]
        b = Patch(B, True, o - n * 0.01, mat='hard', tint='top', w=w, res=(2, 6), col=srgb(BASE) * 1.15, rough=0.35)
        b.lod = (1, 1, 1); b.maxlod = 0
        if first is None:
            first = b
        else:
            b.share = first
        out.append(b)
    return out


def stripes(q, x, pitch):
    """Crisp yarn-dyed stripes: one broad band and one narrow."""
    ph = (x / pitch) % 1
    e = 0.002 / pitch
    st = ss(0.1 - e, 0.1 + e, ph) * ss(0.42 + e, 0.42 - e, ph) + ss(0.62 - e, 0.62 + e, ph) * ss(0.74 + e, 0.74 - e, ph)
    q.col = q.col * (1 - 0.6 * st)[..., None]
    q.bump = q.bump + 0.0002 * st


def sprigs(q, size, seed):
    """Small scattered floral print, kept within the garment's tint."""
    rng = np.random.default_rng(seed)
    n = max(1, int(round(2 * np.pi * q.tube.R.mean() / size)))
    su = 2 * np.pi * q.tube.R.mean() / n
    gv = np.floor(q.v / size); off = (gv % 2) * 0.5
    gu = np.floor(q.u / su + off)
    J = rng.uniform(-1, 1, (64, 64, 4))
    j = J[gu.astype(int) % n % 64, gv.astype(int) % 64]
    x = (q.u / su + off - gu - 0.5 - 0.15 * j[..., 0]) * su / size
    y = q.v / size - gv - 0.5 - 0.15 * j[..., 1]
    r = np.hypot(x, y); a = np.arctan2(y, x) + 3 * j[..., 2]
    pet = 0.17 + 0.07 * np.cos(5 * a)
    m = ss(pet + 0.02, pet - 0.02, r)
    ca, sa = np.cos(a), np.sin(a)
    lx, ly = r * ca - 0.3, r * sa
    leaf = ss(1.1, 0.9, np.hypot(lx / 0.12, ly / 0.05))
    q.col = q.col * (0.9 + 0.4 * m - 0.35 * ss(0.07, 0.04, r) - 0.2 * leaf)[..., None]


def long_ish(hy):
    return hy < 0.8


def top(b, kind, seed=1):
    o = TOPS[kind]
    fab = o['fab']
    th = b.torso.th
    ny = neckline(th, o.get('neck', 1.425 if o.get('collar') else 1.415), 1.445 if o.get('collar') else 1.44, 1.455 if o.get('collar') else 1.45, v=o.get('vneck', 0.012 if o.get('collar') else 0))
    hy = o['hem']
    t = cut_surface(b.torso, ny, max(hy, 0.86), W=361)
    if hy < 0.86:
        t = extend(t, hy)
    need = lower_extent(b, t)
    y = t.C[..., 1]
    body_r = np.maximum(t.R, need)
    t.R = body_r.copy()
    c = np.cos(th)[None]
    ease = o['ease'] * ss(1.46, 1.41, y) + o['loose'] * ss(1.34, 1.12, y) * (0.5 + 0.5 * np.abs(c))
    ease = ease + o.get('flare', 0) * (ss(1.08, hy, y) ** 0.8 if o.get('dress') else ss(1.05, hy, y))
    # extra clearance over the waistband
    ease = ease + ((0.018 if hy < 0.8 else 0.008) * ss(1.08, 1.0, y) if not (o.get('tuck') or o.get('dress')) else 0)
    t.R = t.R + ease
    i0 = int(np.argmax(y[:, 0] < 1.36))
    hang(t, o.get('fall', 0.10 if o['loose'] > 0.015 else 0.22), i0)
    if o.get('boxy'):
        t.R = t.R + o['boxy'] * ss(1.38, 1.27, y) * np.maximum(c, 0) ** 0.7
    convex(t, ss(1.37, 1.32, y) * ss(1.05, 1.15, y) * ss(-0.1, 0.3, c) * np.ones_like(t.R))
    if hy < 0.8 and not o.get('dress'):
        # below the waist a tunic settles back toward the skirt so no wide opening shows when seated
        t.R = np.minimum(t.R, body_r + 0.024 + 0.2 * np.maximum(y - 0.85, 0) + o.get('flare', 0) * 0.5 * ss(0.95, hy, y))
        t.R = blur(t.R, (6, 2), True)
    if o.get('tuck'):
        t.R = mix(t.R, body_r + 0.002, ss(1.08, 1.015, y))
        t.R = t.R + 0.004 * g(y, 1.06, 0.02)
    bridge(t, 5)
    # necklines sit close to the skin
    if not o.get('collar'):
        t.R = mix(body_r - 0.003, t.R, ss(0, 14, np.arange(len(t.R)))[:, None])
    floor = body_r + (0.0 if o.get('tuck') else 0.004)
    floor = np.minimum(floor, t.R)
    if not o.get('tuck'):
        r_ = t.R.copy(); clear_hands(t, 0.166 if long_ish(hy) else 0.178); floor = np.minimum(floor, t.R - 0.003)
    if o.get('tuck'):
        t.R = mix(t.R, body_r - 0.006, ss(1.04, 1.015, y)); floor = np.minimum(floor, t.R)
    # armholes: round the rectangular openings in the grid
    W = 361
    cm = 270
    r0 = int(np.argmax(t.P[:, cm, 1] < 1.405))
    holes = [(r0, r0 + NH, c - NH // 2, c + NH // 2) for c in (90, 270)]
    ii, jj = np.mgrid[0:len(t.R), 0:W].astype(float)
    ri_, cj_ = ii.copy(), jj.copy()
    for (a0, a1, c0, c1) in holes:
        di, dj = (ii - (a0 + a1) / 2) / (NH / 2), (jj - (c0 + c1) / 2) / (NH / 2)
        q = np.maximum(np.abs(di), np.abs(dj))
        # square -> disc mapping, fading out away from the hole
        sc_ = np.maximum(q, 1)
        ex = (dj / sc_) * np.sqrt(1 - (di / sc_) ** 2 / 2) * sc_; ey = (di / sc_) * np.sqrt(1 - (dj / sc_) ** 2 / 2) * sc_
        wgt = ss(2.0, 1.0, q)
        ri_ += (ey - di) * wgt * NH / 2 * 1.0 + di * wgt * 4
        cj_ += (ex - dj) * wgt * NH / 2 + dj * wgt * 6
    t = warp_tube(t, ri_, cj_)
    floor = ndi.map_coordinates(floor, [ri_, cj_], order=1, mode='nearest')
    y = t.C[..., 1]
    fo = Folds(t, seed)
    V = fo.v.max()
    vat = lambda yy: float(np.interp(-yy, -y[:, 0], fo.v[:, 0]))
    amp = 0.0025 + 0.1 * o['loose']
    # tension folds from the armpits toward the chest and back
    for sgn in (-1, 1):
        for k in range(3):
            uc = sgn * (fo.circ / 4 - 0.07 - 0.02 * k)
            fo.crease(uc, vat(1.24 - 0.04 * k), sgn * -0.6 + 0.1 * k, 0.16, 0.012, amp * 0.6, 0.2)
            uc = sgn * (fo.circ / 4 + 0.07 + 0.02 * k)
            fo.crease(uc, vat(1.24 - 0.04 * k), sgn * 0.6, 0.16, 0.012, amp * 0.5, -0.2)
    if o.get('tuck'):
        fo.drape(18, vat(1.2), vat(1.04), 0.003, 0.010)
        fo.h *= ss(vat(0.99), vat(1.04), fo.v)
        fo.scatter(12, vat(1.15), vat(1.05), 0.2, 0.12, 0.009, 0.0028)
    else:
        fo.drape(14, vat(1.25), V, amp * 1.2, 0.022)
        fo.scatter(10, vat(1.15), V - 0.05, 0.3, 0.15, 0.011, amp * 0.55, 0.5)
        # cloth lies flatter over the centre front and back, and valleys never hit the body
        fo.h = fo.h * (1 - 0.7 * g(fo.u, 0, 0.05)) + 0.004 * ss(vat(1.2), vat(1.0), fo.v)
    fo.crinkle(0.0005, 0.12, seed=seed)
    fo.h *= ss(0.0, 0.08, fo.v)
    for (a0, a1, c0, c1) in holes:
        fo.h *= ss(1.0, 2.0, np.maximum(np.abs(ii - (a0 + a1) / 2), np.abs(jj - (c0 + c1) / 2)) / (NH / 2))
    w = joined_torso_w if hy > 0.8 else (lambda P: np.where(P[:, 1:2] > 1.0, joined_torso_w(P), drape_w(P, DRAPE)))
    long_ = hy < 0.8
    p = finish(t, fo, w, 'top', (40 if long_ else 30, 44), fab, seed, top=6, bot=0 if o.get('tuck') else 8, floor=floor, depth=0.012 if long_ else 0.03)
    p.P = p.P.copy()
    p.holes = [(a0 + 6, a1 + 6, c0, c1) for a0, a1, c0, c1 in holes]
    p.idx = joined_top_idx(len(p.P), W, r0 + 6, p.holes, p.rows, *p.res)
    p.base = base_surface(p)
    p.soft = 0
    lr, lc = loop(r0 + 6, 270 - NH // 2, NH, 1)
    v0 = p.v - p.v[6]
    if o.get('rib'):
        rib = ss(0.02, 0.016, v0)
        p.bump = p.bump + 0.0008 * rib + 0.0003 * rib * np.sin(p.u * 2 * np.pi / 0.005)
        seam(p, v0 - 0.019, p.u, stitch=0)
    if not o.get('tuck'):
        seam(p, (V - v0) - 0.022, p.u, stitch=-0.004)
    for sgn in (-1, 1):
        seam(p, np.where(v0 > 0.2, p.u - sgn * fo.circ / 4, 1), p.v, stitch=0)
    front = np.abs(p.u) < 0.2
    if o.get('stripe'):
        stripes(p, p.P[..., 1], o['stripe'])
    if o.get('print'):
        sprigs(p, o['print'], seed)
    if o.get('dress'):
        seam(p, p.P[..., 1] - 1.07, p.u, width=0.002, stitch=0)
    extra = []
    if o.get('placket'):
        end = V - (0.07 if o.get('tuck') else 0.02) if o['placket'] is True else 0.15
        step = 0.09 if end > 0.2 else 0.045
        m = (v0 < end) & front
        pl = ss(0.017, 0.015, np.abs(p.u)) * m
        p.bump = p.bump + 0.003 * pl
        p.col *= (1 - 0.3 * g(p.u, 0.0, 0.0018) * m)[..., None]
        for sgn in (-1, 1):
            seam(p, np.where(m, p.u * sgn - 0.016, 1), p.v, stitch=-0.004)
        extra = placket(p, v0, end, w, seed, fab, step)
        p.ao = p.ao * (1 - 0.35 * g(np.abs(p.u), 0.019, 0.004) * m)
        for k in np.arange(0.05, end - 0.02, step):
            button(p, 0.0, k + p.v[6, 0], 0.006)
    if o.get('pocket'):
        d = rect_d(p.u, v0, -0.10, 0.25, 0.05, 0.06)
        p.bump = p.bump + 0.0004 * ss(0.002, -0.002, d)
        seam(p, d, p.u + p.v, stitch=-0.004)
    # occlusion under the arms and chin
    side = np.abs(np.sin(th))[None]
    p.ao *= 1 - 0.35 * side ** 4 * g(p.P[..., 1], 1.25, 0.1)
    p.ao *= 1 - 0.15 * ss(0.06, 0.0, v0)
    p.sway = skirt_sway(p.P[..., 1]) if long_ else (0.0 if o.get('tuck') else 0.12 * ss(1.0, hy, p.P[..., 1]))
    parts = [p] + sleeve(b, o, seed + 3, p, lr, lc) + extra
    if o.get('stripe'):
        stripes(parts[1], 1.6 - parts[1].v, o['stripe'])
    if o.get('print'):
        sprigs(parts[1], o['print'], seed + 1)
    if o.get('collar'):
        parts.append(collar(p, fab, seed, leaf=0.036 if kind.startswith('polo') else 0.04, stand=0.015 if kind.startswith('polo') else 0.017))
    return parts


BOTTOMS = {
    'trousers': dict(hem=0.07, ease=0.006, loose=0.007, fall=0.10, fab='wool', belt=True, crease=True),
    'jeans': dict(hem=0.07, ease=0.005, loose=0.008, fall=0.07, fab='denim', denim=True),
    'chinos': dict(hem=0.075, ease=0.006, loose=0.008, fall=0.10, fab='twill'),
    'wide': dict(hem=0.07, ease=0.006, loose=0.014, fall=0.05, fab='drape'),
    'capri': dict(hem=0.30, ease=0.007, loose=0.011, fall=0.06, fab='drape'),
    'shorts': dict(hem=0.58, ease=0.008, loose=0.018, fall=0.03, fab='twill'),
}
WAIST = 1.02


def hip_shell(b, y1=0.83, ease=0.008):
    t = cut(b.torso, WAIST, y1, W=300)
    t.R = np.maximum(t.R, lower_extent(b, t) * ss(0.95, 0.9, t.C[..., 1]))
    t.R = t.R + ease
    return bridge(t, 4)


def bottom(b, kind, seed=5):
    if kind in SKIRTS:
        return skirt(b, kind, seed)
    o = BOTTOMS[kind]
    fab = o['fab']
    # hips
    # the lower edge rises to the crotch at the midline and tucks inside the legs elsewhere
    cth = np.cos(b.torso.th)
    t = cut(b.torso, WAIST, 0.80 + 0.035 * np.abs(cth) ** 6 + 0.01 * np.maximum(cth, 0) + 0.03 * np.maximum(-cth, 0), W=300)
    yy = t.C[..., 1]
    t.R = np.maximum(t.R, lower_extent(b, t) * ss(0.95, 0.9, yy)) + o['ease']
    bridge(t, 4)
    clear_hands(t, 0.166)
    s_ = np.linspace(0, 1, len(t.R))[:, None]
    t.R = t.R * (1 - 0.12 * ss(0.7, 1.0, s_) - 0.3 * ss(0.55, 1.0, s_) * np.abs(np.cos(t.th))[None] ** 8 - 0.1 * ss(0.45, 0.95, s_) * np.maximum(-np.cos(t.th), 0)[None])
    fo = Folds(t, seed)
    fo.scatter(6, 0.08, 0.2, 0.5, 0.12, 0.01, 0.003, 0.4, u=(-0.12, 0.12))
    hip = finish(t, fo, hip_w, 'bottom', (10, 36), fab, seed, top=6, bot=0)
    v0 = hip.v - hip.v[6]
    seam(hip, v0 - 0.04, hip.u, stitch=0.005, tone=1.3 if o.get('denim') else 1)
    fly = np.where((v0 > 0.04) & (v0 < 0.17), hip.u - 0.03 * ss(0.17, 0.13, v0), 1)
    seam(hip, fly, hip.v, stitch=0.004, tone=1.3 if o.get('denim') else 1)
    for sgn in (-1, 1):
        pk = np.where((v0 > 0.04) & (v0 < 0.16), hip.u * sgn - (0.10 + (v0 - 0.04) * 0.9), 1)
        seam(hip, pk, hip.v, width=0.002, stitch=0.006)
    button(hip, 0, hip.v[6, 0] + 0.02, 0.007)
    parts = [hip]
    if o.get('belt'):
        bt = cut(b.torso, WAIST - 0.004, WAIST - 0.036, H=16, W=200)
        bt.R = bt.R + o['ease'] + 0.005
        bt = hem(hem(bt, 0.01, 0.006, 4), 0.01, 0.006, 4, top=True)
        bp = Patch(bt.P, True, bt.C, mat='leather', tint='none', w=hip_w, res=(3, 32), col=srgb('#2a211c'), rough=0.5)
        bp.rows = [4, 19]
        bp.col *= (1 + 0.1 * noise(bt.P, 0.01, 2, 3))[..., None]
        bp.rough = bp.rough + 0.1 * noise(bt.P, 0.03, 2, 4)
        u, v, a = coords(bt)
        bk = ss(0.002, 0, rect_d(u, v, 0, v[12, 0], 0.022, 0.014))
        bp.paint(srgb('#8a8580'), bk); bp.metal = bk * 0.9; bp.rough = mix(bp.rough, 0.4, bk)
        parts.append(bp)
    # legs
    t = cut(b.leg, 0.95, o['hem'])
    y = t.C[..., 1]
    floor = t.R + 0.004
    out = np.sin(t.th)[None]
    t.R = t.R + o['ease'] * ss(0.95, 0.88, y) - 0.012 * ss(0.90, 0.96, y) + o['loose'] * ss(0.85, 0.6, y)
    hang(t, o['fall'], int(np.argmax(y[:, 0] < 0.8)))
    # keep the inner thighs from crossing far over the midline
    lim = (t.C[..., 0] + 0.004) / np.maximum(-t.D[..., 0], 1e-3)
    t.R = np.where(t.D[..., 0] < -0.05, np.minimum(t.R, np.maximum(lim, floor)), t.R)
    olim = (0.168 - t.C[..., 0]) / np.maximum(t.D[..., 0], 1e-3)
    t.R = np.where(t.D[..., 0] > 0.05, mix(t.R, np.minimum(t.R, olim), ss(0.55, 0.68, y)), t.R)
    floor = np.minimum(floor, t.R)
    bridge(t, 4)
    fo = Folds(t, seed + 1)
    V = fo.v.max()
    vat = lambda yy: float(np.interp(-yy, -y[:, 0], fo.v[:, 0]))
    uf = -np.pi / 2 * t.R.mean()   # front
    fo.scatter(5, vat(0.8), vat(0.7), 0.5, 0.13, 0.011, 0.0025, 0.3, u=(uf - 0.12, uf))
    if o['hem'] < 0.4:
        fo.scatter(6, vat(0.58), vat(0.40), 0.3, 0.12, 0.012, 0.0025, 0.5)
        fo.scatter(8, V - 0.12, V - 0.02, 0.25, 0.13, 0.011, 0.0035, 0.5)
    fo.drape(6, vat(0.7), V, 0.003 + 0.15 * o['loose'], 0.02)
    fo.crinkle(0.0005, 0.1, seed=seed)
    if o.get('crease'):
        fo.h += 0.0015 * g(fo.du(uf), 0, 0.008) * ss(0.1, 0.3, fo.v)
    fo.h *= ss(0.05, 0.15, fo.v)
    lg = finish(t, fo, leg_w, 'bottom', (26 if o['hem'] < 0.2 else 18 if o['hem'] < 0.4 else 12, 18), fab, seed + 1)
    seam(lg, lg.u, lg.v, stitch=0.005 if o.get('denim') else 0, tone=1.3)
    seam(lg, (V - lg.v) - 0.025, lg.u, stitch=-0.004)
    lg.ao *= 1 - 0.15 * ss(0, -1, out) * ss(0.5, 0.1, lg.v)
    if o.get('denim'):
        yy_ = lg.P[..., 1]
        ub = uf + fo.circ / 2
        fade = g(lg.u - uf, 0, 0.07) * (g(yy_, 0.68, 0.13) + 0.7 * g(yy_, 0.5, 0.06)) + 0.5 * g(lg.u - ub, 0, 0.06) * g(yy_, 0.72, 0.12)
        fade = fade * (0.8 + 0.35 * noise(lg.P * [1, 3, 1], 0.05, 2, 8))
        # whiskers across the upper thigh
        wh = g(yy_, 0.78, 0.05) * g(lg.u - uf + 0.03, 0, 0.07) * ss(0.5, 0.95, np.sin((yy_ + 0.25 * (lg.u - uf)) * 260 + 3 * noise(lg.P, 0.06, 2, 4)))
        lg.col *= (0.78 + 0.6 * fade + 0.25 * wh)[..., None]
        hip.col *= (0.78 + 0.3 * g(np.abs(hip.u), 0.09, 0.05) * ss(0.06, 0.16, v0))[..., None]
        thread = srgb('#c8b090')
        for d_, al in ((lg.u, lg.v), ((V - lg.v) - 0.02, lg.u)):
            lg.col *= (1 - 0.35 * g(d_, 0, 0.0025) + 0.2 * g(d_, 0, 0.012))[..., None]
            lg.bump = lg.bump - 0.001 * g(d_, 0, 0.0025) + 0.0006 * g(d_, 0.006, 0.004)
            for off in (0.006, 0.012):
                lg.paint(thread, g(d_, off, 0.0016) * 0.55)
        ins = fo.circ / 2 - np.abs(lg.u)
        lg.col *= (1 - 0.3 * g(ins, 0, 0.003))[..., None]
        lg.paint(thread, g(ins, 0.007, 0.0016) * 0.5)
        for d_ in (v0 - 0.04, fly):
            hip.paint(thread, g(d_, 0.006, 0.0018) * 0.55)
        # back pockets
        for sgn in (-1, 1):
            cu = sgn * (2 * np.pi * hip.tube.R.mean() / 2 - 0.09)
            d_ = rect_d(hip.u, v0, cu, 0.13, 0.055, 0.06)
            hip.col *= (1 - 0.3 * g(d_, 0, 0.003))[..., None]
            hip.paint(thread, g(d_, -0.007, 0.0018) * 0.5)
            hip.bump = hip.bump + 0.001 * ss(0.003, -0.003, d_)
    return parts + both(lg)


def hip_w(P):
    """Hip shell follows the same field as the legs, shared across the midline."""
    W = leg_w(P)
    x = P[:, 0]
    tot = W[:, 11] + W[:, 15]
    s = ss(-0.03, 0.03, x)
    W2 = W.copy(); W2[:, 11] = tot * (1 - s); W2[:, 15] = tot * s
    return W2


DRAPE = 0.88


def skirt_sway(y):
    """Shared by skirts and the tunics over them so the layers move together."""
    return 0.4 * ss(0.95, 0.15, y)


SKIRTS = {'skirt_long': dict(hem=0.10, flare=0.035, fab='drape', n=16), 'skirt_midi': dict(hem=0.36, flare=0.07, fab='drape', n=14)}


def skirt(b, kind, seed=5):
    o = SKIRTS[kind]
    t = extend(cut(b.torso, WAIST, 0.86, W=360), o['hem'])
    y = t.C[..., 1]
    t.R = np.maximum(t.R, lower_extent(b, t)) + 0.008
    hang(t, 0.0, 10)
    t.R = t.R + o['flare'] * ss(0.95, o['hem'], y) ** 1.1
    bridge(t, 6)
    clear_hands(t, 0.162 if o['hem'] < 0.2 else 0.172)
    fo = Folds(t, seed)
    fo.drape(o['n'], 0.2, fo.v.max(), 0.010, 0.022)
    fo.crinkle(0.002, 0.1, seed=seed)
    p = finish(t, fo, lambda P: drape_w(P, DRAPE), 'bottom', (26, 48), o['fab'], seed, top=6)
    seam(p, p.v - p.v[6] - 0.04, p.u)
    p.sway = skirt_sway(p.P[..., 1])
    return [p]
