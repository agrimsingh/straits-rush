"""Headscarf and everyday accessories."""
import numpy as np
from core import *
from body import sweep, ring_dirs, SX, SZ, Tube
from cloth import BASE, Folds, cloth_patch, hem, seam
from garments import finish, collar
from head import fitted_skull as skull, face, to_game, to_loc, EY, HS


def union(*fs):
    F = Field()
    for f in fs:
        for r in f.S:
            r = r.copy()
            if r[0] == 2:
                r[6] += F.n
            F.S.append(r)
        F.T += f.T; F.n += f.n
    return F


def obstacle(b, arms=True):
    """Body volume that hanging cloth and hair must clear."""
    F = union(b.torso_f)
    if arms:
        for r in b.arm_f.S[:1]:
            r = r.copy(); r[3] = 1; r[6] += F.n; r[2] = 0.03; F.S.append(r)
        F.T += b.arm_f.T; F.n += b.arm_f.n
    return F


def scarf_w(P):
    """Head above the jaw, chest below. The arms barely lift it."""
    y = P[:, 1]
    W = trunk_w(P)
    W[:, 2] += W[:, 3] + W[:, 4]; W[:, 3:5] = 0
    fr = ss(0.03, -0.05, P[:, 2])
    return blend(W, 4, ss(1.49 - 0.07 * fr, 1.56 - 0.09 * fr, y))


def grad(F, P, e=0.003):
    return norm(np.stack([F.dist(P + o) - F.dist(P - o) for o in np.eye(3) * e], -1))


def push_out(F, P, off, it=6):
    for _ in range(it):
        d = F.dist(P) - off
        P = P + grad(F, P) * np.maximum(-d, 0)[..., None]
    return P


def scarf_sheet(P, inside, flip, h, res, seed, turn=(True, True), closed=True, tone=1.0, tuck=0.0):
    """Thin cloth sheet with turned edges."""
    N = norm(blur(grid_normals(P, closed, flip), 3, closed))
    P = P + N * h[..., None]
    n_in = 4
    G, I, hh = [P], [inside], [h]
    if turn[0]:
        G.insert(0, np.array([P[0] - N[0] * (0.0012 * min(i, 2) + tuck * max(i - 2, 0) / 2) + (P[4] - P[0]) * 0.3 * max(i - 2, 0) for i in range(n_in, 0, -1)]))
        I.insert(0, np.repeat(inside[:1], n_in, 0)); hh.insert(0, np.zeros((n_in, h.shape[1])))
    if turn[1]:
        G.append(np.array([P[-1] - N[-1] * 0.0012 * min(i, 2) + (P[-6] - P[-1]) * 0.4 * max(i - 2, 0) for i in range(1, n_in + 1)]))
        I.append(np.repeat(inside[-1:], n_in, 0)); hh.append(np.zeros((n_in, h.shape[1])))
    G, I, hh = np.concatenate(G), np.concatenate(I), np.concatenate(hh)
    a0 = n_in if turn[0] else 0; a1 = a0 + len(P) - 1
    p = Patch(G, closed=closed, flip=flip, mat='cloth', tint='accent', w=scarf_w, res=res, col=srgb(BASE) * tone, rough=0.85)
    p.rows = [a0, a1]
    n1 = noise(G, 0.1, 3, seed); n2 = noise(G, 0.008, 2, seed + 1)
    p.col *= (1 + 0.035 * n1 + 0.025 * n2)[..., None]
    p.rough = 0.85 + 0.05 * n1
    cav = hh - blur(hh, 6, closed)
    p.ao = np.clip(1 + 45 * np.minimum(cav, 0), 0.62, 1)
    p.ao[:a0] = 0.85; p.ao[a1 + 1:] = 0.6
    p.bump = 0.00015 * n2 + 0.0004 * noise(G * [1, 2, 1], 0.03, 2, seed + 3)
    p.sway = 0.4 * ss(1.40, 1.25, G[..., 1])
    p.soft = 1.0
    return p, P, N


