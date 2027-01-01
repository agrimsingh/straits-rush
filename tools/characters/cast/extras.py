"""Headscarf and small belongings."""
import numpy as np
from lib import *
from body import *
from head import to_game, to_local, EX, EY, EF
from bake import Surf, upsample
import look, parts, cloth, groom

TAU = 2 * np.pi


def scarf_w(p):
    k = sm(1.43, 1.52, p[:, 1])[:, None]
    q = np.c_[p[:, 0], np.minimum(p[:, 1], 1.40), p[:, 2]]
    return rigid(p, 4) * k + w_torso(q) * (1 - k)


def scarf_over(P, sh):
    """Scarf weights that copy the garment underneath near the shoulders."""
    p = P.reshape(-1, 3); W = scarf_w(p)
    m = np.nonzero((p[:, 1] < 1.47))[0]
    U = sh.pos[::3]; UW = sh.W[::3]
    for i in range(0, len(m), 300):
        ids = m[i:i + 300]
        d = ((p[ids, None] - U[None]) ** 2).sum(-1)
        nn = np.argpartition(d, 6, 1)[:, :6]
        w = 1 / (np.take_along_axis(d, nn, 1) + 4e-4)
        Wn = (UW[nn] * w[..., None]).sum(1) / w.sum(1, keepdims=True)
        W[ids] = mix(W[ids], Wn, (sm(1.47, 1.42, p[ids, 1]) * sm(0.06, 0.13, np.abs(p[ids, 0])))[:, None])
    return W.reshape(P.shape[:2] + (19,))


def grid_w(P, fn=scarf_w):
    return fn(P.reshape(-1, 3)).reshape(P.shape[:2] + (19,))


