"""Hair cards textured from AI-generated locks, grown on each fitted head."""
import numpy as np
from core import *
from head import to_game, to_loc
from hair import Cards, sph, HC, HBASE
from photohead import MeshScalp
import photo as PH

LOCKS = [(36, 208), (251, 418), (476, 571), (623, 707), (780, 829), (897, 941)]


def atlas(S=1024):
    """Same eight-strip layout as hair.hair_atlas, cut from the generated locks."""
    R = PH.raw('hair_cards')
    L = R.mean(-1)
    A = Atlas(S)
    sw = S // 8
    val = np.ones((S, S)); alp = np.zeros((S, S))

    def cut(x0, x1, y0=0, y1=1000):
        r = np.linspace(y0, y1, S); c = np.linspace(x0, x1, sw)
        l = resample(L, r, c)
        a = np.clip((0.93 - l) / 0.55, 0, 1)
        lin = to_lin(l)
        ref = np.median(lin[a > 0.95]) if (a > 0.95).sum() > 50 else 0.01
        v = np.where(a > 0.6, lin / ref, 1.0)
        v = v / np.maximum(ndi.gaussian_filter(v, (60, 20)), 0.2)   # flatten the sheen
        return np.clip(v, 0.5, 2.2) ** 0.7, a

    src = [(70, 170, 20, 600), (30, 214, 0, 1000), (245, 424, 0, 1000), (470, 577, 0, 1000), (617, 713, 0, 1000),
           (40, 130, 300, 1000), (772, 837, 0, 1000), (889, 949, 0, 1000)]
    for i, (x0, x1, y0, y1) in enumerate(src):
        v, a = cut(x0, x1, y0, y1)
        if i == 0:
            a = np.ones_like(a); v = v * 0.8
        if i == 5:
            t = np.linspace(0, 1, S)[:, None]; u = np.abs(np.linspace(-1, 1, sw))[None]
            a = a * (u < 1 - 0.5 * t)
        val[:, i * sw:(i + 1) * sw] = v * (1, 0.9, 1.0, 1.05, 1.0, 1.1, 1.1, 1.15)[i]
        alp[:, i * sw:(i + 1) * sw] = a
    t = np.linspace(0, 1, S)[:, None]
    shade = 0.85 + 0.25 * ss(0, 0.6, t)
    A.alb = np.concatenate([srgb(HBASE) * (val * shade)[..., None], np.clip(alp * 1.3, 0, 1)[..., None]], -1)
    h = ndi.gaussian_filter(val, 1.0)
    gy, gx = np.gradient(h)
    A.nrm = norm(np.stack([-gx * 0.5, gy * 0.5, np.ones_like(h)], -1))
    A.orm = np.stack([0.85 + 0.15 * ss(0, 0.5, t) + 0 * h, 0.6 + 0.08 * (h - 1), 0 * h, 1 + 0 * h], -1)
    return A


def edge_el(th):
    """Elevation of the hairline seen from HC."""
    y = table([(0, 66), (0.5, 62), (0.85, 46), (1.15, 22), (1.35, 18), (1.7, 20), (2.1, -25), (2.6, -55), (3.15, -60)], np.abs(th))[..., 0]
    return np.arctan2(y - HC[1], 85)


def shell(sc, C, vol, inset=0.06, n=(12, 37)):
    """Smooth volume over the scalp; its rim sinks under the painted hairline."""
    th = np.linspace(-np.pi, np.pi, n[1])
    e0 = edge_el(th) + inset
    t = np.linspace(0, 1, n[0])[:, None]
    D = sph(th[None] + 0 * t, mix(1.56, e0[None], t))
    off = vol * (1 - t ** 3) * (0.6 + 0.4 * ss(0.0, 1.0, mix(1.56, e0[None], t))) - 2.5 * t ** 6
    C.items.append((sc.surf(D, off), D, 0, None, np.zeros(n[0])))


def clearer(body):
    def clear(P, gap):
        G = to_game(P)
        for _ in range(8):
            push = np.maximum(gap - body.dist(G), 0)
            r = G - [0, 0, -0.05]; r[:, 1] = 0.3 * (G[:, 1] > 1.40)
            G = G + norm(r) * push[:, None]
        return to_loc(G)
    return clear


