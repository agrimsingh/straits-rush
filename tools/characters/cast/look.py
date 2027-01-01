"""Surface shading evaluated per texel: skin, eyes, fabric, hair."""
import numpy as np
from lib import *
from head import EX, EY, EF, ER, MY

TAU = 2 * np.pi


def tint(c, k):
    return c * np.asarray(k, np.float32)


def over(c, col, a):
    return c + (np.asarray(col, np.float32) - c) * np.clip(a, 0, 1)[..., None]


def strokes(x, y, ang, freq, seed=0.0):
    """Fine strand noise: streaks running along angle `ang`."""
    ca, sa = np.cos(ang), np.sin(ang)
    a = x * ca + y * sa; b = -x * sa + y * ca
    p = np.stack([a * freq * 0.12, b * freq, np.full_like(a, seed)], -1)
    return noise3(p)


def skin_base(P, base, seed=0):
    """P in metres."""
    q = P + seed * 1.7
    lo = fbm(q * 18, 3) - 0.5; mid = fbm(q * 90, 3) - 0.5; hi = noise3(q * 900) - 0.5
    c = base * (1 + 0.07 * lo[..., None] + 0.05 * mid[..., None] + 0.03 * hi[..., None])
    red = fbm(q * 45 + 9, 2) - 0.5
    c = c * (1 + red[..., None] * np.array([0.05, -0.08, -0.07]))
    return c, hi * 0.00002 + mid * 0.00002


def limb_skin(base, seed=0):
    def f(c):
        col, h = skin_base(c.P, base, seed)
        return dict(col=col, rough=0.6 + 0.02 * (fbm(c.P * 30, 2) - 0.5), h=h)
    return f


def hand_skin(base, seed=0):
    def f(c):
        col, h = skin_base(c.P, base, seed)
        u, v = c.u, c.v
        fing = v > 0.5
        fu = (u * 5) % 1; fv = (v - 0.5) * 2
        back = g(np.where(fing, fu, u), 0.5, 0.25)
        palm = 1 - back
        col = over(col, base * [1.08, 1.0, 0.98] + 0.04, palm * 0.5)
        col = col * (1 - 0.12 * (g(fv, 0.5, 0.04) + g(fv, 0.77, 0.03))[..., None] * fing[..., None])
        nail = fing * sm(0.8, 0.83, fv) * sm(0.97, 0.95, fv) * sm(0.13, 0.1, np.abs(fu - 0.5))
        col = over(col, base * [1.05, 0.92, 0.95] + 0.08, nail * 0.7)
        h = h + fing * 0.0003 * np.sin(fv * 300) * (g(fv, 0.5, 0.03) + g(fv, 0.77, 0.025)) * back
        return dict(col=col, rough=mix(0.6, 0.45, nail), h=h, mask=1 - 0.5 * nail)
    return f