def tudung(b, seed=4, f=None):
    """Wrapped headscarf. The main sheet runs from the oval rim around the face over the head to the hem;
    a second layer crosses under the chin and falls over one side of the chest."""
    Y = lambda v: EY + v * HS
    skin = skull(f or face(fem=1.0, fat=0.3, jaw=1.08, width=1.04))
    head = union(skin)
    head.ell(tuple(to_game(np.array([0, 5.0, -100]))), (0.04, 0.04, 0.03), 0.04)   # bun under the cloth
    body = obstacle(b, False)
    hood = union(head)
    hood.loft([(1.36, 0, 0.012, 0.10, 0.085, 0.085, 2.0), (1.44, 0, 0.005, 0.06, 0.064, 0.062, 2.0), (1.50, 0, 0.0, 0.052, 0.07, 0.064, 2.0), (1.56, 0, 0.005, 0.05, 0.05, 0.066, 2.0)], 0.03)
    H, W = 160, 193
    ph = np.linspace(0, 2 * np.pi, W)            # 0 under the chin, pi at the forehead
    sx, cy = np.sin(ph), -np.cos(ph)
    rx = 0.052 * sx * (1 - 0.12 * np.maximum(-cy, 0) - 0.08 * np.maximum(cy, 0) ** 2)
    ry = Y(-16) + 0.073 * cy
    O = np.c_[rx * 0.3, Y(-20) + (ry - Y(-20)) * 0.3, np.full(W, 0.0)]
    Dr = norm(np.c_[rx, ry, np.full(W, -0.066)] - O)
    rim = O + Dr * (head.cast(O, Dr, 0.2) + 0.0015)[:, None]
    rim = blur(rim[None], (0, 2), True)[0]

    th = ph
    fr = np.cos(th)
    hem_y = 1.39 - 0.165 * np.maximum(fr, 0) ** 1.3 - 0.125 * np.maximum(-fr, 0) ** 1.3 + 0.02 * np.sin(th) * np.maximum(fr, 0)
    Ch = np.c_[np.zeros(W), hem_y, np.full(W, 0.012)]
    Dh = ring_dirs(th)
    rh = np.maximum.reduce([body.cast(Ch + [0, dy, 0], Dh, 0.4) for dy in (0, 0.03, 0.06)]) + 0.022
    rh = np.minimum(rh, 0.135 + 0.12 * np.abs(fr) ** 2)
    rh = blur(rh[None], (0, 6), True)[0]
    hem_p = Ch + Dh * rh[:, None]

    C0 = np.array([0, Y(2), 0.01])
    a = np.minimum(ph, 2 * np.pi - ph) / np.pi
    sg = np.where(ph < np.pi, 1.0, -1.0)
    az = np.pi * a ** 1.1
    el = mix(-0.9, 1.25, ss(0.0, 1.0, a))
    Dw = np.c_[sg * np.sin(az) * np.cos(el), np.sin(el), -np.cos(az) * np.cos(el)]
    wp = C0 + Dw * (hood.cast(C0 + 0 * Dw, Dw, 0.3) + 0.007)[:, None]
    el2 = mix(-1.0, 0.1, ss(0.2, 1.0, a))
    Dw2 = np.c_[sg * np.sin(az) * np.cos(el2), np.sin(el2), -np.cos(az) * np.cos(el2)]
    wp2 = C0 + Dw2 * (hood.cast(C0 + 0 * Dw2, Dw2, 0.3) + 0.009)[:, None]
    Cn = np.c_[np.zeros(W), np.full(W, 1.36), np.full(W, 0.012)]
    Dn = norm(Dh + [0, 0.9, 0])
    sh = Cn + Dn * (body.cast(Cn, Dn, 0.4) + 0.022)[:, None]
    sh = mix(sh, mix(wp2, hem_p, 0.6), ss(1.30, 1.37, hem_y)[:, None])
    K = np.stack([rim, wp, wp2, sh, hem_p])
    L = np.r_[np.zeros((1, W)), np.cumsum(np.linalg.norm(np.diff(K, axis=0), axis=2), 0)]
    s = np.linspace(0, 1, H)[:, None]
    P = np.empty((H, W, 3))
    for j in range(W):
        for k in range(3):
            P[:, j, k] = np.interp(s[:, 0] * L[-1, j], L[:, j], K[:, j, k])
    off = 0.0015 + 0.002 * ss(0.0, 0.08, s) + 0.001 * ss(0.08, 0.2, s) - 0.008 * g(a, 0, 0.15)[None] * ss(0.15, 0.0, s)
    boff = 0.022 + 0.012 * ss(0.2, 0.6, s) + 0 * ph
    for it in range(14):
        Q = blur(P, (6, 3), True)
        P = mix(P, Q, ss(0.0, 0.06, s)[..., None])
        P = push_out(hood, P, off, 2)
        P = push_out(body, P, boff, 2)
    for i in range(1, H):
        r0 = np.linalg.norm((P[i - 1] - [0, 0, 0.012])[:, [0, 2]], axis=1); r1 = np.linalg.norm((P[i] - [0, 0, 0.012])[:, [0, 2]], axis=1)
        k = np.where((P[i, :, 1] < 1.33) & (r1 < r0), r0 / np.maximum(r1, 1e-3), 1.0)
        P[i, :, 0] *= k; P[i, :, 2] = 0.012 + (P[i, :, 2] - 0.012) * k
    P = mix(P, blur(P, (3, 3), True), ss(0.0, 0.05, s)[..., None])
    P[:, -1] = P[:, 0]

    inside = np.where(P[..., 1:2] > 1.5, C0, np.stack([0 * P[..., 0], np.minimum(P[..., 1], 1.36), 0.012 + 0 * P[..., 0]], -1))
    flip = Patch(P, closed=True, inside=inside).flip
    rng = np.random.default_rng(seed)
    h = np.zeros((H, W))
    grow = ss(0.4, 1.0, s)
    for k in range(12):
        a0 = (k + rng.uniform(0.2, 0.8)) / 12 * 2 * np.pi
        da = np.angle(np.exp(1j * (ph[None] - a0 - 0.5 * (s - 0.5) * rng.choice([-1, 1]))))
        h += rng.uniform(0.006, 0.014) * grow * g(da, 0, rng.uniform(0.09, 0.16))
    low = g(np.minimum(ph, 2 * np.pi - ph), 0, 1.2)[None]
    side = np.sin(ph)[None]
    for s0, am in ((0.10, 0.006), (0.22, 0.008)):
        h += am * g(s - (s0 + 0.12 * side), 0, 0.06) * low
    h += 0.002 * g(s, 0.025, 0.02) * ss(0.3, 1.0, a)[None]
    h += 0.001 * noise(P, 0.08, 2, seed) * ss(0.05, 0.2, s)
    for k in range(8):
        a0 = rng.uniform(0, 2 * np.pi); s0 = rng.uniform(0.3, 0.8)
        da = np.angle(np.exp(1j * (ph[None] - a0 - 2.0 * (s - s0))))
        h += 0.003 * g(da, 0, 0.05) * g(s, s0, 0.12)
    h[:, -1] = h[:, 0]
    p, P1, N1 = scarf_sheet(P, inside, flip, h, (32, 48), seed)
    # inward-facing lining from inside the cheek back under the hood, so no gap shows through at an angle
    cen = np.c_[0 * rim[:, 0], rim[:, 1] * 0.6 + Y(-20) * 0.4, np.full(W, -0.01)]
    rows_l = [mix(rim, cen, 0.5), mix(rim, cen, 0.25), P1[1] - N1[1] * 0.0008]
    rows_l += [P1[i] - N1[i] * 0.003 for i in range(8, 64, 8)]
    lin = Patch(np.array(rows_l)[:, ::2], closed=True, flip=not flip, mat='cloth', tint='accent', w=scarf_w, res=(8, 48), col=srgb(BASE), rough=0.9)
    lin.N = norm(np.concatenate([np.repeat(N1[4:5], 3, 0), N1[8:64:8]])[:, ::2] + [0, 0.2, -0.6])
    lin.ao[:] = 0.85; lin.lod = (1, 0.6, 0.4)

    # second layer: an open band that crosses under the chin and hangs over the left of the chest
    cols = np.r_[np.arange(W - 50, W - 1), np.arange(0, 44)]
    u = np.linspace(-1, 1, len(cols))[None]
    H2 = 90
    t = np.linspace(0, 1, H2)[:, None]
    top = 0.14 + 0.08 * u + 0.22 * np.abs(u) ** 2
    bot = 0.62 + 0.36 * g(u, -0.25, 0.6) - 0.2 * np.abs(u) ** 3
    bot = np.maximum(bot, top + 0.12)
    rr = np.clip((top + (bot - top) * t) * (H - 1), 0, H - 1.001)
    i0 = rr.astype(int); w_ = (rr - i0)[..., None]; jj = np.broadcast_to(cols, rr.shape)
    Q = P1[i0, jj] * (1 - w_) + P1[i0 + 1, jj] * w_
    Nq = norm(N1[i0, jj])
    edge = ss(1.0, 0.6, np.abs(u))
    lift = -0.012 + 0.018 * edge * (0.85 + 0.15 * ss(0, 0.1, t))
    h2 = lift + 0 * t
    for t0, am in ((0.12, 0.005), (0.38, 0.007), (0.66, 0.006)):
        h2 = h2 + am * g(t - t0 - 0.08 * u, 0, 0.11) * edge
    h2 = h2 + 0.006 * np.sin(u * 9 + t * 2) * ss(0.5, 1, t) * edge
    Q = Q + Nq * h2[..., None]
    I2 = inside[i0, jj]
    # shadow on the sheet beneath the overlap
    sh_ = np.zeros((H, W))
    sh_[i0, jj] = 1
    sh_ = ndi.maximum_filter(sh_, 3)
    cov = blur(sh_, 5, True)
    p.ao[4:4 + H] *= 1 - 0.4 * np.clip(cov * 1.8, 0, 1)
    p2, _, _ = scarf_sheet(Q, I2, flip, np.zeros_like(h2), (16, 28), seed + 5, closed=False, tone=0.97)
    cav = h2 - blur(h2, 6)
    p2.ao[4:4 + H2] = np.clip(1 + 50 * np.minimum(cav, 0), 0.65, 1) * (0.9 + 0.1 * edge)
    p2.lod = (1, 0.5, 0.3); p2.maxlod = 1

    yy = np.linspace(1.56, 1.40, 24)[:, None]; aa = np.linspace(-np.pi, np.pi, 65)[None]
    Dc = ring_dirs(aa + 0 * yy); Cc = np.stack([0 * yy + 0 * aa, yy + 0 * aa, 0.005 + 0 * yy + 0 * aa], -1)
    Rc = blur(np.minimum(skull(face(fem=1.0)).cast(Cc, Dc, 0.2), 0.072) + 0.003, 1.5, True)
    neck = Patch(Cc + Dc * Rc[..., None], closed=True, inside=Cc, mat='cloth', tint='accent', w=scarf_w, res=(8, 20), col=srgb(BASE) * 0.85, rough=0.9)
    neck.ao[:] = 0.85
    return [p, p2, neck, lin]


