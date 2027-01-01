"""Clothing and eyelid helpers from the first hero rebuild of Mika."""
import numpy as np
from scipy import ndimage
from scipy.spatial import cKDTree
from geo import *
from racerlib import J

COLLAR = lambda p: p[..., 1] - 0.885 - 0.25 * (p[..., 2] - 0.18)
rig = None
S = {}


def cuff_d(q):
    """Metres past the cuff on the forearm."""
    el, wr = J['foreArmR'], J['handR']
    return (q - mix(el, wr, 0.86)) @ norm(wr - el)


def suit_mask(p):
    """1 on neoprene."""
    q = np.c_[np.abs(p[:, 0]), p[:, 1:]]
    m = 1 - smooth(-0.002, 0.002, COLLAR(p))
    kn, an = J['shinR'], J['footR']
    m = m * np.where((q[:, 0] > 0.12) & (q[:, 1] > 0.5), 1 - smooth(-0.002, 0.002, cuff_d(q)), 1)
    ank = (q - mix(kn, an, 0.86)) @ norm(an - kn)
    m = m * np.where(q[:, 2] < -0.3, 1 - smooth(-0.002, 0.002, ank), 1)
    m = m * (1 - np.maximum(smooth(0.325, 0.335, q[:, 2]) * (1 - smooth(0.56, 0.58, q[:, 1])), smooth(0.37, 0.38, q[:, 2])))
    return m


def lid_shell(r, edge, span, sign=1, nu=12, nv=6):
    """Eyelid over a sphere looking along +Z; `edge` is the latitude of its rim."""
    u, v = np.meshgrid(np.linspace(-1.45, 1.45, nu), np.linspace(0, 1, nv), indexing='ij')
    lat = (edge + v * span) * sign
    D = np.stack([np.sin(u), np.cos(u) * np.sin(lat), np.cos(u) * np.cos(lat)], -1)
    # Rolled rim, then the shell.
    rad = r * (1.0 + 0.1 * smooth(0, 0.15, v) + 0.03 * v)
    P = D * rad[..., None]
    P = np.concatenate([(D[:, :1] * r * 0.98), P], 1)
    aux = np.stack([np.concatenate([u[:, :1], u], 1), np.concatenate([v[:, :1], v], 1), np.zeros(P.shape[:2])], -1)
    return grid(P, aux=aux).facing(P.reshape(-1, 3)).smooth_normals()


def ring_on(sc, c, n, count=48, lift=0.0):
    M = frame(n, (0, 0, 1) if abs(n[1]) > 0.9 else (0, 1, 0))
    ang = np.linspace(0, 2 * np.pi, count, endpoint=False)
    dirs = np.cos(ang)[:, None] * M[:, 0] + np.sin(ang)[:, None] * M[:, 1]
    return np.array([sc.exit(c, d, 0.2) for d in dirs]) + dirs * lift, dirs


def relax(P, it=4, closed=True):
    for _ in range(it):
        if closed:
            P = (np.roll(P, 1, 0) + 2 * P + np.roll(P, -1, 0)) / 4
        else:
            P = P.copy(); P[1:-1] = (P[:-2] + 2 * P[1:-1] + P[2:]) / 4
    return P


def exits(sc, O, D, far=0.25):
    """Vectorised Sculpt.exit."""
    O, D = A(O), norm(D)
    t = np.zeros(len(O))
    for _ in range(40):
        t = np.minimum(t - sc.sample(O + D * t[:, None]) * 0.9, far)
    return O + D * t[:, None]


def sheet(G, N, aux, th=0.0018):
    m = grid(G, aux=aux).facing(N.reshape(-1, 3)).smooth_normals()
    return merge(m, Mesh(m.v - m.n * th, m.f[:, ::-1].copy(), -m.n, m.aux))


def folded(u, freq, phase=0.0):
    return 0.65 * np.sin((u * freq + phase) * 2 * np.pi) + 0.35 * np.sin((u * freq * 2.1 + phase * 1.7 + 0.3) * 2 * np.pi)


def settle(sc, G, lift, it=3):
    """Lay a cloth grid on the body and relax it."""
    for _ in range(it):
        G = sc.project(G.reshape(-1, 3), lift, 8).reshape(G.shape)
        G[1:-1, 1:-1] = 0.5 * G[1:-1, 1:-1] + 0.125 * (G[:-2, 1:-1] + G[2:, 1:-1] + G[1:-1, :-2] + G[1:-1, 2:])
    G = sc.project(G.reshape(-1, 3), lift, 6).reshape(G.shape)
    N = ndimage.gaussian_filter(sc.grad(G.reshape(-1, 3)).reshape(G.shape), (2, 2, 0), mode='nearest')
    return G, norm(N)


