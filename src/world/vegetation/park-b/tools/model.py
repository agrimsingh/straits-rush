"""Grow the trees of Straits View: young rain trees and hopea. Limbs divide into boughs and shoots, and foliage
sits in loose tufts along the shoots as small sections of the shared photographic foliage atlas (hero-grown/leaves)."""
import math
import numpy as np
from scipy import ndimage as ndi

UP = np.array([0.0, 1, 0])
# Layout of hero-grown/leaves: one row per family, one column per rim direction (degrees, 0 right, 90 up).
ROWS = ['dense', 'drooping', 'open', 'fine']
ANG = np.radians([-10, 22, 52, 82])
# Per level: share of sections kept and their scale.
LODS = [(1.0, 1.0), (0.8, 1.1), (0.4, 1.45), (0.24, 1.8)]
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
        s.wood = []
        s.C = None
        s.lobes, s.lobe = [], 0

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

    def new_lobe(s, c):
        s.lobe = len(s.lobes); s.lobes.append(np.asarray(c, float))


def twig(T, a, b, r=0.022, rank=3):
    T.wood.append((np.array([a, (a + b) / 2 + UP * 0.08, b]), np.array([r, r * 0.65, 0.008]), rank, T.R.random()))


class Crown:
    """Leafy shoots of one tree: each is a stretch of twig that carries foliage."""
    def __init__(s, T):
        s.T, s.shoots, s.boughs = T, [], []

    def bough(s, c, w=1.0):
        s.boughs.append((np.asarray(c, float), w, s.T.lobe)); return len(s.boughs) - 1

    def shoot(s, a, b, bough, w=1.0, r=0.018, rank=3):
        twig(s.T, a, b, r, rank)
        s.shoots.append((np.asarray(a, float), np.asarray(b, float), bough, w, len(s.T.wood) - 1))


def fan(K, p, bough, n, length, flat, w=1.0, t0=0.45, up=0.25, hold=None):
    """Shoots leave the outer part of a bough to both sides and upward."""
    R = K.T.R
    d = unit(p[-1] - p[0])
    side = unit(np.cross(d, UP)) if abs(d[1]) < 0.97 else np.array([1.0, 0, 0])
    over = np.cross(side, d)
    for j in range(n):
        t = t0 + (1 - t0) * (j + R.uniform(0.2, 0.9)) / n
        a = along(p, t)
        sg = 1 if j % 2 else -1
        g = unit(d * R.uniform(0.5, 1.0) + side * sg * R.uniform(0.5, 1.1) + over * R.uniform(-0.5, 0.8) * (1 - flat) + UP * up)
        L = length * R.uniform(0.7, 1.25) * (1.15 - 0.4 * (t - t0))
        e = a + g * L
        K.shoot(a, hold(e) if hold else e, bough, w)
    K.shoot(along(p, max(t0, 0.6)), p[-1] + d * length * 0.1, bough, w * 1.3, 0.0)


# Young rain trees of the lawn side, each after one seen along the street.
# h, w, fork, clear in metres; waist: height of the widest part; limbs; fill; air: openings; flat: shelving of foliage;
# lop: weight toward +x; lean; tint; families.
def habit(h, w, fork, clear, waist=0.55, limbs=2, fill=1.0, air=1.0, flat=0.4, lop=0.12, lean=0.3, tint=(1.2, 1.25, 0.82), fams=('fine', 'fine', 'open'), lump=0.26):
    return dict(h=h, w=w, fork=fork, clear=clear, waist=waist, limbs=limbs, fill=fill, air=air, flat=flat, lop=lop, lean=lean, tint=tint, fams=fams, lump=lump)