def solid(P, C, col, mat='hard', tint='none', w=None, res=(6, 8), rough=0.5, closed=True, metal=0.0):
    p = Patch(P, closed, C, mat=mat, tint=tint, w=w or rigid('chest'), res=res, col=srgb(col), rough=rough)
    n = noise(P, 0.02, 2, 1)
    p.col *= (1 + 0.06 * n)[..., None]; p.rough = p.rough + 0.08 * n; p.metal[:] = metal
    p.lod = (1, 0.6, 0.4)
    return p


def on_body(F, pts, off=0.02, n=40):
    """Lay a path over the body surface."""
    S = spline(np.asarray(pts, float), n=n)
    for _ in range(12):
        d = F.dist(S) - off
        e = 0.003
        G = norm(np.stack([F.dist(S + o) - F.dist(S - o) for o in np.eye(3) * e], 1))
        S = S - G * d[:, None]
        S[1:-1] = (S[:-2] + 2 * S[1:-1] + S[2:]) / 4
    return S


def strap(path, width, col, tint='none', w=trunk_w, thick=0.002):
    P, C = sweep(path, width, thick, len(path), 8, ref=(0, 0.3, 1), cap=False, e=4)
    return solid(P, C, col, 'cloth', tint, w, (len(path) // 2, 4), 0.8)


def boxy(c, half, col, e=4, square=False, **kw):
    c = np.asarray(c, float); hx, hy, hz = half
    k = np.array([-1, -0.97, -0.85, 0, 0.85, 0.97, 1.0]); r = np.array([0.05, 0.8, 1, 1, 1, 0.8, 0.05])
    if square:
        r = np.array([0.9, 1, 1, 1, 1, 1, 0.9])
    P, C = sweep(c + np.c_[0 * k, k * hy, 0 * k], hx * r, hz * r, 24, 32, ref=(0, 0, 1), cap=False, e=e)
    return solid(P, C, col, res=(8, 12), **kw)


def front_z(F, x, y):
    o = np.array([[x, y, 0.0]]); return -F.cast(o, np.array([[0, 0, -1.0]]))[0]


def lanyard(b):
    F = b.torso_f
    zc = front_z(F, 0, 1.2) - 0.022
    parts = []
    for s in (-1, 1):
        path = on_body(F, [(0, 1.465, 0.07), (s * 0.06, 1.455, 0.02), (s * 0.058, 1.40, -0.07), (s * 0.03, 1.29, -0.13), (0, 1.215, zc)], 0.016, 24)
        path[-6:, 2] = np.minimum(path[-6:, 2], np.linspace(path[-6, 2], zc, 6))
        parts.append(strap(path, 0.007, '#34465e'))
    card = boxy((0, 1.17, zc - 0.006), (0.027, 0.042, 0.002), '#d8d6d0', e=8, rough=0.4, square=True)
    y = card.P[..., 1]; x = card.P[..., 0]
    card.paint(srgb('#4a6a8a'), ss(1.195, 1.198, y))
    card.paint(srgb('#8a8078'), ((np.abs(x) < 0.01) & (np.abs(y - 1.175) < 0.012)) * 1.0)
    card.paint(srgb('#777777'), ((np.abs(x) < 0.016) & (g(y, 1.15, 0.002) + g(y, 1.142, 0.002) > 0.5)) * 1.0)
    card.sway = 0.3 * ss(1.21, 1.13, y)
    return parts + [card]


def watch(b):
    th = np.linspace(0, 2 * np.pi, 32)
    y = np.array([0.885, 0.884, 0.866, 0.865])[:, None]
    r = np.array([0.0, 0.004, 0.004, 0.0])[:, None]
    k = 1 + 0.1 * b.fat
    P = np.stack([SX + (0.024 * k + r) * np.cos(th), y + 0 * th, SZ + (0.032 * k + r) * np.sin(th)], -1)
    band = solid(P, (SX, 0.875, SZ), '#2b2522', 'leather', w=arm_w, res=(3, 12))
    face_ = boxy((SX + 0.029 * k, 0.875, SZ), (0.005, 0.017, 0.017), '#9a9890', e=2.5, mat='metal', w=arm_w, rough=0.35, metal=0.8)
    m = band.mirrored(); f2 = face_.mirrored()
    for q in (m, f2):
        q.lod = (1, 0.6, 0.4)
    return [m, f2]


def glasses(b=None):
    parts = []
    G = lambda x, y, z: to_game(np.stack(np.broadcast_arrays(x, y, z), -1).astype(float))
    col = '#4a4440'
    for s in (-1, 1):
        a = np.linspace(0, 2 * np.pi, 33)
        cx, cy = np.cos(a), np.sin(a)
        cx = np.sign(cx) * np.abs(cx) ** 0.75; cy = np.sign(cy) * np.abs(cy) ** 0.75
        ring = G(s * (32 + 21 * cx), -2 + 13 * cy, 95 - 4 * cx)
        P, C = sweep(ring, 0.0010, 0.0010, 48, 6, ref=(0, 0, 1), cap=False)
        parts.append(solid(P, C, col, w=rigid('head'), res=(16, 3), rough=0.4))
        arm = G(s * np.array([53, 68, 75, 75.0]), np.array([5, 8, 12, 4.0]), np.array([91, 60, 0, -25.0]))
        P, C = sweep(arm, 0.0010, 0.0013, 16, 6, ref=(0, 1, 0), cap=False)
        parts.append(solid(P, C, col, w=rigid('head'), res=(5, 3), rough=0.4))
    P, C = sweep(G(np.array([-11.5, 0, 11.5]), np.array([2, 5, 2.0]), np.array([99, 100, 99.0])), 0.001, 0.001, 8, 6, ref=(0, 1, 0), cap=False)
    parts.append(solid(P, C, col, w=rigid('head'), res=(3, 3), rough=0.4))
    for p in parts:
        p.lod = (1, 0.6, 0.3)
    return parts


def backpack(b):
    F = b.torso_f
    zb = F.cast(np.array([[0, 1.2, 0.0]]), np.array([[0, 0, 1.0]]))[0] + 0.02
    k = np.array([1, 0.97, 0.85, 0.5, 0, -0.6, -0.92, -1.0]); r = np.array([0.05, 0.6, 0.85, 1, 1, 1, 0.95, 0.05])
    P, C = sweep(np.c_[0 * k, 1.17 + k * 0.2, zb + 0.07 + 0 * k], 0.14 * r, 0.075 * r, 60, 64, ref=(0, 0, 1), cap=False, e=3.2)
    bag = solid(P, C, BASE, 'cloth', 'bag', trunk_w, (12, 16), 0.85)
    bag.displace(0.004 * noise(P, 0.08, 2, 5))
    zipm = g(bag.P[..., 2], zb + 0.09, 0.003)
    bag.col *= (1 - 0.5 * zipm)[..., None]
    bag.ao = 0.6 + 0.4 * ss(zb, zb + 0.06, bag.P[..., 1] * 0 + bag.P[..., 2])
    pocket = boxy((0, 1.09, zb + 0.145), (0.1, 0.08, 0.025), BASE, e=3.5, mat='cloth', tint='bag', w=trunk_w, rough=0.85)
    pocket.col *= (1 - 0.5 * g(pocket.P[..., 1], 1.15, 0.003))[..., None]
    parts = [bag, pocket]
    for s in (-1, 1):
        path = on_body(F, [(s * 0.07, 1.36, zb), (s * 0.10, 1.45, 0.03), (s * 0.11, 1.38, -0.09), (s * 0.12, 1.25, -0.13), (s * 0.16, 1.12, -0.02), (s * 0.12, 1.02, zb)], 0.02, 40)
        path = push_out(F, path, 0.02)
        parts.append(ribbon(F, path, 0.011, '#8a8c90', thick=0.003))
    return parts


def ribbon(F, path, width, col, tint='none', w=joined_torso_w, thick=0.0018):
    """Flat strap lying against the body, its width running across the surface."""
    T = norm(np.gradient(path, axis=0))
    O = norm(blur(grad(F, path, 0.01)[:, None], (2, 0))[:, 0])
    S = norm(np.cross(T, O)); O = np.cross(S, T)
    a = np.linspace(0, 2 * np.pi, 13)[None]
    c, s_ = np.cos(a), np.sin(a)
    c = np.sign(c) * np.abs(c) ** 0.4
    P = path[:, None] + S[:, None] * (width * c)[..., None] + O[:, None] * (thick * s_)[..., None]
    return solid(P, path[:, None], col, 'leather', tint, w, (len(path) // 2, 4), 0.6)


def crossbody(b):
    """Soft crossbody bag with a flap, worn at the waist above the swing of the thigh and inside the hand."""
    F = obstacle(b, False)
    cx, cy, hx, hy, hz = -0.075, 1.04, 0.085, 0.064, 0.024
    zb = min(front_z(F, x, y) for x in (cx - 0.05, cx, cx + hx) for y in (cy - hy, cy, cy + hy)) - 0.024
    zc = zb - hz
    # body: rounded, slouching a little toward the bottom
    v = np.linspace(-1, 1, 64)[:, None]
    a = np.linspace(0, 2 * np.pi, 96)[None]
    prof = np.clip(1 - np.abs(v) ** 5, 0, 1) ** 0.4 * 0.97 + 0.03
    ca, sa = np.cos(a), np.sin(a)
    ca = np.sign(ca) * np.abs(ca) ** 0.45; sa = np.sign(sa) * np.abs(sa) ** 0.6
    wide = 1 + 0.06 * v
    X = cx + hx * prof * ca * wide
    Z = zc + hz * prof * sa * (1 + 0.15 * v)
    Y = cy - hy * v - 0.006 * (1 - np.abs(ca)) * ss(0.2, -1, v) + 0 * ca
    P = np.stack([X, Y, Z], -1)
    C = np.stack([cx + 0 * v, cy - hy * v, zc + 0 * v], -1)
    bag = solid(P, C, BASE, 'leather', 'bag', trunk_w, (10, 16), 0.6)
    bag.displace(0.0025 * noise(P, 0.05, 2, 5))
    bag.bump = 0.0002 * noise(P, 0.005, 2, 6)
    bag.ao = (0.65 + 0.35 * ss(0.6, -0.4, sa)) * np.ones_like(v) * (1 - 0.3 * g(v, 0.35, 0.15) * (sa < 0))
    # flap over the front
    t = np.linspace(0, 1, 40)[:, None]; u = np.linspace(-1, 1, 48)[None]
    vv = mix(-0.9, 0.25 - 0.15 * np.abs(u) ** 4, t)
    pr = np.clip(1 - np.abs(vv) ** 5, 0, 1) ** 0.4 * 0.97 + 0.03
    fx = u * 0.93
    ang = -np.arccos(np.clip(np.sign(fx) * np.abs(fx) ** (1 / 0.45), -1, 1))
    fz = -np.abs(np.sin(ang)) ** 0.6
    Q = np.stack([cx + hx * pr * fx * (1 + 0.06 * vv), cy - hy * vv + 0 * u, zc + hz * pr * fz * (1 + 0.15 * vv) - 0.005 - 0.002 * t], -1)
    Q[-1, :, 2] += 0.006
    flap = solid(Q, (cx, cy, zc + 0.05), BASE, 'leather', 'bag', trunk_w, (6, 10), 0.55, closed=False)
    flap.col *= 0.92
    flap.col *= (1 + 0.3 * g(t, 0.9, 0.02) - 0.3 * g(np.abs(u), 0.97, 0.03))[..., None]
    flap.bump = 0.0002 * noise(Q, 0.005, 2, 7)
    clasp = boxy((cx, cy - hy * 0.22, zc - hz - 0.009), (0.009, 0.012, 0.003), '#a08a60', e=3, mat='metal', w=trunk_w, rough=0.4, metal=0.8)
    clasp.maxlod = 1
    # strap from one corner of the bag over the far shoulder and round the back
    top = cy + hy * 0.85
    path = on_body(F, [(cx + 0.06, top, zc), (0.03, 1.2, -0.14), (0.08, 1.33, -0.12), (0.10, 1.43, 0.02), (0.06, 1.33, 0.13), (-0.06, 1.17, 0.13), (-0.15, 1.08, 0.0), (cx - hx, top - 0.01, zc)], 0.024, 56)
    for sl, end in ((slice(0, 6), np.array([cx + 0.065, top, zc])), (slice(55, 49, -1), np.array([cx - hx + 0.01, top, zc]))):
        path[sl] = mix(end, path[sl], np.linspace(0, 1, 6)[:, None])
    q_ = path[6:-6]
    q_ = q_ - grad(F, q_) * (np.maximum(F.dist(q_) - 0.016, 0) * ss(1.36, 1.41, q_[:, 1]))[:, None]
    path[6:-6] = push_out(F, q_, 0.016 + 0.01 * ss(1.38, 1.3, q_[:, 1]))
    st = ribbon(F, path, 0.011, BASE, 'bag')
    st.col *= 0.8
    return [st, bag, flap, clasp]


def sling(b, clear=0.03, F=None):
    """Small crossbody bag worn low on the left hip, turned toward the side."""
    F = F or obstacle(b, False)
    ang = -1.05                                   # around the hip from the front
    out = np.array([np.sin(ang), 0, -np.cos(ang)]); tan = np.array([np.cos(ang), 0, np.sin(ang)])
    cy, hx, hy, hz = 0.97, 0.07, 0.055, 0.022
    o = np.array([[0, cy, 0.01]])
    c = o[0] + out * (F.cast(o, out[None])[0] + clear + hz * 0.8)
    v = np.linspace(-1, 1, 48)[:, None]; a = np.linspace(0, 2 * np.pi, 64)[None]
    prof = np.clip(1 - np.abs(v) ** 4, 0, 1) ** 0.4 * 0.97 + 0.03
    ca, sa = np.cos(a), np.sin(a)
    ca = np.sign(ca) * np.abs(ca) ** 0.5; sa = np.sign(sa) * np.abs(sa) ** 0.7
    P = c + tan * (hx * prof * ca)[..., None] + out * (hz * prof * sa)[..., None] - np.array([0, 1, 0]) * (hy * v)[..., None]
    bag = solid(P, c, BASE, 'leather', 'bag', trunk_w, (10, 16), 0.6)
    bag.displace(0.002 * noise(P, 0.05, 2, 5))
    fl = (v < 0.2 - 0.2 * np.abs(ca) ** 3) & (sa > 0)
    bag.col *= np.where(fl, 0.85, 1.0)[..., None]
    bag.bump = 0.002 * fl + 0.0002 * noise(P, 0.005, 2, 6)
    bag.ao = (0.7 + 0.3 * ss(-0.6, 0.4, sa)) * (1 - 0.3 * g(v, 0.22, 0.08) * (sa > 0))
    e1, e2 = c + tan * hx * 0.9 + [0, hy * 0.7, 0], c - tan * hx * 0.9 + [0, hy * 0.7, 0]
    path = on_body(F, [e1, (0.0, 1.15, -0.14), (0.07, 1.32, -0.12), (0.10, 1.43, 0.02), (0.05, 1.32, 0.13), (-0.08, 1.15, 0.13), e2], clear, 56)
    for sl, end in ((slice(0, 6), e1), (slice(55, 49, -1), e2)):
        path[sl] = mix(end, path[sl], np.linspace(0, 1, 6)[:, None])
    st = ribbon(F, path, 0.01, BASE, 'bag')
    st.col *= 0.8
    return [st, bag]


def rucksack(b, clear=0.03, F=None):
    """Small canvas daypack."""
    F = F or obstacle(b, False)
    zb = 0.01 + max(F.cast(np.array([[0, y, 0.01]]), np.array([[0, 0, 1.0]]))[0] for y in (1.12, 1.2, 1.3)) - 0.005
    k = np.array([1, 0.95, 0.8, 0.5, 0, -0.6, -0.92, -1.0]); r = np.array([0.05, 0.55, 0.85, 1, 1, 1, 0.95, 0.05])
    P, C = sweep(np.c_[0 * k, 1.2 + k * 0.15, zb + 0.05 + 0 * k], 0.115 * r, 0.055 * r, 48, 48, ref=(0, 0, 1), cap=False, e=3.0)
    bag = solid(P, C, BASE, 'cloth', 'bag', trunk_w, (10, 14), 0.88)
    bag.displace(0.004 * noise(P, 0.07, 2, 5))
    bag.col *= (1 - 0.45 * g(bag.P[..., 2], zb + 0.06, 0.003))[..., None]
    bag.ao = 0.65 + 0.35 * ss(zb, zb + 0.05, bag.P[..., 2])
    pocket = boxy((0, 1.14, zb + 0.105), (0.075, 0.055, 0.018), BASE, e=3.5, mat='cloth', tint='bag', w=trunk_w, rough=0.88)
    pocket.col *= (0.93 - 0.4 * g(pocket.P[..., 1], 1.18, 0.003))[..., None]
    parts = [bag, pocket]
    for s in (-1, 1):
        path = on_body(F, [(s * 0.06, 1.33, zb), (s * 0.10, 1.43, 0.03), (s * 0.105, 1.38, -0.09), (s * 0.11, 1.25, -0.13), (s * 0.14, 1.14, 0.0), (s * 0.1, 1.10, zb)], clear, 40)
        parts.append(ribbon(F, push_out(F, path, clear), 0.011, BASE, 'bag', thick=0.0025))
    return parts