def face_skin(H, S):
    """S: character spec."""
    base = hexc(S['skin']); hairc = hexc(S['hair'])
    browc = hexc(S.get('browc', S['hair']))
    seed = S.get('seed', 0)

    def f(c):
        L = c.loc; x, y, z = L[..., 0], L[..., 1], L[..., 2]
        ax = np.abs(x); fr = sm(20, 50, z)
        col, h = skin_base(c.P, base, seed)
        mask = np.ones(x.shape)
        rough = 0.62 + 0.025 * (fbm(c.P * 60, 2) - 0.5)
        age = H.age
        # regional colour
        blush = (g(ax, 40, 16) * g(y, 84, 14) + 0.8 * g(ax, 0, 12) * g(y, 80, 10) + 0.4 * g(ax, 0, 18) * g(y, 14, 10)) * fr
        col = col * (1 + blush[..., None] * np.array([0.02, -0.06, -0.05]) * S.get('blush', 1.0))
        col = col * (1 + (g(y, 150, 20) * fr)[..., None] * np.array([0.02, 0.02, -0.02]))
        rough = rough - 0.07 * (g(ax, 0, 14) * g(y, 100, 40) + g(y, 150, 15) * g(ax, 0, 30)) * fr
        # eye surround
        ex, ey = ax - EX, y - EY
        er = np.hypot(ex / 1.3, ey)
        col = col * (1 - (0.05 + 0.05 * age) * (g(er, 11, 6) * fr)[..., None] * np.array([0.8, 1.1, 1.0]))
        col = col * (1 - 0.05 * (g(ex, -2, 12) * g(ey, -11, 4) * fr)[..., None])
        # lips
        line, hu, hl = H.lip_edges(x)
        dy = y - line; t = ax / H.mouthw
        hh = np.where(dy > 0, hu, hl)
        lip = sm(1.8, -1.6, np.abs(dy) - hh) * sm(1.03, 0.95, t) * fr
        lipc = hexc(S['lipc']) if 'lipc' in S else base * np.array([0.88, 0.70, 0.70])
        lv = strokes(x, y, np.pi / 2, 1.6, 3) - 0.5
        col = over(col, lipc * (1 + 0.12 * lv[..., None]) * np.where(dy > 0, 0.9, 1.0)[..., None], lip * S.get('lipa', 0.6))
        rough = mix(rough, 0.48, lip)
        mask = mask * (1 - 0.4 * lip)
        h = h + lip * lv * 0.00012
        col = col * (1 - 0.3 * (g(dy, 0, 0.9) * sm(1.03, 0.6, t) * fr)[..., None])
        # nostrils
        tip = 93 + 20 * H.nose
        nos = g(ax, 6.8 * H.nosew, 3.0) * g(y, 67, 1.8) * g(z, tip - 15, 5)
        col = col * (1 - 0.3 * nos[..., None])
        # stubble
        st = S.get('stubble', 0)
        if st > 0:
            edge = 56 - 10 * g(ax, 38, 14) + 45 * sm(50, 70, ax)
            zone = sm(edge + 12, edge - 10, y) * sm(-40, -15, y) * sm(-10, 15, z) * (1 - lip)
            zone = zone * sm(70, 62, y - 100 * sm(20, 40, ax))
            dots = noise3(L * 2.2)
            col = over(col, base * np.array([0.6, 0.62, 0.68]), zone * st * (0.5 + 0.5 * dots))
        # lash line and lid
        fe = c.feat[..., 0]
        a = np.arctan2(ey, ex)
        cc = np.clip(ex / H.eyew, -1, 1)
        _, yu = H.eye_edge(np.arccos(cc)); _, yl = H.eye_edge(-np.arccos(cc))
        outside = np.maximum(np.abs(ex) - H.eyew, 0)
        du_, dl_ = np.hypot(outside, np.maximum(ey - yu, 0)), np.hypot(outside, np.maximum(yl - ey, 0))
        near = (fe > 0) * fr
        lash = S.get('lash', 1.0)
        isup = ey > (yu + yl) / 2
        lu = sm(1.1 * lash + 0.5, 0.1, du_) * isup * near * sm(-H.eyew - 1, -H.eyew + 4, ex)
        lo_ = sm(1.2, 0.0, dl_) * ~isup * near
        col = col * (1 - 0.12 * (sm(6, 0.5, du_) * isup * near)[..., None] * np.array([0.8, 1.1, 1.1]))
        # shade under the brow
        col = col * (1 - 0.10 * (g(ex, -4, 18) * g(ey, 10, 6) * fr)[..., None] * np.array([0.9, 1.1, 1.1]))
        col = over(col, np.array([0.08, 0.06, 0.05]), lu * 0.9 + lo_ * 0.25)
        mask = mask * (1 - np.clip(lu, 0, 1))
        col = col * (1 - 0.10 * (g(du_, 4.2, 1.0) * isup * near * min(H.crease, 1.2) * sm(16, 10, np.abs(ex)))[..., None])
        # brows
        bw = S.get('broww', 1.0); by0 = S.get('browy', 17.5)
        bt = (ax - 11) / 44
        arch = by0 + 3.5 * np.sin(np.clip(bt, 0, 1) * 2.6) - 3 * sm(0.6, 1.05, bt)
        thick = (4.6 - 2.8 * np.clip(bt, 0, 1)) * bw
        bd = (ey - arch) / thick
        shape = sm(1.3, 0.4, np.abs(bd)) * sm(-0.08, 0.15, bt) * sm(1.08, 0.85, bt) * fr
        ang = mix(1.3, 0.25, sm(0, 0.35, bt)) - 0.5 * sm(0.6, 1, bt)
        s1 = strokes(ax, y, 1.1, 1.5, 1); s2 = strokes(ax, y, 0.3, 1.5, 2); s3 = strokes(ax, y, -0.25, 1.5, 4)
        st_ = mix(mix(s1, s2, sm(0.1, 0.3, bt)), s3, sm(0.55, 0.75, bt))
        ba = shape * np.clip(0.65 + 0.6 * (st_ - 0.45), 0, 1) * S.get('browa', 0.8)
        col = over(col, browc, ba); mask = mask * (1 - ba)
        h = h + shape * st_ * 0.0003
        # age lines and spots
        if age > 0.05:
            wob = (fbm(L * 0.08, 2) - 0.5) * 8
            fl = g(((y + wob - 140) % 9) - 4.5, 0, 0.7) * sm(138, 145, y) * sm(172, 162, y) * sm(45, 25, ax) * fr
            fl = fl * sm(0.35, 0.6, fbm(L * 0.1 + 3, 2))
            crow = g(np.sin(a * 14), 1, 0.25) * g(ex, 22, 6) * g(ey, -1, 7) * fr
            under = g(ey, -12 - 0.02 * ex ** 2 * -1, 0.8) * g(ex, 0, 10) * fr
            nl_t = np.clip((78 - y) / 32, 0, 1.2); nlx = 20 + 12 * nl_t
            nl = g(ax, nlx + 2, 2.6) * sm(80, 72, y) * sm(44, 58, y) * fr
            bag = g(ey, -19 + 0.03 * (ex - 4) ** 2, 1.6) * g(ex, 0, 11) * fr
            mar = g(ax, H.mouthw + 2 + 0.2 * (MY - y), 1.8) * sm(MY, MY - 6, y) * sm(MY - 30, MY - 14, y) * fr
            neckl = (g(y + wob - 0.006 * ax ** 2, -14, 1.3) + g(y + wob - 0.008 * ax ** 2, -27, 1.3)) * sm(0, 20, z) * sm(45, 25, ax)
            wr = (fl * 0.8 + crow * 0.6 + under * 0.6 + bag * 0.8 + nl * 1.0 + mar * 0.7 + neckl * 0.4) * age
            h = h - wr * 0.0006
            col = col * (1 - 0.16 * wr[..., None])
            # a few irregular age spots, mostly on the cheeks and temples
            zone = sm(0.5, 0.68, fbm(L * 0.04 + seed, 2)) * (g(y, 95, 30) + 0.5 * g(y, 150, 15)) * fr
            sp = 0.45 * sm(0.8, 0.9, noise3(L * 0.22 + 7) + 0.1 * (noise3(L * 0.9) - 0.5)) * zone * age
            col = col * (1 - sp[..., None] * np.array([0.1, 0.16, 0.2]))
        # pores
        po = (noise3(L * 1.6) - 0.5) * fr
        h = h + po * 0.00007; col = col * (1 + 0.05 * po)[..., None]
        # scalp under hair
        if 'hairline' in S:
            th = np.arctan2(x, z + 5)
            hl_ = S['hairline'](np.abs(th))
            fine = noise3(L * np.array([3.0, 0.7, 3.0])) - 0.5
            fade = S.get('fade', 0.0) * sm(0.7, 1.3, np.abs(th))
            soft = S.get('soft', 16)
            sc = sm(-soft - 8 * fade, 12 + 40 * fade, y - hl_ + (fbm(L * 0.08, 2) - 0.5) * 8 + fine * 10)
            sc = np.clip(sc * (0.8 + 0.5 * fine), 0, 1) * S.get('scalp', 0.9)
            col = over(col, hairc * 0.9 + base * 0.1, sc); mask = mask * (1 - 0.7 * sc)
            rough = mix(rough, 0.6, sc)
        return dict(col=col, rough=rough, h=h, mask=mask)
    return f