RAIN = [
    habit(9.6, 7.8, 2.9, 4.5, 0.45, 3, 1.0, 1.0, 0.5, 0.14, 0.3, (1.10, 1.16, 0.84), ('open', 'fine', 'open')),                       # 0 even, spreading
    habit(9.4, 7.0, 3.1, 4.6, 0.55, 2, 0.85, 1.4, 0.3, 0.18, 0.45, (1.18, 1.22, 0.80), ('fine', 'open', 'open')),   # 1 open V, fresh
    habit(9.8, 7.2, 3.0, 4.2, 0.5, 3, 1.15, 0.8, 0.3, 0.12, 0.2, (1.00, 1.08, 0.90), ('fine', 'dense', 'open')),  # 2 fuller, darker
    habit(9.0, 6.6, 3.0, 4.4, 0.55, 2, 0.95, 1.1, 0.35, 0.2, 0.4, (1.15, 1.21, 0.82), ('open', 'fine')),    # 3 younger
    habit(9.8, 8.2, 2.8, 4.6, 0.5, 2, 1.0, 1.1, 0.55, 0.2, 0.55, (1.08, 1.15, 0.84), ('open', 'fine', 'fine')),                       # 4 wide V
]


def rain(R, v, opt):
    """Young Samanea saman: a slim trunk forks into a V; each limb divides into boughs that carry loose tufts."""
    S = RAIN[v]
    H, W, fork, clear = S['h'], S['w'], S['fork'], S['clear']
    T = Tree(R, H, W, clear); K = Crown(T)
    top = fork + 0.25
    r0 = 0.12 + 0.012 * (W - 7)
    T.trunk(top, r0, r0 * 0.82, lean=(S['lean'], R.normal(0, 0.12)), bow=0.1, n=10, kink=0.07)
    root = T.axis(top)
    ch = H - clear
    C0 = np.array([root[0] + S['lean'] * 0.6, 0, root[2]])
    rx = W * 0.5 - 0.5
    bot, ceil = clear + 0.4, H - 0.5
    ph = R.uniform(0, 6.28, 4)
    waist = S['waist']

    def prof(t):
        t = min(max(t, 0), 1)
        if t < waist: return 0.55 + 0.45 * math.sin(t / waist * 1.5708)
        return max(0.15, (1 - ((t - waist) / (1 - waist)) ** 2.2) ** 0.5)

    def at(a, t, u=1.0):
        l = math.sin(2 * a + ph[0] + t * 2) * 0.6 + math.sin(3 * a + ph[1] - t * 3) * 0.4
        r = rx * prof(t) * (1 + S['lop'] * math.cos(a) + S['lump'] * l) * u
        return C0 + hz(a, r, bot + (ceil - bot) * t)

    def hold(e):
        # Shoots that would leave the crown's outline are drawn back toward it.
        d = e - C0; a = math.atan2(d[2], d[0]); t = (e[1] - bot) / (ceil - bot)
        lim = np.linalg.norm((at(a, t, 1.08) - C0)[[0, 2]]); l = math.hypot(d[0], d[2]) + 1e-6
        k = 1 if l < lim else (lim + (l - lim) * 0.25) / l
        return np.array([C0[0] + d[0] * k, min(max(e[1], bot - 0.1), ceil + 0.15), C0[2] + d[2] * k])

    nl = S['limbs']
    span = 2 * math.pi / nl
    # Two limbs open across the road, so the V shows to the driver.
    az = (0.25 if nl == 2 else -0.3) + R.uniform(-0.3, 0.3)
    for i in range(nl):
        a = az + i * span + R.uniform(-0.2, 0.2)
        big = (1.1 if i == 0 else R.uniform(0.85, 1.02))
        lift = R.uniform(-0.1, 0.08)
        y0 = fork - 0.15 + i * 0.2
        mid = at(a, 0.22 + lift, 0.5)
        T.new_lobe(at(a, 0.35, 0.4))
        rl = r0 * (0.72 if nl == 2 else 0.62) * big
        p = T.limb(T.axis(y0), mid, rl, rl * 0.62, 1, tuple(-hz(a, 0.05, -0.05)), 10, 0.025)
        nb = 7 if nl == 2 else 5
        for j in range(nb):
            f = (j + R.uniform(0.15, 0.85)) / nb
            b = a + (f - 0.5) * span * 1.1
            # Boughs take turns between the low rim, the middle and the top.
            tier = (j * 2 + i) % 3
            t = [R.uniform(0.12, 0.3), R.uniform(0.42, 0.62), R.uniform(0.72, 0.95)][tier] + lift
            u = [R.uniform(0.75, 0.9), R.uniform(0.75, 0.9), R.uniform(0.45, 0.8)][tier] * (0.85 + 0.15 * big)
            e = at(b, min(t, 1.0), u)
            st = along(p, [R.uniform(0.6, 0.85), R.uniform(0.75, 1.0), R.uniform(0.8, 1.0)][tier])
            q = T.limb(st, e, rl * 0.5, 0.018, 2, (0, 0.12, 0), 5, 0.05)
            w = R.uniform(0.75, 1.25) * big
            k = K.bough(along(q, 0.7), w)
            fan(K, q, k, 6, 1.2 * W / 8, S['flat'], 1.0, 0.4, 0.3 - 0.3 * S['flat'], hold)
            # A side branch off the bough fills between boughs.
            c = along(q, 0.55)
            e2 = at(b + R.choice([-1, 1]) * span / nb * 0.8, min(max(t + R.uniform(-0.12, 0.15), 0.08), 1), u * R.uniform(0.7, 0.95))
            q2 = T.limb(c, e2, 0.028, 0.012, 2, (0, 0.1, 0), 5, 0.05)
            k2 = K.bough(along(q2, 0.6), w * 0.85)
            fan(K, q2, k2, 4, 1.0 * W / 8, S['flat'], 1.0, 0.3, 0.3 - 0.3 * S['flat'], hold)
        # An inner bough closes the top over the fork.
        e = at(a + R.uniform(-1, 1), 0.95, R.uniform(0.1, 0.5))
        q = T.limb(along(p, 0.7), e, rl * 0.45, 0.016, 2, (0, 0.06, 0), 5, 0.05)
        k = K.bough(along(q, 0.75), 0.9)
        fan(K, q, k, 5, 1.1 * W / 8, S['flat'], 1.0, 0.55, 0.2, hold)
    T.C = C0 + UP * (clear + ch * 0.25)
    T.ext = np.array([W, ch * 1.4, W])
    T.K, T.tint, T.fams, T.bark = K, S['tint'], S['fams'], 0.85
    T.size, T.flat, T.air = 1.6, S['flat'], S['air'] * 0.85
    T.fill = 19.0 * S['fill'] * opt.get('rainfill', 1.0)
    T.under, T.spread = 0.45, 0.32
    return T