def lock(path, out, w, th, sides=16, pleats=2.0, amp=0.3):
    """A gathered length of cloth: a flattened tube with creases along it."""
    P = A(path); n = len(P)
    T = norm(np.gradient(P, axis=0))
    N = norm(out - T * (T @ out)[:, None]); B = np.cross(T, N)
    a = np.linspace(0, 2 * np.pi, sides, endpoint=False)[None]
    s = np.linspace(0, 1, n)[:, None]
    f = np.sin(a * pleats * 2 + s * 1.5)
    k = 1 + amp * f
    G = P[:, None] + B[:, None] * (np.cos(a) * w[:, None] * (1 + 0.3 * amp * f))[..., None] + N[:, None] * (np.sin(a) * th[:, None] * k)[..., None]
    aux = np.stack(np.broadcast_arrays(0.2 + 0.6 * a / (2 * np.pi), s * 0.5, f), -1)
    return grid(G, wrap_v=True, aux=aux).facing(G.reshape(-1, 3) - np.repeat(P, sides, 0)).smooth_normals()


def kerchief(a, sc):
    c, n = A((0, 0.885, 0.18)), norm((0, 1, -0.25))
    X = A((1, 0, 0)); fw = norm(np.cross(X, n)); fw = fw if fw[2] < 0 else -fw
    KA = 0.3

    def on_neck(th, hh):
        th, hh = np.broadcast_arrays(A(th), A(hh))
        D = np.sin(th)[..., None] * X + np.cos(th)[..., None] * fw
        return exits(sc, (c + n * hh[..., None]).reshape(-1, 3), D.reshape(-1, 3)).reshape(*th.shape, 3)

    sag = lambda th: -0.01 * np.clip(np.cos(th - KA), 0, 1) ** 2 + 0.003 * np.sin(th * 2 + 1)
    # Band of gathered cloth lying on the neck, pinched in toward the knot.
    th = np.linspace(KA, KA + 2 * np.pi, 72, endpoint=False)
    v = np.linspace(0, 1, 13)[:, None]
    dth = (th - KA + np.pi) % (2 * np.pi) - np.pi
    near = np.exp(-(dth / 0.45) ** 2)
    width = (0.04 + 0.016 * np.clip(np.cos(th - KA), 0, 1)) * (1 - 0.55 * near)
    G = on_neck(th[None], sag(th) + (0.5 - v) * width)
    G = ndimage.gaussian_filter1d(G, 1.5, axis=1, mode='wrap')
    N = norm(ndimage.gaussian_filter(sc.grad(G.reshape(-1, 3)).reshape(G.shape), (1.5, 1.5, 0), mode='wrap'))
    env = np.sin(np.pi * v) ** 0.7
    f = folded(v + 0.18 * np.sin(th[None] * 3) + 0.08 * np.sin(th[None] * 7 + 1), 1.7, 0.2)
    puff = -0.002 + env * (0.011 + 0.003 * np.clip(np.cos(th), 0, 1) + 0.005 * f)
    G = G + N * puff[..., None]
    aux = np.stack(np.broadcast_arrays(v, np.cos(th[None]) * 0.5, f * env), -1)
    a.add('cloth', grid(G, wrap_v=True, aux=aux).facing(N.reshape(-1, 3)).smooth_normals(), skin=S['skin'], minlod=2, group='cloth', density=1.2)
    touch = [G.reshape(-1, 3)]

    base = on_neck(KA, sag(KA))
    kd = norm(sc.grad(base[None])[0] * [1, 0.5, 1])
    k = base + kd * 0.015
    side = norm(np.cross((0, 1, 0), kd)); upv = np.cross(kd, side)
    K = lambda x, y, z: k + side * x + upv * y + kd * z

    # Knot: the two ends cross, and one wraps over the other in a cinched, creased loop.
    s = np.linspace(0, 1, 16)
    bulge = np.sin(np.pi * s) ** 0.7
    e1 = spline([K(-0.04, 0.008, -0.016), K(-0.022, 0.005, -0.005), K(0.0, -0.002, 0.0), K(0.014, -0.012, 0.0), K(0.012, -0.026, -0.002)], 16)
    e2 = spline([K(0.04, 0.008, -0.016), K(0.022, 0.004, -0.006), K(0.0, -0.004, -0.005), K(-0.012, -0.012, -0.005), K(-0.01, -0.024, -0.006)], 16)
    wrap = spline([K(-0.008, -0.014, -0.016), K(-0.013, -0.016, 0.004), K(-0.002, -0.003, 0.013), K(0.011, 0.011, 0.006), K(0.008, 0.01, -0.016)], 16)
    knot = merge(lock(e1, kd, 0.004 + 0.012 * bulge, 0.003 + 0.008 * bulge, pleats=1.5, amp=0.3),
                 lock(e2, kd, 0.004 + 0.011 * bulge, 0.003 + 0.007 * bulge, pleats=1.5, amp=0.3),
                 lock(wrap, norm(kd + side * 0.3), 0.01 + 0.006 * bulge, 0.005 + 0.004 * bulge, pleats=1.5, amp=0.4))

    # One soft tail: a folded end that leaves the knot gathered and hangs in long folds.
    rows, cols = 22, 21
    s = np.linspace(0, 1, rows)[:, None]
    u = np.linspace(-1, 1, cols)[None]
    down = norm(A((0.12, -1, -0.15)))
    C = spline([k, k + down * 0.04, k + down * 0.08 + [0.006, 0, 0], k + down * 0.1 + [0.014, 0, 0]], rows)
    C = relax(sc.project(C, 0.008, 10), 6, False)
    T = norm(np.gradient(C, axis=0)); Nn = sc.grad(C); B = norm(np.cross(T, Nn))
    half = curve([0, 0.2, 0.55, 1], [0.009, 0.023, 0.034, 0.026])(s)
    # The hem is cut on the bias, so one corner hangs lowest.
    along = (0.055 * (u * 0.5 + 0.5) ** 1.2 + 0.004 * np.sin(u * 6)) * smooth(0.25, 1, s)
    Tg, TN = settle(sc, C[:, None] + B[:, None] * (u * half)[..., None] + T[:, None] * along[..., None], 0.006)
    f = folded(u * 0.5 + 0.12 * s + 0.03 * np.sin(s * 7), 2.3, 0.3)
    env = 0.55 + 0.45 * np.sin(np.pi * np.clip(s, 0, 1))
    # One edge rolls over on itself.
    roll_ = 0.01 * smooth(0.3, 1.0, -u) * smooth(0.1, 0.6, s)
    curl = 0.006 * smooth(0.5, 1.0, u) * s
    lift = (0.5 + 0.5 * f) * 0.012 * env + 0.004 + roll_ + curl + 0.006 * s ** 2
    Tg = Tg + TN * lift[..., None] + B[:, None] * (roll_ * 0.6)[..., None]
    root = (1 - smooth(0, 0.22, s))[..., None]
    Tg = mix(Tg, k - kd * 0.002 + B[0] * (u * 0.01)[..., None] + down * (s * 0.1)[..., None], root * 0.85)
    aux = np.stack(np.broadcast_arrays(u * 0.5 + 0.5, s, f), -1)
    tail = sheet(Tg, TN, aux, 0.0022)
    touch.append(Tg.reshape(-1, 3)); touch.append(knot.v)
    S['cloth'] = cKDTree(np.concatenate(touch))

    pts = [k, C[8], C[15]]
    for i, p in enumerate(pts):
        rig.bone(f'cloth{i}', 'chest' if i == 0 else f'cloth{i - 1}', p, **(dict(amount=0.3, maxAngle=0.08) if i == 0 else {}))
    a.add('cloth', knot, skin=rig.rigid('cloth0'), minlod=2, density=1.5, group='cloth', keep=1.5)
    ci = np.array([rig.names.index(f'cloth{i}') for i in range(3)])

    def cw(v):
        g = np.clip((k[1] - v[:, 1]) / 0.045, 0, 2)
        i0 = np.minimum(g.astype(int), 1); fr = g - i0
        J_ = np.zeros((len(v), 4), np.uint8); J_[:, 0] = ci[i0]; J_[:, 1] = ci[i0 + 1]
        return J_, np.c_[1 - fr, fr, 0 * fr, 0 * fr]
    a.add('cloth', tail, skin=cw, minlod=1, density=1.5, group='cloth', keep=1.3)