def smooth(P, k=3):
    P = P.copy()
    for _ in range(k):
        P[1:-1] = (P[:-2] + 2 * P[1:-1] + P[2:]) / 4
    return P


def falling(sc, body, end=-420, seed=2, wave=0.0, part=0.1, vol=10, bob=False, N=320, tuck=0.0):
    """Loose hair from a parting, gathered into overlapping locks."""
    rng = np.random.default_rng(seed)
    C = Cards(); shell(sc, C, vol * 0.5)
    clear = clearer(body)
    NL = 11
    locks = {(s, i): dict(lift=rng.uniform(-3, 7), dl=rng.normal(0, 8 if bob else 24), ph=rng.uniform(0, 6), dr=rng.normal(0, 0.06)) for s in (-1, 1) for i in range(NL)}
    n1, n2 = 7, 10 if not bob else 7

    def strand(fr, side, layer, lk, jit=0.0):
        th_end = side * mix(0.95 + tuck, np.pi, fr)
        ang = np.radians(mix(40, 160, fr ** 0.8) + jit * 20)
        root = norm(np.array([part * 0.5 - side * 0.04, np.sin(ang), np.cos(ang)]))
        mid = sph(np.array(th_end), np.array(0.08))
        bend = sph(np.array(th_end * 0.7), np.array(0.75))
        t1 = np.linspace(0, 1, n1)[:, None]
        D = norm((1 - t1) ** 2 * root + 2 * t1 * (1 - t1) * bend + t1 ** 2 * mid)
        off = 2 + vol * (0.4 + 0.8 * layer) + lk['lift']
        A = sc.surf(D, 0.5 + off * ss(0, 0.5, t1[:, 0]))
        t2 = np.linspace(0, 1, n2 + 1)[1:, None]
        tip = end + lk['dl'] + jit * 60
        rad = np.array([A[-1, 0], 0, A[-1, 2] - HC[2]])
        B = A[-1] + np.array([0, 1, 0]) * (tip - A[-1, 1]) * t2
        if bob:
            k = 0.10 * np.sin(np.pi * t2 * 0.8) - 0.12 * t2 ** 3
            B = B + rad * k
            B[:, 2] -= 10 * t2[:, 0] * (1 - fr)
        else:
            back = side * mix(1.8 + tuck, np.pi, fr ** 0.85) + lk['dr'] * t2[:, 0]
            rr = 105 + 14 * layer + lk['lift']
            k = ss(0.0, 0.5, t2[:, 0])
            B[:, 0] = mix(B[:, 0], np.sin(back) * rr, k); B[:, 2] = mix(B[:, 2], np.cos(back) * (rr - 10) + HC[2], k)
        if wave:
            o = norm(rad); s_ = np.cross(o, [0, 1, 0])
            B = B + (o * np.sin(t2 * 10 + lk['ph']) + s_ * np.cos(t2 * 10 + lk['ph'])) * wave * ss(0, 0.4, t2)
        P = smooth(clear(np.concatenate([A, B]), 0.03 + 0.012 * layer))
        O = norm((P - [0, 0, HC[2]]) * [1, 0, 1] + np.array([0, 60, 0]) * ss(30, 110, P[:, 1:2]))
        return P, O

    flat = dict(lift=0, dl=-25, ph=0, dr=0)
    cols = [strand(f, 1, 0, flat)[0][6:] for f in np.linspace(0.25, 1, 11)] + [strand(f, -1, 0, flat)[0][6:] for f in np.linspace(1, 0.25, 11)[1:]]
    G = np.stack(cols, 1)
    C.items.append((G, norm((G - HC) * [1, 0.3, 1]), 0, None, np.linspace(0, 0.5, len(G))))
    t = np.linspace(0, 1, n1 + n2)
    for i in range(N):
        layer = i / N
        side = 1 if i % 2 else -1
        li = rng.integers(NL)
        fr = np.clip((li + rng.uniform(0.1, 0.9)) / NL, 0, 1)
        P, O = strand(fr, side, layer, locks[side, li], rng.normal(0, 0.08))
        strip = int(rng.integers(1, 4) if layer < 0.55 else rng.integers(3, 6) if layer < 0.9 else rng.integers(6, 8))
        wd = (rng.uniform(11, 16) if strip < 6 else 7) * (0.5 + 0.5 * ss(0, 0.25, t))
        C.add(P, wd, strip, O, across=2 if i % 5 == 0 else 1, sway=0.3 if bob else 0.7, twist=rng.normal(0, 0.15), round_=0.5)
    return C


