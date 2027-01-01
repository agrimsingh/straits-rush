"""Hair: layered alpha cards grown along a flow over a shared scalp, all using one strand atlas."""
import numpy as np
from PIL import ImageDraw, ImageFilter
from core import *
from head import to_game, to_loc, hairline_y, face, fitted_skull, HS

HBASE = '#6e625a'   # mid brown-grey so both darker and greyer tints stay in range
HC = np.array([0, 10.0, -12.0])   # scalp centre, head mm


def hair_atlas(S=1024):
    """Eight vertical strips: 0 opaque underlayer, 1-3 dense, 4-5 medium, 6-7 wispy."""
    rng = np.random.default_rng(7)
    A = Atlas(S)
    k = 2
    base = srgb(HBASE)
    col = Image.new('L', (S * k, S * k), 0); alp = Image.new('L', (S * k, S * k), 0)
    dc, da = ImageDraw.Draw(col), ImageDraw.Draw(alp)
    sw = S * k // 8
    counts = [600, 420, 360, 300, 220, 170, 60, 30]
    for i, n in enumerate(counts):
        x0 = i * sw
        if i == 0:
            da.rectangle([x0, 0, x0 + sw, S * k], fill=255); dc.rectangle([x0, 0, x0 + sw, S * k], fill=125)
        clumps = rng.uniform(0.2, 0.8, 7)
        clen = rng.uniform(0.75, 1.0, 7)
        for _ in range(n):
            ci = rng.integers(7); c = clumps[ci]
            xs = np.clip(c + rng.normal(0, 0.09 if i < 6 else 0.2), 0.04, 0.96) if i else rng.uniform(0, 1)
            L = min(1.0, clen[ci] * rng.uniform(0.8, 1.05)) if i else 1.0
            st = rng.uniform(0, 0.12) if i else 0
            t = np.linspace(st, L, 32)
            ph, fr, am = rng.uniform(0, 6), rng.uniform(2, 6), rng.uniform(0.004, 0.02 if i < 6 else 0.06)
            xx = xs + (c - xs) * 0.45 * t * (i > 0) + am * np.sin(t * fr + ph) * t
            pts = list(zip(x0 + np.clip(xx, 0.02, 0.98) * sw, t * S * k))
            v = int(np.clip(rng.normal(150 + 18 * (ci % 3 - 1) + (0, -22, 0, 18, -10, 20, 10, 25)[i], 22), 95, 220))
            wdt = int(rng.integers(2, 4)) if i < 6 else 2
            dc.line(pts, fill=v, width=wdt); da.line(pts, fill=255, width=wdt)
    col = np.asarray(col.resize((S, S), Image.LANCZOS), float) / 255
    alp = np.asarray(alp.resize((S, S), Image.LANCZOS), float) / 255
    val = np.where(alp > 0.05, col / np.maximum(alp, 0.05), 0.58)
    val = np.where(np.arange(S)[None] < S // 8, col, val)
    val = np.clip(val, 0.3, 1.0)
    t = np.linspace(0, 1, S)[:, None]
    shade = 0.85 + 0.2 * ss(0, 0.5, t) + 0.1 * ss(0.6, 1, t)
    shade = np.where(np.arange(S)[None] < S // 8, 0.8, shade)
    A.alb = np.concatenate([base * (val / 0.6 * shade)[..., None], np.clip(alp * 1.4, 0, 1)[..., None]], -1)
    h = ndi.gaussian_filter(val, 1.0)
    gy, gx = np.gradient(h)
    A.nrm = norm(np.stack([-gx * 0.8, gy * 0.8, np.ones_like(h)], -1))
    A.orm = np.stack([np.clip(0.78 + 0.22 * ss(0, 0.6, t) + 0 * h, 0, 1), 0.62 + 0.15 * (h - 0.5), 0 * h, 1 + 0 * h], -1)
    return A


class Scalp:
    def __init__(self):
        self.F = fitted_skull(face(width=1.02))

    def surf(self, D, off=0.0):
        D = norm(D)
        r = self.F.cast(to_game(HC + 0 * D), D * [1, 1, -1], 0.2) / HS
        return HC + D * (r + off)[..., None]


def sph(th, el):
    return np.stack([np.sin(th) * np.cos(el), np.sin(el) + 0 * th, np.cos(th) * np.cos(el)], -1)


class Cards:
    def __init__(self):
        self.items = []

    def add(self, path, width, strip, out, segs=None, across=1, w=None, sway=0.0, twist=0.0, round_=0.15):
        """path (n,3) head mm; out (n,3) outward hint."""
        P = np.asarray(path, float)
        T = norm(np.gradient(P, axis=0))
        O = norm(np.broadcast_to(out, P.shape))
        S = norm(np.cross(T, O))
        if twist:
            S = norm(S + O * twist)
        n = len(P)
        t = np.linspace(0, 1, n)
        wd = np.broadcast_to(width, (n,)) if np.ndim(width) else width * (0.7 + 0.3 * np.sin(np.pi * np.minimum(t * 1.5, 1) * 0.5 + 0.0)) * (1 - 0.5 * t ** 2)
        a = np.linspace(-1, 1, across + 1)
        G = P[:, None] + S[:, None] * (wd[:, None] * a)[..., None] - O[:, None] * (0.25 * wd[:, None] * a ** 2)[..., None] * (across > 1)
        N = norm(O[:, None] + round_ * S[:, None] * a[None, :, None])
        self.items.append((G, N, strip, w, sway * t if np.isscalar(sway) else sway))

    def mesh(self, lod=0, wfun=None):
        ms = []
        keep = (1, 5, 20)[lod]
        for i, (G, N, strip, w, sw) in enumerate(self.items):
            if strip and i % keep:
                continue
            n, m, _ = G.shape
            if lod and n > 3:
                sel = np.unique(np.linspace(0, n - 1, max(3, n // (lod + 1) + 1)).round().astype(int))
                G, N, sw = G[sel], N[sel], sw[sel]
            if lod == 2 and m > 2 and strip:
                G, N = G[:, [0, -1]], N[:, [0, -1]]
            if lod and strip:
                c = G.mean(1, keepdims=True); G = c + (G - c) * (1 + 0.7 * lod)
            n, m, _ = G.shape
            u = (strip + 0.03 + 0.94 * np.linspace(0, 1, m)) / 8
            if not strip:
                u = (0.05 + 0.9 * np.abs(((np.linspace(0, 6, m)) % 2) - 1)) / 8
            U, V = np.meshgrid(u, np.linspace(0.01, 0.99, n))
            ii, jj = np.meshgrid(np.arange(n - 1), np.arange(m - 1), indexing='ij')
            a = (ii * m + jj).ravel()
            F = np.concatenate([np.stack([a, a + m, a + 1], 1), np.stack([a + 1, a + m, a + m + 1], 1)])
            Pg = to_game(G.reshape(-1, 3)); Ng = N.reshape(-1, 3) * [1, 1, -1]
            fn = np.cross(Pg[F[:, 1]] - Pg[F[:, 0]], Pg[F[:, 2]] - Pg[F[:, 0]])
            if (fn * Ng[F[:, 0]]).sum() < 0:
                F = F[:, ::-1]
            J, W = top4((w or wfun or rigid('head'))(Pg))
            k = len(Pg)
            ms.append(Mesh(Pg, Ng, np.stack([U, V], -1).reshape(-1, 2), F, J, W, np.full(k, MAT['hair']), np.full(k, TINT['hair']), np.repeat(sw, m)))
        return merge(ms)


def line_el(f, th):
    return np.arctan2(hairline_y(f, th) - HC[1], 85)


def cap(sc, cards, f, off=2.0):
    th = np.linspace(-np.pi, np.pi, 33)
    e0 = line_el(f, th) + 0.2
    t = np.linspace(0, 1, 10)[:, None]
    el = mix(1.55, e0[None], t)
    D = sph(th[None] + 0 * t, el)
    G = sc.surf(D, off * (1 - 2.0 * t ** 4))
    cards.items.append((G, D, 0, None, np.zeros(len(G))))


def grow(sc, th0, el0, flow, length, n, lift, stop=None):
    """Walk over the scalp, ending where stop(th, el) turns true. flow(th, el) -> (dth, del)."""
    th, el = th0, el0
    m = 16
    step = length / (m - 1) / 90
    path = [(th, el)]
    for i in range(m - 1):
        a, b = flow(th, el)
        l = np.hypot(a, b) + 1e-9
        th += a / l * step / max(np.cos(el), 0.3); el += b / l * step
        if stop is not None and stop(th, el):
            break
        path.append((th, el))
    if len(path) < 5:
        return None, None
    path = np.array(path); q = np.linspace(0, len(path) - 1, n); r = np.arange(len(path))
    D = sph(np.interp(q, r, path[:, 0]), np.interp(q, r, path[:, 1]))
    t = np.linspace(0, 1, n)
    return sc.surf(D, lift(t) * (0.5 + 0.5 * len(path) / m)), D


def short(sc, style='crop', seed=1, rec=0.0):
    rng = np.random.default_rng(seed)
    f = face(hairline=rec)
    C = Cards(); cap(sc, C, f)
    vol = dict(crop=11, part=17, shag=18, thin=8, perm=20)[style]

    def flow(th, el):
        x = np.sin(th) * np.cos(el)
        fr = np.cos(th)
        if style in ('part', 'thin'):
            # part on the figure's left; most hair sweeps across and slightly back
            side = 1 if x > -0.4 else -1
            if el > 0.5 and fr > -0.4:
                return (side * 1.0, -0.4 if fr > 0 else -0.6)
            return (side * 0.2 - 0.3 * np.sign(th), -1.0)
        if style == 'shag' and el > 0.5 and fr > 0:
            return (0.6, -0.7)
        return (0.25 * np.sin(th * 2 + 1), -1.0)

    N = dict(crop=1100, part=1100, shag=1100, thin=1000, perm=1100)[style]
    for i in range(N):
        layer = i / N
        th = rng.uniform(-np.pi, np.pi)
        e0 = float(line_el(f, np.array(th)))
        el = np.arcsin(rng.uniform(np.sin(e0 + 0.12), 1.0))
        el = min(el, 1.52)
        topness = float(ss(0.35, 1.0, el))
        L = (28 + 50 * topness) * (1.25 if style in ('part', 'shag') else 1) * rng.uniform(0.75, 1.25)
        h = vol * (0.28 + 0.72 * topness) * (0.3 + 0.7 * layer) * rng.uniform(0.9, 1.08)
        jit = rng.normal(0, 0.15) + 0.35 * np.sin(th * 5 + el * 7)
        if style == 'perm':
            # short soft perm, full all round
            L = rng.uniform(35, 55); h = vol * (0.6 + 0.4 * topness) * (0.3 + 0.7 * layer); jit = rng.normal(0, 0.6)
        drop = (0.10 if style == 'shag' else 0.07) * topness * rng.uniform(0, 1.4) + rng.uniform(-0.02, 0.05)
        stop = lambda a, b: b < float(line_el(f, np.array(np.angle(np.exp(1j * a))))) - drop
        P, D = grow(sc, th, el, lambda a, b: (flow(a, b)[0] + jit, flow(a, b)[1]), L, 5,
                    lambda t: 0.8 + h * np.sin(np.pi * (0.08 + 0.84 * t)) ** 0.8, stop)
        if P is None:
            continue
        strip = int(rng.integers(1, 4) if layer < 0.4 else rng.integers(3, 6) if layer < 0.85 else rng.integers(6, 8))
        if topness < 0.6 and rng.random() < 0.5:
            strip = max(strip, 4)
        if style == 'perm':
            P = P + np.cross(D, norm(P[-1] - P[0])) * (3 * np.sin(np.linspace(0, 6, len(P)) + i))[:, None]
            strip = min(strip, 5)
        C.add(P, rng.uniform(3.5, 6.5) * (0.8 if topness < 0.3 else 1), strip, D, twist=rng.normal(0, 0.06))
    return C


def hang_w(P):
    """Long hair: follows the head above the jaw and the chest below."""
    return blend(rigid('chest')(P), 4, ss(1.40, 1.52, P[:, 1]))


def long(sc, end=-330, seed=2, wave=0.0, part=0.0, body=None, bob=False, front=0):
    """Hair falling from a parting in soft locks. end is the tip height in head mm.
    front: which side (-1, 1) carries a lock over the chest, 0 for none."""
    rng = np.random.default_rng(seed)
    f = face(fem=1.0)
    C = Cards(); cap(sc, C, f)

    def clear(P, fwd=False, gap=0.026):
        if body is None:
            return P
        G = to_game(P)
        for _ in range(8):
            d = body.dist(G)
            push = np.maximum(gap - d, 0)
            r = G - [0, 0, 0.10 if fwd else -0.05]; r[:, 1] = 0.3 * (G[:, 1] > 1.40)
            G = G + norm(r) * push[:, None]
        return to_loc(G)

    # each lock shares a lift, a length and a wave phase
    NL = 26
    lk_a = np.linspace(0.85, np.pi + 0.05, NL // 2)
    lk = {(s, i): (rng.uniform(-4, 6), rng.normal(0, 14 if not bob else 6), rng.uniform(0, 6), rng.uniform(0.6, 1.4), rng.normal(0, 0.08))
          for s in (-1, 1) for i in range(len(lk_a))}

    def strand(th_end, layer, n=13, back_=False, fwd=False, soft=False):
        side = 1 if th_end > 0 else -1
        li = int(np.argmin(np.abs(lk_a - abs(th_end))))
        lift, dl, phs, wm, drift = (0, 0, 0, 0, 0) if back_ else lk[(side, li)]
        fr = np.clip((abs(th_end) - 0.8) / 2.3, 0, 1)
        ang = np.radians(mix(37, 150, fr ** 0.8) + rng.uniform(-3, 5))
        root = norm(np.array([part * 0.5 - side * 0.06, np.sin(ang), np.cos(ang)]))
        mid = sph(np.array(th_end), np.array(0.05 if abs(th_end) > 1.3 else 0.12))
        t1 = np.linspace(0, 1, 6)[:, None]
        bend = sph(np.array(th_end * 0.72), np.array(0.72))
        D = norm((1 - t1) ** 2 * root + 2 * t1 * (1 - t1) * bend + t1 ** 2 * mid)
        off = (1 if soft else 3 + 12 * layer + 0.6 * lift)
        A = sc.surf(D, (0.5 if soft else 1.0) + off * ss(0, 0.45, t1[:, 0]))
        tipy = end + dl + rng.normal(0, 10 if not bob else 4)
        t2 = np.linspace(0, 1, n - 5)[1:, None]
        rad = np.array([A[-1, 0], 0, A[-1, 2] - HC[2]])
        spread = 1 + (0.10 if not bob else 0.08) * t2 - (0.16 * t2 ** 3 if bob else 0)
        Bp = A[-1] + rad * (spread - 1) + np.array([0, 1, 0]) * (tipy - A[-1, 1]) * t2
        if fwd:
            q = np.clip((abs(th_end) - 0.85) / 0.7, 0, 1)
            tgt = np.array([side * (72 + 55 * q + 4 * layer), 0, 85 - 35 * q + 10 * layer])
            Bp[:, 0] = mix(Bp[:, 0], tgt[0], ss(0.15, 0.7, t2[:, 0]))
            Bp[:, 2] = mix(Bp[:, 2], tgt[2], ss(0.25, 0.8, t2[:, 0]))
            Bp[:, 1] += (70 + 40 * (1 - q)) * t2[:, 0]
        elif not bob:
            # gather toward the neck, then spread over the back
            back = side * mix(1.75, np.pi, fr ** 0.9) + drift * t2[:, 0]
            rr = 100 + 16 * layer + lift
            tx = np.sin(back) * rr; tz = np.cos(back) * (rr - 14) + HC[2]
            k = ss(0.0, 0.55, t2[:, 0])
            Bp[:, 0] = mix(Bp[:, 0], tx, k); Bp[:, 2] = mix(Bp[:, 2], tz, k)
            Bp[:, 0] *= 1 - 0.08 * g(t2[:, 0], 0.3, 0.15)
        if wave and not back_:
            o_ = norm(rad); s_ = np.cross(o_, [0, 1, 0])
            Bp = Bp + o_ * wave * wm * np.sin(t2 * 9 + phs) * t2 + s_ * wave * wm * np.cos(t2 * 8 + phs) * t2
        P = clear(np.concatenate([A, Bp]), fwd, 0.034 + 0.012 * layer)
        for _ in range(2):
            P[1:-1] = (P[:-2] + 2 * P[1:-1] + P[2:]) / 4
        O = norm((P - [0, 0, HC[2] - (60 if fwd else 0)]) * [1, 0, 1] + np.array([0, 60, 0]) * ss(40, 110, P[:, 1:2]))
        return P, O

    # opaque backing so gaps never show through
    ths = np.linspace(1.3, 2 * np.pi - 1.3, 21)
    cols = [strand(np.angle(np.exp(1j * a)), 0.0, back_=True)[0][3:] for a in ths]
    G = np.stack(cols, 1)
    G[-4:] = mix(G[-4:], G[-5], np.array([0.05, 0.12, 0.22, 0.35])[:, None, None])
    C.items.append((G, norm((G - HC) * [1, 0.3, 1]), 0, None, np.linspace(0, 0.6, len(G))))
    N = 380
    t = np.linspace(0, 1, 13)
    for i in range(N):
        layer = i / N
        fwd = bool(front) and i % 3 == 0
        a = front * rng.uniform(0.9, 1.5) if fwd else float(np.angle(np.exp(1j * rng.uniform(0.85, 2 * np.pi - 0.85))))
        P, O = strand(a, layer, fwd=fwd)
        strip = int(rng.integers(1, 4) if layer < 0.5 else rng.integers(3, 6) if layer < 0.88 else rng.integers(6, 8))
        wdt = rng.uniform(8, 13) if strip < 6 else rng.uniform(6, 10)
        wd = wdt * (0.6 + 0.4 * ss(0, 0.3, t)) * (1 - 0.65 * ss(0.65, 1, t))
        C.add(P, wd, strip, O, across=2 if i % 6 == 0 else 1, sway=0.5 if fwd else 0.7, twist=rng.normal(0, 0.25), round_=0.45)
    # fine strands along the temple soften the edge
    for i in range(36):
        a = (1 if i % 2 else -1) * rng.uniform(0.8, 0.98)
        P, O = strand(a, 0.1, soft=True)
        P = P[:8]; O = O[:8]
        tt = np.linspace(0, 1, 8)
        C.add(P, rng.uniform(4, 7) * (1 - 0.6 * ss(0.6, 1, tt)), int(rng.integers(5, 8)), O, sway=0.3)
    return C


def tied(sc, kind='pony', seed=3):
    rng = np.random.default_rng(seed)
    f = face(fem=1.0)
    C = Cards(); cap(sc, C, f, 1.5)
    knot_d = norm(np.array([0, 0.25 if kind == 'pony' else 0.45, -1.0]))
    K = sc.surf(knot_d[None], 8)[0]
    for i in range(360):
        th = rng.uniform(-np.pi, np.pi)
        edge = i >= 240
        d0 = sph(np.array(th), np.array(float(line_el(f, np.array(th))) + (rng.uniform(-0.04, 0.08) if edge else rng.uniform(0.05, 0.6))))
        t = np.linspace(0, 1, 7)[:, None]
        D = norm(mix(d0, knot_d, t) + [0, 0.3, 0] * np.sin(np.pi * t))
        P = sc.surf(D, 0.3 + (2 + (3 if edge else 6) * rng.uniform()) * np.sin(np.pi * t[:, 0] * 0.8))
        wd = (rng.uniform(4, 6) if edge else rng.uniform(7, 11)) * (0.5 + 0.5 * ss(0, 0.3, t[:, 0]))
        # cards run from the knot outward so their tapered tips feather into the hairline
        C.add(P[::-1], np.maximum(wd[::-1], wd.max() * 0.7), int(rng.integers(4, 8) if edge else rng.integers(1, 5)), D[::-1])
    if kind == 'pony':
        for i in range(90):
            a = rng.uniform(0, 2 * np.pi); r = rng.uniform(0.2, 1)
            t = np.linspace(0, 1, 9)[:, None]
            L = rng.uniform(170, 230)
            spine = K + np.c_[0 * t, 10 * np.sin(t * 3) - L * t ** 1.2, -35 * (1 - np.exp(-t * 5)) - 10 * t]
            rad = (8 + 16 * np.sin(np.pi * np.minimum(t * 1.1, 1)) ** 0.7) * r
            o = np.array([np.cos(a), 0.2, np.sin(a)])
            C.add(spine + o * rad, 9, int(rng.integers(1, 6)), o, sway=0.8)
    else:
        c = K + knot_d * 22
        for i in range(80):
            a0 = rng.uniform(0, 6.3); tilt = rng.normal(0, 0.6)
            t = np.linspace(0, 4, 8) + a0
            o = np.c_[np.cos(t), np.sin(t) * np.cos(tilt) , np.sin(t) * np.sin(tilt) - 0.3]
            o = norm(o + rng.normal(0, 0.1, 3))
            C.add(c + o * [34, 32, 28] * rng.uniform(0.8, 1.05), 10, int(rng.integers(1, 5)), o)
    return C