def ear_skin(base, seed=0):
    def f(c):
        col, h = skin_base(c.P, base, seed)
        col = col * np.array([1.0, 0.9, 0.88])
        cav = sm(0.68, 0.85, c.v) * 0.35 + g(c.v, 0.5, 0.05) * 0.15
        return dict(col=col * (1 - cav[..., None]), rough=0.55, h=h)
    return f


def eye_tex(iris):
    def f(c):
        x, y = (c.u - 0.5) * 2, (c.v - 0.5) * 2
        r = np.hypot(x, y) * 1.92; a = np.arctan2(y, x)
        ir = 0.53
        scl = np.ones(x.shape + (3,)) * np.array([0.60, 0.56, 0.53])
        scl = over(scl, [0.62, 0.42, 0.39], sm(0.6, 1.1, r) * 0.7)
        fib = noise3(np.stack([np.cos(a) * 9, np.sin(a) * 9, r * 6], -1))
        ic = iris * (0.6 + 0.9 * fib[..., None]) * (1 + 0.4 * g(r, 0.26, 0.06))[..., None]
        ic = ic * (1 - 0.6 * sm(0.42, 0.53, r))[..., None]
        ic = over(ic, [0.02, 0.02, 0.02], sm(0.19, 0.16, r))
        col = over(scl, ic, sm(ir + 0.03, ir - 0.03, r))
        # shadow cast by the upper lid
        col = col * (1 - 0.45 * sm(0.05, -0.16, y))[..., None] * (1 - 0.3 * sm(0.55, 1.1, r))[..., None] * (1 - 0.15 * sm(0.12, 0.22, y))[..., None]
        return dict(col=col, rough=0.12, h=0 * r, ao=0.55 + 0.45 * sm(-0.16, 0.05, y))
    return f