# Hopea along the podium: h, w, clear, waist, fill, air, lump, lop, tint, families.
HOPEA = [
    (10.2, 5.2, 3.3, 0.42, 1.00, 0.6, 0.16, 0.08, (0.98, 1.05, 0.96), ('dense', 'dense', 'open')),  # 0 full oval
    (10.0, 4.7, 3.5, 0.48, 0.95, 0.8, 0.18, 0.12, (0.95, 1.03, 0.99), ('dense', 'open')),           # 1 slim
    (10.0, 5.8, 3.2, 0.40, 1.05, 0.6, 0.16, 0.10, (1.01, 1.08, 0.94), ('dense', 'fine', 'dense')),  # 2 broader
    (9.4, 4.8, 3.4, 0.5, 0.85, 1.1, 0.22, 0.14, (1.10, 1.16, 0.88), ('open', 'fine')),              # 3 thin, fresher
]


def hopea(R, v, opt):
    """Hopea odorata: a straight stem carried up through an uneven oval crown of many short ascending boughs."""
    H, W, clear, waist, full, air, lump, lop, tint, fams = HOPEA[v]
    T = Tree(R, H, W, clear); K = Crown(T)
    T.trunk(H - 1.0, 0.13, 0.025, lean=(0.12, R.normal(0, 0.08)), bow=0.05, n=12, kink=0.08)
    ch = H - clear
    ph = R.uniform(0, 6.28, 3)
    rx = W * 0.5 - 1.0
    bot, ceil = clear + 0.4, H - 0.6

    def prof(t):
        t = min(max(t, 0), 1)
        if t < waist:
            u = (waist - t) / waist
            return max(0.5, (1 - u ** 2.4) ** 0.55)
        u = (t - waist) / (1 - waist)
        return max(0.18, (1 - u ** 2.4) ** 0.6)

    def reach(a, t):
        l = math.sin(2 * a + ph[0] + t * 3) * 0.5 + math.sin(3 * a + ph[1] - t * 5) * 0.35 + math.sin(t * 9 + ph[2]) * 0.3
        return rx * prof(t) * (1 + lump * l + lop * math.cos(a))

    def hold(e):
        c = T.axis(e[1]); d = e - c; a = math.atan2(d[2], d[0]); t = (e[1] - bot) / (ceil - bot)
        lim = reach(a, t) * 1.05; l = math.hypot(d[0], d[2]) + 1e-6
        k = 1 if l < lim else (lim + (l - lim) * 0.25) / l
        return np.array([c[0] + d[0] * k, min(max(e[1], bot - 0.1), ceil + 0.1), c[2] + d[2] * k])

    az = R.uniform(0, 6.28)
    nb = 22
    for i in range(nb):
        t = 0.04 + 0.9 * (i + R.uniform(0.1, 0.9)) / nb
        az += 2.4 + R.uniform(-0.4, 0.4)
        r = reach(az, t) * R.uniform(0.82, 1.02)
        y = bot + (ceil - bot) * t
        y0 = max(clear - 0.5, y - 0.5 - r * 0.55)
        if i % 3 == 0: T.new_lobe(T.axis(y + 0.2))
        e = T.axis(y) + hz(az, r)
        p = T.limb(T.axis(y0), e, max(0.025, T.rad(y0) * 0.45), 0.012, 2, (0, -0.04, 0), 5, 0.04)
        k = K.bough(along(p, 0.7), R.uniform(0.8, 1.2))
        fan(K, p, k, 6, 0.95 * (0.6 + 0.4 * prof(t)), 0.1, 1.0, 0.35, 0.3, hold)
    T.new_lobe(T.axis(H - 2.0))
    k = K.bough(T.axis(H - 1.4), 1.0)
    for j in range(7):
        a = j * 2.4
        st = T.axis(H - 2.4 + j * 0.18)
        K.shoot(st, st + hz(a, R.uniform(0.3, 0.9), R.uniform(0.5, 0.9)), k)
    T.C = T.axis(clear + ch * waist)
    T.ext = np.array([W, ch * 1.1, W])
    T.K, T.tint, T.fams, T.bark = K, tint, fams, 0.85
    T.size, T.flat, T.air = 1.55, 0.1, air * 0.6
    T.fill = 27.0 * full * opt.get('hopeafill', 1.0)
    T.under, T.spread = 0.1, 0.34
    return T