def tudung(col, drop=1.18):
    """A wrapped bawal: a thin shell over the head with a clean oval opening, a rounded hem, and a second layer
    that crosses under the chin and falls in folds over the chest."""
    def make(S, body, H, sh, tr, pose):
        rng = np.random.default_rng(S['seed']); ph = rng.uniform(0, 6, 4)

        def env(q):
            d = H.base(q)
            d = smin(d, ell(q, (0, 140, -80), (38, 40, 26)), 25)
            d = smin(d, ell(q, (0, 100, -8), (77, 48, 44)), 18)
            # cloth falls almost straight from the sides of the head
            d = smin(d, cap(q * np.array([1, 1, 0.95], np.float32), (0, 110, -8), (0, -40, 0), 74, 80), 30)
            return d - 5
        C = 64
        th = np.linspace(-np.pi, np.pi, C + 1)
        rows = []
        for y in np.linspace(-12, 224, 40):
            el = np.radians(max(0, (y - 150)) * 1.21)
            d = np.stack([np.sin(th) * np.cos(el), np.full_like(th, np.sin(el)), np.cos(th) * np.cos(el)], -1)
            rows.append(to_game(march(env, np.array([0, min(y, 150), -5.0]), d, 0, 200, 50)))
        top = rows[0]
        cs = np.cos(th)
        # rounded bawal hem: longer over chest and back, a little off centre
        lobe = (0.5 + 0.5 * np.cos(2 * (th - 0.12))) ** 2.0
        hem = drop + 0.25 * (1 - lobe) + 0.04 * sm(0, -1, cs) + 0.01 * np.sin(th)
        rad = lambda A: np.hypot(A[..., 0], A[..., 2] - 0.01)
        E = groom.Envelope(sh.pos[sh.arm < 0.8])
        E.E = np.maximum.reduce([np.roll(E.E, k, 1) for k in (-2, -1, 0, 1, 2)])
        E.E = np.maximum.reduce([E.E, np.r_[E.E[2:], E.E[-2:]]])
        for _ in range(6): E.E = (E.E * 2 + np.roll(E.E, 1, 1) + np.roll(E.E, -1, 1)) / 4
        tr_ = rad(top)
        low = []
        for t in np.linspace(0, 1, 26, endpoint=False):
            y = mix(hem, top[:, 1], t)
            e_ = np.minimum(E.r(y, th), 0.2) + 0.026 + 0.008 * (1 - np.abs(cs))
            dz = top[:, 1] - y
            slope = tr_ + 0.3 * (1 - np.exp(-dz / 0.06))
            r = np.maximum(tr_, np.minimum(e_, slope))
            low.append(np.stack([r * np.sin(th), y, 0.01 - r * cs], -1))
        P = smooth_grid(np.array(low + rows), 10, closed=True)
        P[:, -1] = P[:, 0]
        P = upsample(P, 2)
        R_, C_ = P.shape[:2]
        L = to_local(P).astype(float)
        cy, ry, rx = 86.0, 74.0, 57.0
        jc = C
        coly = L[:, jc, 1]
        i0 = int(np.argmin(np.abs(coly - (cy - ry)))); i1 = int(np.argmin(np.abs(coly - (cy + ry))))
        mid = L[(i0 + i1) // 2, jc:]
        hw = int(np.argmin(np.abs(mid[:, 0] - rx) + (mid[:, 2] < 0) * 1e3))
        j0, j1 = jc - hw, jc + hw
        I, J = np.meshgrid(np.arange(R_), np.arange(C_), indexing='ij')
        bi = np.clip(I, i0, i1); bj = np.clip(J, j0, j1)
        a = np.arctan2((bi - (i0 + i1) / 2) / ((i1 - i0) / 2), (bj - jc) / hw)
        sa, ca = np.sin(a), np.cos(a)
        ox = rx * ca * (1 - 0.14 * np.maximum(-sa, 0)); oy = cy + ry * sa
        dist = np.hypot(I - bi, J - bj)
        rim = dist == 0
        # depth of the opening: the face surface, smoothed so the rim has no kinks
        ring = [(i0, j) for j in range(j0, j1)] + [(i, j1) for i in range(i0, i1)] + [(i1, j) for j in range(j1, j0, -1)] + [(i, j0) for i in range(i1, i0 - 1, -1)]
        ri, rj = np.array(ring).T
        tgt = np.stack([ox, oy, np.zeros_like(ox)], -1)
        rz = H.front(ox[ri, rj], np.maximum(oy[ri, rj], 24), H.base)[:, 2]
        rz = np.maximum(rz[:-1], 30)
        for _ in range(12):
            rz = (np.roll(rz, 1) + 2 * rz + np.roll(rz, -1)) / 4
        tgt[ri[:-1], rj[:-1], 2] = rz + 2.0
        tgt[ri[-1], rj[-1], 2] = rz[0] + 2.0
        tgt[..., 2] = tgt[bi, bj, 2]
        tgt[i0 + 1:i1, j0 + 1:j1, 2] = 90
        # spread the move smoothly over the surrounding cloth
        D = np.where(rim[..., None], tgt - L, 0.0)
        free = ((dist > 0) & (dist < 22))[..., None]
        for _ in range(120):
            D = np.where(free, smooth_grid(D, 1, closed=True, w=1.0), D)
        L = L + D
        hd = L[..., 1] > -5
        for it in range(8):
            q = L[hd].astype(np.float32)
            need = 1.5 + 4.5 * sm(0, 8, dist[hd])
            for _ in range(3):
                gap = np.maximum(need - H.base(q), 0)
                q = (q + sdf_normal(H.base, q, 1.0) * gap[:, None]).astype(np.float32)
            L[hd] = q
            if it < 7:
                L = np.where(free, smooth_grid(L, 3, closed=True), L)
        L[:, -1] = L[:, 0]
        P = to_game(L)

        def det(c, o):
            parts.stitch(o, c.v * c.size[1] - 0.008, dark=0.1)
        s = Surf('scarf', P, scarf_over(P, sh), look.fabric(col, 'cotton', 0.88, 8, det, 0.7), 1, True, 1.2, skip=[i0, i1, j0, j1], rims=(0,), prio=0.4)
        v, uu = s.uvgrid()
        ang = uu * TAU
        y = P[..., 1]
        warp = fbm(P * 8, 2) - 0.5
        a0 = (uu - 0.5) * TAU
        h = 0.005 * np.sin(ang * 8 + warp * 3 + ph[1]) * sm(1.42, 1.28, y)
        # U-shaped folds hanging under the chin
        uf = (y - 0.035 * a0 ** 2 - 0.01 * a0) * 150
        h += 0.007 * (0.5 + 0.5 * np.sin(uf)) * g(y, 1.44, 0.05) * sm(2.2, 0.8, np.abs(a0)) * sm(4, 16, dist)
        h += 0.0025 * np.sin(y * 150 + warp * 3) * g(y, 1.47, 0.03) * sm(1.5, 2.5, np.abs(a0))
        s.displace(np.maximum(h + 0.004 * sm(1.46, 1.4, y), 0))
        s.lining = (0.3, 0)
        s.sway = sm(1.38, 1.2, y) * 0.25
        Ed = s.P[ri, rj].copy()
        for _ in range(4):
            Ed[:-1] = (np.roll(Ed[:-1], 1, 0) + 2 * Ed[:-1] + np.roll(Ed[:-1], -1, 0)) / 4
        Ed[-1] = Ed[0]
        cen = Ed.mean(0); inw = norm(cen - Ed); nrm = norm(Ed - cen - [0, 0, 0.06])
        Q = np.stack([Ed - nrm * 0.001 - inw * 0.006, Ed + nrm * 0.001 - inw * 0.001, Ed + inw * 0.0015 - nrm * 0.0005, Ed + inw * 0.001 - nrm * 0.006])
        edge = Surf('scarfedge', Q, np.repeat(s.W[ri, rj][None], 4, 0), look.fabric(col, 'cotton', 0.88, 9, None, 0.5), 1, True, 0.8,
                    inside=cen + [0, 0, 0.08], prio=1.0)

        # overlapping wrap: tucked in at one side of the jaw, crossing under the chin, falling over the chest
        R2, C2 = 30, 60
        v2, u2 = np.meshgrid(np.linspace(0, 1, R2), np.linspace(0, 1, C2), indexing='ij')
        a2 = mix(-1.15, 1.3, u2)
        jj = np.clip(((a2 + np.pi) / TAU * (C_ - 1)).round().astype(int), 0, C_ - 1)
        Yc = s.P[:, :, 1]

        def rowf(yy):
            # fractional row where each column reaches height yy
            cnt = (Yc[:, jj] < yy[None]).sum(0)
            return np.clip(cnt, 2, R_ - 1) / (R_ - 1)
        chin_y = to_game([0, cy - ry, 0])[1]
        top_y = chin_y - 0.016 + 0.012 * sm(0.2, 1.0, -a2) - 0.035 * sm(0.2, 1.3, a2)
        bot_y = drop + 0.04 + 0.16 * np.abs(a2 - 0.25) ** 1.5
        ra, rb = rowf(top_y), rowf(bot_y)
        ra = np.minimum(ra, (i0 - 1) / (R_ - 1) + 0.2 * sm(hw, hw + 16, np.abs(jj - jc)))
        rf = mix(ra, rb, v2); cf = (a2 + np.pi) / TAU
        Ps = smooth_grid(s.P, 10, closed=True)
        Q2 = sample(Ps, rf, cf); N2 = norm(sample(s.N, rf, cf))
        sag = v2 + 0.12 * (a2 - 0.2) ** 2 - 0.1 * a2
        f2 = 0.006 * (0.5 + 0.5 * np.sin(sag * 12 + ph[2])) * sm(0.0, 0.25, v2)
        ef = sm(0.0, 0.25, np.minimum(u2, 1 - u2)) * sm(0.0, 0.1, v2)
        Q2 = Q2 + N2 * ((0.011 + f2) * ef - 0.006 * (1 - ef))[..., None]

        def det2(c, o):
            parts.stitch(o, (1 - c.v) * c.size[1] - 0.008, dark=0.12)
        o2 = Surf('scarfwrap', Q2, sample(s.W, rf, cf), look.fabric(col, 'cotton', 0.88, 11, det2, 0.7), 1, False, 1.0, inside=np.array([0, 1.4, 0.05]), rims=(1,), prio=0.8)
        o2.sway = sm(1.38, 1.2, Q2[..., 1]) * 0.25
        o2.lining = 0.4
        return [s, edge, o2]
    return make


def tube(path, r, n=6):
    path = np.asarray(path, float)
    T = norm(np.gradient(path, axis=0))
    ref = np.where(np.abs(T[:, 1:2]) < 0.9, [[0, 1.0, 0]], [[1.0, 0, 0]])
    A = norm(np.cross(T, ref)); Bq = np.cross(T, A)
    a = np.linspace(0, TAU, n + 1)
    return path[:, None] + r * (np.cos(a)[None, :, None] * A[:, None] + np.sin(a)[None, :, None] * Bq[:, None])


def watch(col='#2a2a2c', side=-1):
    def make(S, body, H, sh, tr, pose):
        v, u = np.meshgrid(np.linspace(0, 1, 7), np.linspace(0, 1, 25), indexing='ij')
        th = (u - 0.5) * TAU + np.pi / 2
        face = g((u - 0.5), 0, 0.09)
        t = 0.955 + (v - 0.5) * (0.035 + 0.03 * face)
        P = body.arm(side, t, th, 0.003 + 0.006 * face * np.sin(np.pi * v) ** 0.5)
        W = w_arm(P.reshape(-1, 3), side).reshape(P.shape[:2] + (19,))

        def f(c):
            o = look.plain(col, 0.5)(c)
            d = np.hypot((c.u - 0.5) * 1.6, (c.v - 0.5) * 0.6)
            m = sm(0.16, 0.14, d)
            o['col'] = look.over(o['col'], look.over(np.ones(d.shape + (3,)) * 0.6, [0.08, 0.09, 0.1], sm(0.13, 0.12, d)), m)
            o['rough'] = mix(o['rough'], 0.25, m); o['metal'] = m * 0.5
            return o
        return [Surf('watch', P, W, f, 5, True, 1.5, prio=1.5)]
    return make


def on_top(sh, q, lift=0.006, back=None):
    """Nearest points on the draped torso panel, lifted outward. Returns points and weights."""
    p = sh.panels[0]; F = sh.grid(p).reshape(-1, 3); FW = sh.W[p['G']].reshape(-1, 19)
    q = np.asarray(q, float).reshape(-1, 3)
    d = ((q[:, None] - F[None]) ** 2).sum(-1)
    i = np.argsort(d, 1)[:, :6]
    w = 1 / (np.take_along_axis(d, i, 1) + 2e-5); w /= w.sum(1, keepdims=True)
    P = (F[i] * w[..., None]).sum(1); W = (FW[i] * w[..., None]).sum(1)
    out = norm((P - [0, 1.25, 0.01]) * [1, 0.6, 1])
    return P + out * lift, W, out


def ribbon(name, c, out, width, W, shade, closed=False, **kw):
    c = c.copy()
    for _ in range(4):
        c[1:-1] = (c[:-2] + 2 * c[1:-1] + c[2:]) / 4
    T = norm(np.gradient(c, axis=0)); Sd = norm(np.cross(T, out))
    for i in range(1, len(Sd)):
        if Sd[i] @ Sd[i - 1] < 0: Sd[i] = -Sd[i]
    P = np.stack([c - Sd * width / 2, c - Sd * width / 6, c + Sd * width / 6, c + Sd * width / 2], 1)
    s = Surf(name, P, np.repeat(W[:, None], 4, 1), shade, 1, False, 1.0, inside=np.repeat(c - out * 0.1, 4, 0).reshape(P.shape), prio=1.5, **kw)
    return s


def lanyard(col='#2f4f7a'):
    def make(S, body, H, sh, tr, pose):
        t = np.linspace(-1, 1, 41)
        x = 0.064 * np.sign(t) * np.abs(t) ** 0.7
        y = 1.13 + 0.32 * np.abs(t) ** 1.1
        c = parts.on_front(sh, x, y, 0.012)
        c[:, 2] = np.convolve(np.pad(c[:, 2], 3, mode='edge'), np.ones(7) / 7, 'valid')
        # carry on around the back of the neck, tucked under the collar
        a_ = np.linspace(1.3, TAU - 1.3, 17)
        ring = np.stack([0.066 * np.sin(a_), 1.462 + 0.012 * (1 - np.cos(a_)) / 2, 0.014 - 0.07 * np.cos(a_)], -1)
        if c[-1, 0] < 0: ring = ring[::-1]
        path = np.concatenate([c, ring, c[:1]])
        out = norm((path - [0, 1.3, 0.014]) * [1, 0.3, 1]); out[:41] = [0, 0.1, -1]; out[-1] = out[0]
        a = ribbon('lanyard', path, out, 0.014, w_torso(path), look.fabric(col, 'knit', 0.7, 3)); a.two = True
        v, u = np.meshgrid(np.linspace(0, 1, 9), np.linspace(0, 1, 7), indexing='ij')
        bx = (u - 0.5) * 0.055; by = 1.125 - v * 0.085
        # hangs plumb from the clip, clear of the shirt
        z0 = min(c[20, 2], parts.on_front(sh, bx, by, 0.0)[..., 2].min()) - 0.012
        Q = np.stack([bx, by, z0 - 0.006 * v], -1)

        def f(cc):
            o = np.ones(cc.u.shape + (3,)) * 0.85
            o = look.over(o, hexc(col), sm(0.2, 0.18, cc.v))
            o = look.over(o, [0.55, 0.5, 0.47], ((np.abs(cc.u - 0.5) < 0.2) & (np.abs(cc.v - 0.45) < 0.16)) * 1.0)
            o = look.over(o, [0.3, 0.3, 0.3], ((np.abs(cc.u - 0.5) < 0.3) & (np.abs(cc.v - 0.75) < 0.03)) * 1.0)
            return dict(col=o, rough=0.4, h=0 * cc.u)
        b = Surf('badge', Q, np.broadcast_to(rigid(Q[:1, 0], 1), Q.shape[:2] + (19,)).copy(), f, 5, False, 2.0, inside=np.array([0, 1.15, 0.1]))
        b.W = np.broadcast_to(w_torso(c[20:21]), Q.shape[:2] + (19,)).copy()
        b.two = True; b.sway = 0.15 + 0.2 * v
        return [a, b]
    return make


def boxy(c, half, R=14, C=24, e=0.35, sag=0.0):
    """Rounded box as a closed grid; half extents (x, y, z)."""
    v, u = np.meshgrid(np.linspace(0, 1, R), np.linspace(0, 1, C + 1), indexing='ij')
    el = (v - 0.5) * np.pi * 0.999; az = u * TAU
    k = sq(np.cos(el), e)
    P = np.stack([k * sq(np.cos(az), e), sq(np.sin(el), e), k * sq(np.sin(az), e)], -1) * half
    P[..., 1] -= sag * (1 - np.abs(P[..., 0] / half[0]) ** 2) * sm(0, 1, v)
    return P + c


def bag_shade(col, kind='canvas'):
    base = hexc(col)

    def det(c, o):
        parts.stitch(o, c.v * c.size[1] - c.size[1] * 0.8, dark=0.25)
        parts.stitch(o, c.v * c.size[1] - c.size[1] * 0.2, dark=0.2)
        wear = sm(0.3, 0.0, c.v) * fbm(c.P * 30, 2)
        o['col'] = o['col'] * (1 - 0.25 * wear)[..., None]
    if kind == 'leather':
        def f(c):
            o = look.plain(base, 0.5, var=0.08)(c); det(c, o); return o
        return f
    return look.fabric(base, 'twill', 0.85, 21, det, 1.5)


def _bag(s):
    s.tint = 7; return s


def backpack(col='#3c3f44', size=1.0):
    def make(S, body, H, sh, tr, pose):
        T = sh.grid(sh.panels[0]).reshape(-1, 3)
        zb = T[(np.abs(T[:, 1] - 1.22) < 0.1) & (np.abs(T[:, 0]) < 0.1), 2].max()
        half = np.array([0.14, 0.2, 0.065]) * size
        c = np.array([0, 1.2, zb + half[2] - 0.005])
        P = boxy(c, half, e=0.45)
        P[..., 0] *= 1 - 0.15 * sm(c[1], c[1] + half[1], P[..., 1])
        W = np.broadcast_to(w_torso(np.array([[0, 1.25, 0.1]])), P.shape[:2] + (19,)).copy()
        out = [_bag(Surf('bag', P, W, bag_shade(col), 1, True, 1.0))]
        Q = boxy(c + [0, -0.08 * size, half[2]], np.array([0.1, 0.08, 0.025]) * size, 8, 16, 0.45)
        out.append(_bag(Surf('bagpocket', Q, np.broadcast_to(W[0, 0], Q.shape[:2] + (19,)).copy(), None, 1, True, chart='bag', share=True)))
        for sd in (-1, 1):
            t = np.linspace(0, 1, 30)
            # over the shoulder and down to the underarm
            an = mix(0.2, np.pi + 0.9, t)
            q = np.stack([sd * (0.1 + 0.07 * sm(0.7, 1, t)), 1.25 + 0.19 * np.sin(an), 0.01 + 0.13 * np.cos(an)], -1)
            p, w, o = on_top(sh, q, 0.01)
            p = np.concatenate([[c + [sd * 0.07, half[1] * 0.8, -half[2] * 0.6]], p, [c + [sd * 0.12, -half[1] * 0.8, -half[2] * 0.6]]])
            w = np.concatenate([W[:1, 0], w_torso(q), W[:1, 0]]); o = np.concatenate([[[0, 0.3, 1]], o, [[sd, 0, 0.5]]])
            r = ribbon(f'strap{sd}', p, o, 0.045, w, None, chart='bag', share=True); r.two = True
            out.append(_bag(r))
        return out
    return make


def crossbody(col='#7a6248', side=1):
    """Strap from one shoulder to a small bag on the opposite hip."""
    def make(S, body, H, sh, tr, pose):
        T = sh.grid(sh.panels[0]).reshape(-1, 3)
        bx, by = side * 0.13, 0.98
        zf = T[(np.abs(T[:, 1] - by) < 0.06) & (np.abs(T[:, 0] - bx) < 0.06), 2].min()
        c = np.array([bx, by, zf - 0.02])
        P = boxy(c, np.array([0.1, 0.075, 0.03]), 10, 20, 0.4)
        Wb = w_torso(np.array([[0, 1.0, 0]]))
        out = [_bag(Surf('bag', P, np.broadcast_to(Wb, P.shape[:2] + (19,)).copy(), bag_shade(col, 'leather'), 4, True, 1.2))]
        t = np.linspace(0, 1, 40)
        an = t * np.pi
        x = mix(bx, -side * 0.11, np.sin(an) ** 0.8); y = mix(by + 0.06, 1.45, np.sin(an))
        z = 0.01 - 0.14 * np.cos(an)
        p, w, o = on_top(sh, np.stack([x, y, z], -1), 0.01)
        p = np.concatenate([[c + [0, 0.07, 0]], p, [c + [side * 0.09, 0.05, 0.01]]])
        w = np.concatenate([Wb, w_torso(p[1:-1]), Wb]); o = np.concatenate([[[0, 0, -1]], o, [[side, 0, -0.5]]])
        r = ribbon('strap', p, o, 0.025, w, None, chart='bag', share=True); r.mat = 4; r.two = True
        out.append(_bag(r))
        return out
    return make


def tote(col='#b8ad98', side=-1):
    """Canvas tote hanging from the shoulder, in front of the arm."""
    def make(S, body, H, sh, tr, pose):
        T = sh.grid(sh.panels[0]).reshape(-1, 3)
        bx, by = side * 0.17, 0.98
        zf = T[(np.abs(T[:, 1] - by) < 0.1) & (np.abs(T[:, 0] - side * 0.12) < 0.05), 2].min()
        c = np.array([bx, by, zf - 0.01])
        rotm = rot(Y, -side * 0.7)
        P = boxy(np.zeros(3), np.array([0.14, 0.16, 0.03]), 12, 24, 0.3, sag=0.02)
        P[..., 2] *= (1.3 - 0.8 * sm(-0.15, 0.16, P[..., 1]))
        P = P @ rotm.T + c
        Wb = w_torso(np.array([[0, 1.15, 0]]))
        out = [_bag(Surf('bag', P, np.broadcast_to(Wb, P.shape[:2] + (19,)).copy(), bag_shade(col), 1, True, 1.0))]
        out[0].sway = sm(by + 0.15, by - 0.17, P[..., 1]) * 0.3
        top, _, _ = on_top(sh, [[side * 0.13, 1.45, 0.0]], 0.012)
        for k, dx in enumerate((-0.07, 0.07)):
            t = np.linspace(0, 1, 14)[:, None]
            p = mix(c + rotm @ [dx, 0.14, 0], top[0] + [dx * 0.15, 0, 0], t)
            p[:, 2] -= 0.05 * np.sin(np.pi * t[:, 0])
            o = np.tile([0, 0.2, -1.0], (14, 1))
            r = ribbon(f'strap{k}', p, o, 0.025, w_torso(p), None, chart='bag', share=True); r.two = True
            out.append(_bag(r))
        return out
    return make


def glasses(col='#3a2c24'):
    def make(S, body, H, sh, tr, pose):
        paths = []
        zf = EF + 24
        for s in (-1, 1):
            a = np.linspace(0, TAU, 33)
            x = s * (EX + 2) + 24 * sq(np.cos(a), 0.6); y = EY - 1 + 16 * sq(np.sin(a), 0.6)
            paths.append(np.stack([x, y, zf - 0.004 * (np.abs(x) - 10) ** 2], -1))
            t = np.linspace(0, 1, 12)
            paths.append(np.stack([s * mix(EX + 26, 76, sm(0, 0.5, t)), EY + 6 - 8 * sm(0.8, 1, t), mix(zf - 9, -15, t)], -1))
        t = np.linspace(-1, 1, 33)
        paths.append(np.stack([t * 10, EY + 5 + 3 * (1 - t * t), zf + 0 * t], -1))
        out = []
        for i, p in enumerate(paths):
            P = to_game(tube(p, 1.0, 5))
            s_ = Surf(f'gl{i}', P, np.broadcast_to(np.eye(19)[4], P.shape[:2] + (19,)).copy(), look.plain(col, 0.35), 5, True, 0.3,
                      chart='glasses', share=i > 0, prio=2.0)
            s_.skip_lods = ('mid',)
            out.append(s_)
        return out
    return make


def ballcap(col='#3c4658'):
    """Baseball cap with a curved peak."""
    def make(S, body, H, sh, tr, pose):
        v, u = np.meshgrid(np.linspace(0, 1, 14), np.linspace(0, 1, 41), indexing='ij')
        th = (u - 0.5) * TAU
        el = mix(np.radians(2 + 12 * np.cos(th)), np.radians(88), v)
        d = np.stack([np.sin(th) * np.cos(el), np.sin(el), np.cos(th) * np.cos(el)], -1)
        C0 = np.array([0, 130, -6.0])
        L = march(H.base, C0, d, 0, 160, 50, 10).astype(float) + d * (9 + 5 * np.sin(np.pi * v))[..., None]
        P = to_game(L)
        W = lambda A: np.broadcast_to(np.eye(19)[4], A.shape[:2] + (19,)).copy()

        def det(c, o):
            parts.stitch(o, ((c.u * 6 + 0.5) % 1 - 0.5) * c.size[0] / 6, dark=0.2)
        a = Surf('cap', P, W(P), look.fabric(col, 'twill', 0.85, 4, det), 1, True, 1.2, inside=to_game(C0), prio=1.5)
        v2, u2 = np.meshgrid(np.linspace(0, 1, 6), np.linspace(0, 1, 17), indexing='ij')
        t2 = (u2 - 0.5) * 2.0
        base = sample(L, np.full_like(u2, 0.05), t2 / TAU + 0.5)
        Q = base + np.stack([0 * u2, -8 * v2 - 4 * (t2 ** 2) * v2, 65 * v2 * np.cos(t2 * 1.2)], -1)
        Q = to_game(Q)
        b = Surf('peak', Q, W(Q), None, 1, False, inside=np.array([0, 1.4, -0.1]), chart='cap', share=True, prio=1.5)
        b.two = True; a.tint = b.tint = 5
        return [a, b]
    return make


def apron(col='#6e5a4a'):
    """Bib apron over the front of the top."""
    def make(S, body, H, sh, tr, pose):
        v, u = np.meshgrid(np.linspace(0, 1, 30), np.linspace(0, 1, 21), indexing='ij')
        y = mix(1.34, 0.62, v)
        hw = mix(0.09, 0.17, sm(1.22, 1.12, y))
        x = (u - 0.5) * 2 * hw
        P = parts.on_front(sh, x, np.maximum(y, 0.9), 0.014)
        P[..., 1] = y
        for _ in range(3): P[1:-1, :, 2] = (P[:-2, :, 2] + 2 * P[1:-1, :, 2] + P[2:, :, 2]) / 4
        P[..., 2] = np.minimum.accumulate(P[..., 2], 0) - 0.004 * np.sin(u * 14) * v
        W = w_skirt(P.reshape(-1, 3), 0.98, 0.9).reshape(P.shape[:2] + (19,))

        def det(c, o):
            parts.stitch(o, parts.rect_d(c.u * c.size[0], c.v * c.size[1], c.size[0] / 2, c.size[1] * 0.55, 0.08, 0.06), dark=0.25)
            o['col'] = o['col'] * (1 - 0.06 * sm(0.55, 0.75, fbm(c.P * 12, 3)))[..., None]
        s = Surf('apron', P, W, look.fabric(col, 'twill', 0.9, 5, det, 1.4), 1, False, 1.0, inside=np.array([0, 1.0, 0.2]))
        s.two = True; s.tint = 5
        t = np.linspace(0, 1, 24)
        out = [s]
        for k, sd in enumerate((-1, 1)):
            an = mix(0.5, 2.6, t)
            q = np.stack([sd * 0.085 + 0 * t, 1.3 + 0.16 * np.sin(an), 0.01 - 0.13 * np.cos(an)], -1)
            p, w, o = on_top(sh, q, 0.008)
            p = np.concatenate([[P[1, 1 if sd < 0 else -2]], p]); o = np.concatenate([[[0, 0, -1.0]], o])
            r = ribbon(f'apronstrap{k}', p, o, 0.025, w_torso(p), None, chart='apron', share=True); r.two = True; r.tint = 5
            out.append(r)
        return out
    return make