# ---------- fabric
def weave(c, kind, scale=1.0):
    X, Y = c.u * c.size[0], c.v * c.size[1]
    px = c.size[0] / c.u.shape[1]
    per = max(0.0015 * scale, px * 3)
    if kind == 'denim':
        w = np.sin((X + Y) / per * TAU)
    elif kind == 'knit':
        w = np.sin(X / per * TAU) * 0.7 + 0.3 * np.sin(Y / per * TAU)
    else:
        w = np.sin(X / per * TAU) * np.sin(Y / per * TAU)
    return w, X, Y


def seam(d, w=0.0015):
    return g(d, 0, w)


def fabric(base, kind='cotton', rough=0.85, seed=0, detail=None, amt=1.0):
    base = hexc(base) if isinstance(base, str) else base

    def f(c):
        w, X, Y = weave(c, kind)
        q = np.stack([X, Y, np.full_like(X, seed * 1.3)], -1)
        lo = fbm(q * 6, 3) - 0.5; mid = fbm(q * 40, 3) - 0.5; fine = noise3(q * 500) - 0.5
        var = 0.05 * lo + 0.04 * mid + 0.04 * fine + 0.02 * w
        h = w * 0.0001 + fine * 0.00008 + mid * 0.00015
        # soft creasing
        cr = fbm(q * np.array([14, 22, 1]) + 4, 3)
        cr = 1 - np.abs(cr - 0.5) * 6
        cr = np.clip(cr, 0, 1) * sm(0.4, 0.6, fbm(q * 5 + 11, 2))
        h = h + cr * 0.0005 * amt
        col = base * (1 + var * amt)[..., None]
        r = rough + 0.08 * mid
        if kind == 'denim':
            slub = noise3(q * np.array([300, 12, 1])) - 0.5
            col = col * (1 + 0.16 * slub + 0.08 * w)[..., None]
            h = h + slub * 0.0002
        out = dict(col=col, rough=r, h=h, X=X, Y=Y)
        if detail:
            detail(c, out)
        return out
    return f