def tied(sc, kind='pony', seed=3):
    """Hair drawn back to a knot. The painted scalp supplies the hairline."""
    rng = np.random.default_rng(seed)
    C = Cards()
    kd = norm(np.array([0, 0.3 if kind == 'pony' else 0.1, -1.0]))
    K = sc.surf(kd[None], 2)[0]
    if kind == 'pony':
        t = np.linspace(0, 1, 11)[:, None]
        spine = lambda L: K + np.c_[0 * t, 12 * np.sin(np.minimum(t * 4, 3)) - L * t ** 1.25, -40 * (1 - np.exp(-t * 5)) - 8 * t]
        prof = lambda t: 9 + 20 * np.sin(np.pi * np.minimum(t * 1.05 + 0.03, 1)) ** 0.7
        a = np.linspace(0, 2 * np.pi, 11)
        o = np.stack([np.cos(a), 0 * a, np.sin(a)], 1)
        G = spine(190)[:, None] + o[None] * (prof(t) * 0.7)[..., None]
        C.items.append((G, np.broadcast_to(o, G.shape).copy(), 0, None, 0.7 * t[:, 0]))
        for i in range(110):
            an = rng.uniform(0, 2 * np.pi); r = rng.uniform(0.6, 1.1)
            o = np.array([np.cos(an), 0.15, np.sin(an)])
            C.add(spine(rng.uniform(190, 250)) + o * prof(t) * r, rng.uniform(9, 13), int(rng.integers(1, 6)), o, sway=0.8, twist=rng.normal(0, 0.3))
    else:
        c = K + kd * 24
        for i in range(110):
            a0 = rng.uniform(0, 6.3); tilt = rng.normal(0, 0.6)
            t = np.linspace(0, 4, 9) + a0
            o = norm(np.c_[np.cos(t), np.sin(t) * np.cos(tilt), np.sin(t) * np.sin(tilt) - 0.3])
            C.add(c + o * [40, 38, 32] * rng.uniform(0.85, 1.05), 12, int(rng.integers(1, 5)), o)
    return C


def perm(sc, seed=4, vol=16):
    """Short, full, softly waved crop."""
    rng = np.random.default_rng(seed)
    C = Cards(); shell(sc, C, vol * 0.7, 0.08)
    for i in range(520):
        layer = i / 520
        th = rng.uniform(-np.pi, np.pi)
        e0 = float(edge_el(np.array(th)))
        el = np.arcsin(rng.uniform(np.sin(min(e0 + 0.25, 1.4)), 0.999))
        t = np.linspace(0, 1, 6)
        sw = rng.normal(0.25, 0.2)
        ths = th + sw * t + 0.08 * np.sin(t * 6 + i)
        els = np.maximum(el - 0.55 * t, e0 - 0.02)
        D = sph(ths, els)
        P = sc.surf(D, 1 + vol * (0.6 + 0.6 * layer) * np.sin(np.pi * (0.1 + 0.75 * t)))
        C.add(P, rng.uniform(8, 12), int(rng.integers(1, 6)), D, twist=rng.normal(0, 0.2), round_=0.4)
    return C


def make(kind, L, body):
    sc = MeshScalp(L, HC)
    if kind == 'long':
        return falling(sc, body, -430, 2, 4.0, 0.15, 13)
    if kind == 'bob':
        return falling(sc, body, -120, 6, 2.0, 0.25, 12, bob=True, N=260)
    if kind == 'wavy':
        return falling(sc, body, -300, 5, 9.0, -0.3, 13)
    if kind == 'perm':
        return perm(sc)
    return tied(sc, kind)