FORMS = [('rain', rain, [0, 1, 2, 3, 4]), ('hopea', hopea, [0, 1, 2, 3])]


def grow(form, v, opt):
    fn = {f: g for f, g, _ in FORMS}[form]
    R = np.random.default_rng(sum(map(ord, form)) * 31 + v * 7 + 1 + opt['seed'])
    T = fn(R, v, opt)
    H, W, clear, C0, ext, K = T.H, T.W, T.clear, T.C, T.ext, T.K
    ch = H - clear
    size = T.size * opt['card']
    area = (W * W + 2 * W * ch) / 3
    n = int(T.fill * opt['fill'] * area / size ** 2)
    air = T.air * opt['air']
    A = np.array([s[0] for s in K.shoots]); B = np.array([s[1] for s in K.shoots])
    sb = np.array([s[2] for s in K.shoots]); sw = np.array([s[3] for s in K.shoots])
    BC = np.array([b[0] for b in K.boughs]); BW = np.array([b[1] for b in K.boughs]); BL = np.array([b[2] for b in K.boughs])
    LC = np.array(T.lobes)
    # A few boughs stay thin, which opens the crown between the others.
    BW = BW * np.where(R.random(len(BW)) < 0.14 * air, 0.3, 1.0)
    wts = sw * BW[sb]
    # Candidates along the outer part of each shoot.
    m = n * 3
    pick = R.choice(len(A), m, p=wts / wts.sum())
    t = 0.35 + 0.75 * R.random(m) ** 0.7
    g = unit(B[pick] - A[pick])
    sp = size * T.spread * opt['spread']
    pos = A[pick] + (B[pick] - A[pick]) * t[:, None] + R.normal(0, sp, (m, 3)) * [1, 0.9 - 0.7 * T.flat, 1]
    # Foliage near the stem sits higher, which leaves the limbs in view.
    rr = np.hypot(pos[:, 0] - C0[0], pos[:, 2] - C0[2]) / (W * 0.5)
    floor = clear + size * 0.3 + ch * T.under * np.clip(1 - rr, 0, 1) ** 1.3 + R.uniform(0, 0.5, m)
    keep = pos[:, 1] > floor - 0.3
    pos[:, 1] = np.maximum(pos[:, 1], floor)
    # Narrow slits run through the crown, so sky shows from whichever side it is seen.
    X = pos - C0
    a0 = R.uniform(0, 3.14)
    for h in range(int(round(9 * air))):
        ga = a0 + h * 1.1 + R.normal(0, 0.2)
        sx = hz(ga + 1.5708)
        gy = clear + ch * R.uniform(0.15, 0.75)
        gu = max(W * R.uniform(0.08, 0.12), size * 0.5); gv = gu * R.uniform(0.6, 1.0)
        dd = np.hypot((X @ sx - R.uniform(-0.6, 0.6) * W * 0.4) / gu, (pos[:, 1] - gy) / gv)
        keep &= (dd > 1) | (R.random(m) < 0.08)
    idx = np.nonzero(keep)[0][:n]
    pos, pick, g = pos[idx], pick[idx], g[idx]
    n = len(pos)
    bi = sb[pick]; li = BL[bi]
    # Bring the tree to its nominal size by moving everything; cards keep their own size.
    lo, hi = pos.min(0), pos.max(0)
    kx = (W * 1.1 - size * 0.95) / ((hi[0] - lo[0] + hi[2] - lo[2]) / 2)
    fit = np.array([kx, (H * 1.03 - size * 0.5) / hi[1], kx])
    if np.abs(fit[:2] - 1).max() > 0.15: print(form, v, np.round(fit[:2], 2))
    fit = np.clip(fit, 0.72, 1.25)
    pos = pos * fit; C0 = C0 * fit; LC = LC * fit
    # Twigs that carry nothing are dropped.
    used = set(pick.tolist())
    dead = {s[4] for i, s in enumerate(K.shoots) if i not in used}
    T.wood = [(p * fit, r, rk, vv) for j, (p, r, rk, vv) in enumerate(T.wood) if r[0] > 0 and j not in dead]

    gc = max(size / 3.5, 0.35)
    lo = pos.min(0) - size * 2; dims = np.ceil((pos.max(0) + size * 2 - lo) / gc).astype(int)
    grid = np.zeros(dims)
    np.add.at(grid, tuple(((pos - lo) / gc).astype(int).T), 0.1 * (size / gc) ** 2)
    grid = ndi.gaussian_filter(grid, 0.9)
    dirs = unit(np.array([[math.cos(t) * math.cos(e), math.sin(e), math.sin(t) * math.cos(e)] for e in (0.1, 0.6, 1.2) for t in np.linspace(0, 6.28, 6, endpoint=False) + e]))

    def ao(p):
        acc = np.zeros(len(p))
        for dd in dirs:
            o = sum(ndi.map_coordinates(grid, ((p + dd * s * gc - lo) / gc - 0.5).T, order=1) for s in (1, 2, 3.3, 5, 7, 10))
            acc += np.exp(-o * 0.3)
        return acc / len(dirs)

    norm = lambda o, a=10, b=90: np.clip((o - np.percentile(o, a)) / (np.percentile(o, b) - np.percentile(o, a) + 1e-6), 0, 1)
    occ = norm(ao(pos))
    bc = np.zeros((len(BC), 3)); np.add.at(bc, bi, pos); bc /= np.maximum(np.bincount(bi, minlength=len(BC)), 1)[:, None]
    rel = pos - bc[bi]
    # Each tuft is lighter on top than beneath.
    lw = opt['layer']
    occ = norm((1 - lw) * occ + lw * np.clip(0.5 + rel[:, 1] / (size * 1.3), 0, 1), 8, 92)
    # The crown as a whole darkens toward its underside.
    hw = opt['high']
    y0, y1 = np.percentile(pos[:, 1], [5, 95])
    occ = norm((1 - hw) * occ + hw * np.clip((pos[:, 1] - y0) / (y1 - y0), 0, 1), 8, 92)
    out = unit((pos - C0) / ext)
    loc = unit(rel + [0, 0.15, 0])
    nrm = unit(out * 0.5 + unit(pos - LC[li]) * 0.25 + loc * opt['loc'] + UP * opt['up'] + R.normal(0, 0.08, (n, 3)))
    fams = opt.get(form + 'fam', T.fams)
    base = np.array(T.tint) * opt['gain'] * np.array(opt['hue']) * np.array(opt.get(form + 'hue', (1, 1, 1)))
    k, D = opt['vary'], opt['depth']
    tv = R.normal(0, 0.7, (len(LC), 2))[li] * 0.6 + R.normal(0, 0.7, (len(BC), 2))[bi] * 0.7 + R.normal(0, 0.5, (n, 2))
    tint = base * (1 + 0.13 * k * tv[:, :1]) * (1 + D * (occ[:, None] - 0.5)) * np.stack([1 + 0.07 * k * tv[:, 1], np.ones(n), 1 - 0.08 * k * tv[:, 1]], 1)
    tint = np.minimum(tint, 1.95)
    vis = opt['vis'][0] + (opt['vis'][1] - opt['vis'][0]) * occ
    col = np.concatenate([tint, vis[:, None]], 1)
    hd = np.arctan2(out[:, 2], out[:, 0]) + R.uniform(-1.4, 1.4, n)
    tilt = R.uniform(-0.1, 0.7, n) + T.flat * 0.2

    def frame(hd, tilt):
        f = np.stack([np.cos(hd) * np.cos(tilt), np.sin(tilt), np.sin(hd) * np.cos(tilt)], 1)
        s = unit(np.cross(UP, f)); return f, s, np.cross(f, s)
    _, sd, ax = frame(hd, tilt)
    gd = unit(g * 0.35 + nrm * 0.65)
    ox, oy = (gd * sd).sum(1), (gd * ax).sum(1) + 0.15
    flip = ox < 0
    cell = np.clip(np.abs(ANG[None] - np.arctan2(oy, np.abs(ox))[:, None]).argmin(1) + R.integers(-1, 2, n) * (R.random(n) < 0.5), 0, 3)
    row = np.array([ROWS.index(f) for f in fams])[R.integers(len(fams), size=n)]
    row[0] = ROWS.index(fams[0])
    sizes = size * R.uniform(0.78, 1.2, n)
    phase = R.random(len(BC))[bi]

    ph = R.uniform(0, 6.28, 2)
    levels = []
    for lod, (share, grow_) in enumerate(LODS):
        wm, lm = Mesh(), Mesh()
        # The finest level lays out limbs and boughs as the grown trees do, so near leaf clusters can follow them.
        sides = [(10, 8, 5, 3), (7, 5, 3, 0), (5, 4, 3, 0), (4, 3, 0, 0)][lod]
        for j, (pts, rad, rank, vv) in enumerate(T.wood):
            if not sides[rank] or (lod == 2 and rank == 2 and j % 2) or (lod == 1 and rank == 2 and j % 3 == 0): continue
            if lod == 0 and rank == 3 and j % 3: continue
            keep_ = np.arange(len(pts))
            if lod and len(pts) > 4:
                keep_ = np.unique(np.linspace(0, len(pts) - 1, [0, 5, 4, 3][lod]).round().astype(int))
            tube(wm, pts[keep_], rad[keep_], sides[rank], vv, H, 0.35 if rank == 0 else 0, 0.06 if rank == 0 and lod == 0 else 0)
        G = wm.done(); y = G[0][:, 1]
        mot = 1 + 0.15 * np.sin(y * 1.9 + ph[0] + G[0][:, 0] * 2.1) * np.sin(y * 0.8 + G[0][:, 2] * 2.7 + ph[1])
        foot = 0.65 + 0.35 * np.clip(y / 1.5, 0, 1)
        G[3][:, :3] = (np.array([1.0, 0.97, 0.95]) * T.bark * opt['bark'])[None] * (mot * foot)[:, None]
        G[3][:, 3] = np.clip(0.55 + ao(G[0]) * 0.5, 0.6, 0.95)
        c = int(n * share)
        tl = tilt[:c].copy(); s = sizes[:c] * grow_
        # The two coarsest levels also cast shadows, so some of their cards lean back to face the sun.
        if lod >= 2: tl[np.arange(c) % (5 - lod) == 0] = 1.1
        f, sd, ax = frame(hd[:c], tl)
        ctr = pos[:c] + (C0 - pos[:c]) * (grow_ - 1) * 0.2
        g3 = np.array([-1, 0, 1.0]) if lod == 0 else np.array([-1, 1.0]); kk = len(g3)
        U_, V_ = [x.ravel() for x in np.meshgrid(g3, g3)]
        bend = (0.12 - 0.1 * (U_ ** 2 + V_ ** 2)) if lod == 0 else np.zeros(4)
        off = sd[:, None] * U_[None, :, None] + ax[:, None] * V_[None, :, None]
        P = ctr[:, None] + (off * 0.5 + f[:, None] * bend[None, :, None]) * s[:, None, None]
        N = unit(nrm[:c, None] + off * 0.25 + UP * 0.1)
        uu = np.where(flip[:c, None], 0.5 - U_ * 0.5, 0.5 + U_ * 0.5)
        UV = np.stack([(cell[:c, None] + uu) / 4, 1 - (row[:c, None] + 0.5 - V_ * 0.5) / 4], 2)
        nv = kk * kk
        Wd = np.zeros((c, nv, 4)); Wd[..., 0] = np.clip(P[..., 1] / H, 0, 1); Wd[..., 1] = phase[:c, None]
        Wd[..., 2] = np.where((U_ == 0) & (V_ == 0), 0.3, 0.6); Wd[..., 3] = 0.55
        q = (np.arange(kk - 1)[:, None] * kk + np.arange(kk - 1)[None]).ravel()
        I = np.stack([q, q + 1, q + kk, q + 1, q + kk + 1, q + kk], 1).ravel()
        lm.add(P.reshape(-1, 3), N.reshape(-1, 3), UV.reshape(-1, 2), np.repeat(col[:c], nv, 0), Wd.reshape(-1, 4), (I[None] + np.arange(c)[:, None] * nv).ravel())
        levels.append((G, lm.done()))
    return levels, clear * fit[1]