def plain(base, rough=0.5, metal=0.0, var=0.05):
    base = hexc(base) if isinstance(base, str) else base

    def f(c):
        n = fbm(c.P * 80, 3) - 0.5
        return dict(col=base * (1 + var * 2 * n)[..., None], rough=rough + 0.1 * n, h=n * 0.0002, metal=metal)
    return f


def hair_card(base, W, H, seed=0, long=False):
    """Four strand clumps side by side, running down v. Returns RGBA. Strands are fine, taper to nothing and end at varied lengths."""
    rng = np.random.default_rng(seed + 100)
    acc = np.zeros((H, W), np.float32); lum = np.ones((H, W), np.float32)
    yy = (np.arange(H) + 0.5) / H
    cw = W / 4
    px = max(cw / 256, 0.5)
    for k, dens in enumerate((1.0, 0.7, 0.45, 0.25) if long else (0.8, 0.5, 0.28, 0.14)):
        x0 = k * cw
        n = int((520 if not long else 420) * dens * max(0.6, min(1, px * 1.3)))
        clumps = rng.uniform(0.2, 0.8, 5 if long else 7)
        clen = rng.uniform(0.78, 1.0, len(clumps))
        cph = rng.uniform(0, 6, len(clumps))
        for _ in range(n):
            ci = rng.integers(len(clumps))
            cx = np.clip(rng.normal(0.5, 0.17 if k else 0.2), 0.06, 0.94)
            ln = np.clip(clen[ci] * rng.uniform(0.6, 1.05) - (0.15 if long else 0.3) * rng.random() ** 1.5 - 0.5 * abs(cx - 0.5), 0.3, 0.995)
            st = rng.random() ** 1.5 * (0.03 if long else 0.3)
            rows = np.nonzero((yy > st) & (yy < ln))[0]
            t = (yy[rows] - st) / (ln - st)
            pull = rng.uniform(0.1, 0.4) if long else rng.uniform(0.2, 0.5)
            wav = (0.012 if long else 0.02) * np.sin(yy[rows] * 5 + cph[ci]) + rng.uniform(0, 0.012) * np.sin(yy[rows] * rng.uniform(6, 14) + rng.uniform(0, 6))
            xs = x0 + np.clip(cx + (clumps[ci] - cx) * pull * t ** 1.3 + wav * t, 0.02, 0.98) * cw
            wd = rng.uniform(0.6, 1.1) * max(px, 0.8) * (1.2 if k == 0 else 0.9)
            taper = np.clip((1 - t) / 0.45, 0, 1) ** 0.8 * np.clip(t / (0.06 if long else 0.2), 0.15, 1)
            b = rng.uniform(0.75, 1.25)
            r = wd * taper
            for o in range(-2, 4):
                xi = np.floor(xs).astype(int) + o
                cov = np.clip(r + 0.5 - np.abs(xi + 0.5 - xs), 0, 1) * np.minimum(1, r * 1.6)
                xi = np.clip(xi, int(x0) + 1, int(x0 + cw) - 2)
                upd = cov > acc[rows, xi]
                lum[rows[upd], xi[upd]] = b
                acc[rows, xi] = 1 - (1 - acc[rows, xi]) * (1 - cov)
    shade = (0.8 + 0.2 * sm(0, 0.4, yy))[:, None]
    col = base * (lum * shade)[..., None]
    return np.concatenate([col, acc[..., None]], -1)


def hair_base(base, seed=0):
    def f(c):
        X, Y = c.u * c.size[0], c.v * c.size[1]
        q = np.stack([X * 900, Y * 40, np.full_like(X, seed)], -1)
        s = noise3(q) * 0.6 + noise3(q * [0.2, 0.5, 1]) * 0.4
        return dict(col=base * (0.72 + 0.35 * s)[..., None], rough=0.8, h=s * 0.0002)
    return f
