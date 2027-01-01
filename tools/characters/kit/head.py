"""Parametric heads: an SDF skull, jaw and neck fitted to one shared grid, with facial relief,
real eyeballs, wrapped eyelids, ears and painted skin."""
import numpy as np
from scipy.interpolate import LinearNDInterpolator, NearestNDInterpolator
from core import *

EY, EX, EF, ER = 1.592, 31.0, 68.5, 12.5   # eye line (m); eye centre and radius (head mm)
MY = -65.0
HS = 0.95e-3   # metres per head unit: crown to chin is about 1/7.7 of standing height


def to_game(L):
    return np.stack([L[..., 0] * HS, EY + L[..., 1] * HS, -L[..., 2] * HS], -1)


def to_loc(P):
    return np.stack([P[..., 0] / HS, (P[..., 1] - EY) / HS, -P[..., 2] / HS], -1)


DEFAULT = dict(fem=0.0, age=0.0, fat=0.0, jaw=1.0, cheek=1.0, chin=0.0, nose=1.0, nosew=1.0, bridge=1.0,
               lip=1.0, mouthw=1.0, eyeopen=1.0, crease=0.5, tilt=1.0, brow=1.0, browh=0.0, beard=0.0,
               width=1.0, seed=1, makeup=0.0, browcol='#2a211c', scalp='#2a2420', hairline=0.0, smile=0.6,
               asym=0.5, browtilt=0.0, eyew=1.0, length=1.0, noselen=0.0, tone=0.0, moustache=0.0)


def face(**kw):
    d = dict(DEFAULT); d.update(kw); return d


def skull(f):
    F = Field()
    G = lambda x, y, z: tuple(to_game(np.array([x, y, z], float)))
    M = lambda *r: tuple(v * HS for v in r)
    fem, fat, age = f['fem'], f['fat'], f['age']
    wd = f['width'] * (1 - 0.04 * fem)
    jw = f['jaw'] * (1 - 0.08 * fem) + 0.05 * fat
    ln = f['length']
    # y, half width, front, back, squareness
    rows = [(112, 4, -6, -14, 2.0), (108, 26, 22, -42, 2.0), (98, 47, 50, -70, 2.0), (82, 62, 70, -89, 2.1),
            (60, 71, 83, -101, 2.2), (35, 74, 89, -106, 2.3), (12, 73, 90, -104, 2.5), (-12, 71.5, 87, -98, 2.6),
            (-35, 67, 85, -86, 2.5), (-58, 61.5 * jw, 84, -60, 2.35), (-78, 54 * jw, 82, -38, 2.3),
            (-94, 43 * jw, 80, -16, 2.25), (-104, 32 * jw, 77, -6, 2.2), (-110, 21 * jw, 71, 6, 2.1), (-114, 9, 60, 16, 2.0)]
    tab = []
    for y, w, a, b, e in rows:
        c = (a + b) / 2 if y > 60 or y < -40 else 0.0
        yy = y * ln if y < -40 else y
        tab.append((EY + yy * HS, 0, -c * HS, w * wd * HS, (a - c) * HS, (c - b) * HS, e))
    F.loft(tab)
    F.ell(G(46 * jw * wd, -68, 2), M(8 + 3 * fat, 12, 16), 0.02, True)                      # jaw angle
    F.ell(G(0, -100 * ln, 70 + f['chin']), M(17 * (1 - 0.15 * fem), 10, 11), 0.014)
    F.ell(G(44 * wd, -26, 50), M(14 * f['cheek'], 17, 17), 0.03, True)                      # cheekbone
    if fat > 0.1 or age > 0.3:
        F.ell(G(38 * wd, -62 - 4 * age, 44), M(8 + 6 * fat, 18, 16), 0.03, True)
    nk = 1 - 0.14 * fem + 0.08 * fat
    neck = [(-30, 47 * nk, 47 * nk, -22), (-90, 50 * nk, 51 * nk, -17), (-125, 54 * nk, 54 * nk, -14), (-150, 66 * nk, 57 * nk, -13), (-175, 96, 62, -14), (-215, 120, 80, -14)]
    F.loft([(EY + y * HS, 0, -c * HS, w * HS, d * HS, d * HS, 2.0) for y, w, d, c in neck], (10 + 10 * fat) * HS)
    if fat > 0.5:
        F.ell(G(0, -110, 40), M(28, 10 * fat + 4, 24), 0.016)
    return F


def fitted_skull(f):
    """Skull sculpt rescaled to the surface head_grid actually produces, for hair and headwear."""
    F = skull(f)
    k = HS * 1e3
    z0 = 5 * HS
    fz = lambda z: z0 + (z - z0) * k
    # rays are near horizontal over the face and tilt up over the crown
    fy = lambda y: y - (1 - k) * np.clip((y - EY) / HS - 38, 0, None) * HS * 0.7
    for r in F.S:
        if r[0] == 0:
            r[4] *= k; r[5] = fy(r[5]); r[6] = fz(r[6]); r[7:10] *= k
        else:
            o = int(r[6]); ys = np.linspace(r[4], r[5], 128)
            T = F.T[o // 128]
            T[:, 0] *= k; T[:, 1] = fz(T[:, 1]); T[:, 2:5] *= k
            ny = fy(ys)
            F.T[o // 128] = np.stack([np.interp(np.linspace(ny[0], ny[-1], 128), ny, T[:, i]) for i in range(6)], 1)
            r[4], r[5] = ny[0], ny[-1]
    return F


def seg_d(x, y, pts):
    """Distance to a 2D polyline and the parameter along it."""
    pts = np.asarray(pts, float)
    best = np.full(np.shape(x), 1e9); par = np.zeros(np.shape(x))
    L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))]
    for i in range(len(pts) - 1):
        a, b = pts[i], pts[i + 1]; d = b - a
        t = np.clip(((x - a[0]) * d[0] + (y - a[1]) * d[1]) / (d @ d), 0, 1)
        dist = np.hypot(x - a[0] - t * d[0], y - a[1] - t * d[1])
        m = dist < best
        best = np.where(m, dist, best); par = np.where(m, (L[i] + t * (L[i + 1] - L[i])) / L[-1], par)
    return best, par


def smax(a, b, k):
    h = np.clip(0.5 + 0.5 * (a - b) / k, 0, 1)
    return mix(b, a, h) + k * h * (1 - h) * 0.5


def eye_shape(f):
    """Aperture half width, upper and lower heights (mm)."""
    fem, age = f['fem'], f['age']
    return 14.0 * f['eyew'], (5.0 + 0.5 * fem - 0.6 * age) * f['eyeopen'], (4.8 + 0.3 * fem + 0.2 * age) * f['eyeopen']


def aperture(f, t):
    """Points on the lid margin in eye-local (u outward, v up). t in 0..1 around, 0 = inner corner, upper lid first."""
    hw, up, lo = eye_shape(f)
    a = t * 2 * np.pi
    u = -np.cos(a)
    s = np.sin(a)
    # upper peak sits toward the nose, lower trough toward the temple
    upv = up * np.abs(s) ** 0.85 * (1 - 0.18 * u)
    lov = -lo * np.abs(s) ** 1.0 * (1 + 0.25 * u)
    v = np.where(s >= 0, upv, lov) + f['tilt'] * u * 1.2 - 0.3
    return u * hw, v


def lid_curves(f, u):
    hw, up, lo = eye_shape(f)
    q = np.clip(u / hw, -1, 1)
    s = np.sqrt(np.maximum(1 - q * q, 0))
    base = f['tilt'] * q * 1.2 - 0.3
    return base + up * s ** 1.0 * (1 - 0.15 * q), base - lo * s ** 1.2 * (1 + 0.2 * q)


def mouth_curves(f, x):
    """Upper lip top, stomion and lower lip bottom heights."""
    hw = 25.5 * f['mouthw'] * (1 - 0.05 * f['fem'])
    q = np.clip(np.abs(x) / hw, 0, 1.2)
    qc = np.minimum(q, 1)
    my = MY * (1 + (f['length'] - 1) * 0.8)
    line = my + f['smile'] * 2.0 * qc ** 2.2 - 1.5 * f['age'] * qc ** 3 - 0.5 * g(np.abs(x), 0, 3.5)
    lipk = f['lip'] * (1 + 0.15 * f['fem'] - 0.3 * f['age'])
    bow = 1 - 0.2 * g(np.abs(x), 0, 2.6) + 0.08 * g(np.abs(x), 5.5, 3)
    top = line + 6.2 * lipk * bow * np.maximum(1 - qc ** 2.0, 0) ** 1.0
    bot = line - 8.2 * lipk * np.maximum(1 - qc ** 2.2, 0) ** 1.0
    return top, line, bot, hw


def relief(f, x, y):
    """Forward displacement (mm) of the facial features."""
    ax = np.abs(x)
    fem, age, fat = f['fem'], f['age'], f['fat']
    d = np.zeros_like(x)
    # brow ridge and glabella
    br = (1 - 0.6 * fem) * 1.7
    d += br * g2(ax, y, 28, 17, 22, 9) + 0.8 * g2(ax, y, 0, 14, 11, 10)
    # orbit
    d -= (1.8 - 0.3 * fem + 0.8 * age) * g2(ax, y, 32, 3.0, 23, 18)
    d -= (0.9 + 0.5 * age) * g2(ax, y, 18, 1, 11, 12)
    # temples
    d -= (1.2 + 2.5 * age) * g2(ax, y, 62, 14, 12, 18)
    # cheekbones and the plane below them
    d += (1.6 + 0.6 * fem + 1.0 * fat) * g2(ax, y, 39, -28 - 4 * age, 21, 17)
    d += (1.6 + 0.8 * fem + 2.0 * fat - 1.2 * age) * g2(ax, y, 44, -52, 18, 20)
    # muzzle
    d += 4.0 * g2(ax, y, 0, -60, 40, 30)
    # nasolabial
    nl = 0.2 + 1.6 * age + 0.2 * fat
    dist, t = seg_d(ax, y, [(17, -36), (24, -48), (30, -62), (32, -78)])
    d -= nl * g(dist, 0, 5.5) * np.sin(np.pi * np.clip(t * 0.9 + 0.08, 0, 1))
    dist2, _ = seg_d(ax, y, [(24, -34), (32, -47), (37, -62)])
    d += nl * 0.9 * g(dist2, 0, 8)
    # philtrum
    d -= 0.5 * g2(ax, y, 0, -53, 3.5, 6)
    # lips
    top, line, bot, hw = mouth_curves(f, x)
    inw = ss(hw + 1, hw - 8, ax)
    lipk = f['lip'] * (1 - 0.4 * age)
    up = np.clip((y - line) / np.maximum(top - line, 0.5), -1, 3)
    lo = np.clip((line - y) / np.maximum(line - bot, 0.5), -1, 3)
    d += inw * lipk * 1.6 * g(up, 0.6, 1.0) * ss(-0.4, 0.6, up)
    d += inw * lipk * 1.9 * g(lo, 0.5, 0.9) * ss(-0.4, 0.6, lo) * (0.8 + 0.2 * g(ax, 7, 8))
    d -= 0.6 * g(y, line, 2.0) * ss(hw + 1.5, hw - 3, ax)
    d -= 0.7 * g2(ax, y, hw + 0.5, line, 4, 4.5)
    # mentolabial sulcus and chin
    d -= 0.7 * g2(ax, y, 0, -83, 16, 7)
    d += 1.5 * g2(ax, y, 0, -98, 17, 11)
    if age > 0:
        dist, t = seg_d(ax, y, [(hw + 1, MY - 2), (hw + 2, MY - 14), (hw - 1, MY - 28)])
        d -= 0.9 * age * g(dist, 0, 5.5) * (1 - t)
        d += 2.0 * age * g2(ax, y, 33, -14, 12, 4.5)
        d -= 1.5 * age * g2(ax, y, 30, -21, 14, 3.5)
        d += 1.2 * age * g2(ax, y, 38, -88, 12, 10)   # jowls
    return d


def nose_relief(f, x, y):
    """Forward relief of the nose (mm), built from smooth lobes so it melts into the brow and cheeks."""
    ax = np.abs(x)
    fem = f['fem']
    proj = f['nose'] * (1 - 0.1 * fem)
    nw = f['nosew']
    dy = f['noselen'] + 1.5 * f['age'] - 1.0 * fem
    y = y + dy * ss(10, -30, y)
    tipy = -33.0
    t = np.clip((16 - y) / (16 - tipy), 0, 1)
    ramp = (3.5 * f['bridge']) * ss(28, 4, y) + (13.0 * proj - 2.0 * f['bridge']) * (t * t * (2.2 - 1.2 * t))
    below = np.maximum(tipy - y, 0)
    hgt = ramp * np.exp(-(below / 8.5) ** 2)
    wid = (6.5 + 2.5 * t + 5.0 * ss(0, 22, y)) * nw
    dors = hgt * (0.6 * np.exp(-(ax / (wid * 1.05)) ** 2) + 0.4 * np.exp(-(ax / (wid * 1.9)) ** 2))
    tip = 2.0 * proj * g2(ax, y, 0, tipy - 0.5, 8.0 * nw, 7.0)
    ala = 5.0 * proj * g2(ax, y, 11.5 * nw, -38.0, 5.5 * nw, 5.2)
    n = dors + tip + ala * (1 - 0.5 * np.exp(-(ax / 8) ** 2))
    n -= 1.4 * g2(ax, y, 7.0 * nw, -43.5, 3.2, 2.2)
    n -= 0.5 * g2(ax, y, 18.0 * nw, -37, 3.5, 6)
    return n


def head_grid(f, H=400, W=480):
    sc = skull(f)
    # columns: angle from the back seam round through the front
    th = warp(W, lambda a: 1 + 3.2 * g(a, 0, 0.75), -np.pi, np.pi)
    # rows: a sweep parameter. Map to origin height and elevation.
    def path(s):
        # s 0 crown .. 1 bottom of neck
        T = [(0.0, 40, 89.0), (0.16, 36, 45), (0.28, 25, 12), (0.66, -70, -10), (0.78, -82, -24), (0.88, -112, -20), (1.0, -136, -14)]
        return table(T, s)
    s = warp(H, lambda s: 0.8 + 1.4 * ss(0.22, 0.32, s) * ss(0.85, 0.78, s))
    oy, el = path(s).T
    el = np.radians(el)
    O = np.stack([np.zeros(H), oy, np.full(H, -5.0)], 1)[:, None]
    D = np.stack([np.sin(th)[None] * np.cos(el)[:, None], np.broadcast_to(np.sin(el)[:, None], (H, W)),
                  np.cos(th)[None] * np.cos(el)[:, None]], -1)
    Og = to_game(np.broadcast_to(O, D.shape)); Dg = D * [1, 1, -1]
    r = sc.cast(Og, Dg, 0.3) * 1e3   # deliberate: the mesh sits 5% inside the sculpt (see fitted_skull)
    r = blur(r, 2.0, True)
    r = mix(r, blur(r, (6, 4), True), ss(0.7, 0.8, s)[:, None])
    L = O + D * r[..., None]
    return sc, L, th


def sculpt_face(f, L):
    x, y, z = L[..., 0], L[..., 1], L[..., 2]
    front = ss(20, 50, z) * ss(-122, -100, y) * ss(80, 50, y)
    # slight asymmetry
    xs = x + f['asym'] * 0.8 * np.sin(y / 40 + f['seed'])
    d = relief(f, xs, y) * front
    d = d + nose_relief(f, xs, y) * front
    out = L.copy(); out[..., 2] = z + blur(d, 1.5, True)
    return out


class FaceMap:
    """Lookup of the sculpted face depth at (x, y)."""
    def __init__(self, L):
        m = L[..., 2] > 30
        pts = L[m][::2]
        self.lin = LinearNDInterpolator(pts[:, :2], pts[:, 2])
        self.near = NearestNDInterpolator(pts[:, :2], pts[:, 2])

    def __call__(self, x, y):
        v = self.lin(x, y)
        bad = np.isnan(v)
        if bad.any():
            v[bad] = self.near(x[bad], y[bad])
        return v


SKIN = '#c29c84'


def skin_col(f, L):
    """Albedo and roughness of skin at head-local points. Shared by head, lids and ears."""
    x, y, z = L[..., 0], L[..., 1], L[..., 2]
    ax = np.abs(x)
    age, fem, mk, sd = f['age'], f['fem'], f['makeup'], f['seed']
    base = srgb(SKIN) * (1 + f['tone'] * np.array([0.0, 0.04, 0.02]))
    col = np.ones(L.shape) * base
    front = ss(15, 45, z)
    n1 = noise(L, 30, 3, sd); n2 = noise(L, 7, 3, sd + 1); n3 = noise(L, 1.6, 2, sd + 2)
    n4 = noise(L, 16, 3, sd + 11)
    col *= (1 + 0.08 * n1 + 0.06 * n2 + 0.045 * n3)[..., None]
    col *= 1 + n4[..., None] * np.array([0.02, -0.035, -0.03])
    # redness
    red = (0.9 * g2(ax, y, 40, -28, 18, 15) + 0.8 * g2(ax, y, 0, -35, 14, 12) + 0.5 * g2(ax, y, 0, -100, 18, 10)
           + 0.5 * g2(ax, y, 0, 40, 30, 15) * 0.5) * front
    red = np.clip(red * (0.8 + 0.4 * n1) + 0.25 * n2, 0, 1.3)
    col *= 1 + red[..., None] * np.array([0.04, -0.11, -0.09])
    # forehead slightly yellower
    col *= 1 + (g(y, 45, 20) * front)[..., None] * np.array([0.02, 0.01, -0.05])
    # periorbital darkening
    po = g2(ax, y, 30, -4, 17, 13) * front
    col *= 1 - po[..., None] * np.array([0.05, 0.08, 0.07]) * (1 + 0.8 * age)
    col *= 1 - (g2(ax, y, 26, -11, 11, 5) * front)[..., None] * 0.02
    # age spots and freckles
    if age > 0.2:
        c = cells(L.reshape(-1, 3), 9, sd).reshape(L.shape)
        spot = ss(0.35, 0.1, c[..., 0] + 0.15 * n2) * (c[..., 2] > 0.86) * age * ss(-60, -20, y) * np.clip(0.6 + n1, 0, 1)
        col *= 1 - spot[..., None] * np.array([0.15, 0.22, 0.28])
    c = cells(L.reshape(-1, 3), 23, sd + 7).reshape(L.shape)
    mole = ss(0.07, 0.04, c[..., 0]) * (c[..., 2] > 0.93)
    col *= 1 - mole[..., None] * 0.5
    # beard shadow
    if f['beard'] > 0:
        edge = -40 - 0.25 * np.maximum(ax - 20, 0) + 30 * ss(48, 62, ax) + 4 * n2
        bm = ss(edge + 6, edge - 6, y) * ss(-150, -125, y) * ss(-15, 5, z)
        bm = np.maximum(bm, g2(ax, y, 0, -52, 24, 7) * front)
        bm *= 1 - g2(ax, y, 30, -40, 14, 10)
        top, line, bot, hw = mouth_curves(f, x)
        bm *= 1 - ((y < top + 1) & (y > bot - 1) & (ax < hw)) * 1.0
        stub = np.clip(0.75 + 0.35 * noise(L, 1.2, 1, sd + 5), 0, 1.4)
        k = (f['beard'] * bm * stub)[..., None]
        col = col * (1 - 0.5 * k * np.array([1.0, 0.9, 0.8])) + srgb('#4a4440') * 0.15 * k
    # lips
    top, line, bot, hw = mouth_curves(f, x)
    lm = ss(top + 1.2, top - 1.2, y) * ss(bot - 1.4, bot + 1.2, y) * ss(hw + 0.5, hw - 2, ax) * front
    lipc = base * mix(np.array([0.84, 0.62, 0.62]), np.array([0.80, 0.40, 0.44]), mk)
    lipc = lipc * (1 + 0.08 * noise(L * [3, 0.5, 1], 3, 2, sd))[..., None]
    col = mix(col, lipc, (lm * (0.6 + 0.3 * mk) * (0.75 + 0.25 * ss(hw, hw * 0.4, ax)))[..., None])
    seam = g(y, line, 0.9) * ss(hw + 1.5, hw - 1, ax) * front
    col *= 1 - (0.32 + 0.2 * g(ax, hw - 3, 4))[..., None] * seam[..., None]
    # nostrils
    nos = g2(ax, y, 7.5 * f['nosew'], -43.8 - (f['noselen'] + 1.5 * age - 1.0 * fem), 3.6, 2.0) * front
    col *= 1 - 0.5 * np.clip(nos * 1.2, 0, 1)[..., None]
    # eyebrows
    bh = 17 + f['browh'] + 2.5 * fem
    pts = [(11, bh - 2), (22, bh + 0.5), (34, bh + 2 + 1.5 * fem), (44, bh + 1 + 2 * fem + f['browtilt']), (53, bh - 4 + f['browtilt'])]
    dist, t = seg_d(ax, y + 0.6 * (x > 0), pts)
    thick = (4.6 - 1.2 * fem) * f['brow'] * (1 - 0.6 * t ** 1.5)
    strands = noise(np.stack([ax * 0.35 + y * 0.5, y * 1.6 - ax * 0.5 * (1 - t), z * 0.2], -1), 1.3, 2, sd + 9)
    bm = ss(thick + 1.2, thick - 1.5, dist + 1.3 * strands) * ss(0.0, 0.18, t + 0.05 * strands) * front
    dens = np.clip(0.78 + 0.3 * strands, 0, 1) * (0.95 - 0.3 * age * (1 - fem))
    col = mix(col, srgb(f['browcol']) * (1 + 0.3 * strands)[..., None], (bm * dens)[..., None])
    rough = 0.66 + 0.08 * n2 + 0.06 * n3 + 0.04 * n4 - 0.10 * g2(ax, y, 0, -25, 12, 22) * front - 0.08 * g(y, 40, 15) * front * ss(40, 10, ax)
    rough = mix(rough, 0.48 - 0.06 * mk, lm)
    rough = mix(rough, 0.7, bm)
    return col, rough


def hairline_y(f, th):
    """Height of the hairline (mm) against angle from the front."""
    a = np.abs(th)
    rec = f['hairline']
    return table([(0, 62 + 8 * rec), (0.45, 60 + 18 * rec), (0.8, 48 + 12 * rec), (1.1, 26), (1.25, 2 + 8 * f['fem']),
                  (1.38, 22), (1.75, 24), (2.05, -20), (2.5, -55), (3.15, -62)], a)[..., 0]


def eyeball_z(u, v, r=ER):
    return EF + np.sqrt(np.maximum(r * r - u * u - v * v, 0))


def globe(u, v, r):
    """Depth of a sphere-like shell around the eye that keeps falling off past its radius."""
    q = np.hypot(u, v)
    lim = r * 0.8
    qq = np.minimum(q, lim)
    return EF + np.sqrt(r * r - qq * qq) - np.maximum(q - lim, 0) * 1.2


def margin_z(u, v):
    """Depth of the lid margin: on the globe, carried smoothly out to the canthi."""
    q2 = (u * 0.8) ** 2 + v ** 2
    r = ER + 0.8
    return EF + np.sqrt(np.maximum(r * r - q2, 0) + 6.0) - 0.6


def lid_surface(f, u, v, zf, fm, side):
    """Face depth with eyelids wrapped over the globe."""
    hw = eye_shape(f)[0]
    up, lo = lid_curves(f, u)
    du = np.maximum(v - up, 0); dl = np.maximum(lo - v, 0)
    uc = np.clip(u, -hw, hw)
    upper = v > (up + lo) / 2
    out = np.hypot(u - uc, du + dl)
    # beyond the globe the canthi follow the face more closely
    lim = mix(-3.0, -1.0, ss(4, 12, np.abs(uc)))
    taper = ss(hw + 2, hw - 9, np.abs(u))
    o_up = taper * np.maximum(margin_z(uc, up) - fm(side * (EX + uc), up), lim)
    o_lo = taper * np.maximum(margin_z(uc, lo) - 0.6 - fm(side * (EX + uc), lo), lim)
    # outside the canthi both margins meet; blend so no step runs across the face
    wsel = ss(-3, 3, v - (up + lo) / 2)
    wsel = np.where(np.abs(u) < hw - 2, upper * 1.0, mix(upper * 1.0, wsel, ss(hw - 2, hw + 1, np.abs(u))))
    off = mix(o_lo, o_up, wsel)
    cr = f['crease']
    mid = ss(hw + 2, hw - 7, np.abs(u))
    det = np.where(upper, -0.4 * cr * g(du, 4.5, 2.2) * mid + (0.3 + 0.3 * (1 - cr) + 0.5 * f['age']) * g(du, 10, 5) * mid,
                   0.2 * g(dl, 3, 3) * mid)
    z = zf + off * np.exp(-(out / mix(14.0, 15.0, ss(-4, 4, v))) ** 2) + det
    return smax(z, globe(u, v, ER + 0.6) - 6 * ss(9, 14, np.abs(u)), 2.5)


def make_eye(f, side):
    nr, nc = 48, 64
    pol = np.linspace(0.01, 1.9, nr)[:, None]
    az = np.linspace(0, 2 * np.pi, nc)[None]
    r = ER + 0.8 * ss(0.5, 0.0, pol)
    u = r * np.sin(pol) * np.cos(az); v = r * np.sin(pol) * np.sin(az); z = EF + r * np.cos(pol) * np.ones_like(az)
    L = np.stack([side * EX + u, v, z], -1)
    p = Patch(to_game(L), closed=True, inside=to_game(np.array([side * EX, 0, EF])), mat='eye', tint='none',
              w=rigid('head'), res=(6, 14), rough=0.15)
    rad = np.where(pol > 1.57, 20, ER * np.sin(pol) * np.ones_like(az))
    fib = noise(np.stack([np.cos(az) * 6 + 0 * rad, np.sin(az) * 6 + 0 * rad, rad * 0.3], -1), 1.5, 2, 3)
    iris = srgb(f.get('iris', '#54392a')) * (1 + 0.4 * fib)[..., None] * (0.8 + 0.4 * g(rad, 4.0, 1.3))[..., None]
    iris *= (1 - 0.5 * g(rad, 6.3, 0.6))[..., None]
    scl = srgb('#ab9c90') * np.ones_like(iris)
    scl = mix(scl, srgb('#8e6a5c'), ss(7.0, 13, rad)[..., None] * 0.6)
    col = mix(iris, scl, ss(6.2, 6.9, rad)[..., None])
    col = mix(col, srgb('#0c0a0a'), ss(2.5, 2.0, rad)[..., None])
    up, lo = lid_curves(f, side * u)
    p.ao = np.clip(0.5 + 0.5 * ss(0.0, 3.5, up - v), 0, 1) * (0.7 + 0.3 * ss(-0.5, 2.0, v - lo)) * (1 - 0.3 * ss(8, 14, np.abs(u)))
    p.col = col * (0.75 + 0.25 * p.ao)[..., None]
    p.lod = (1, 0.7, 0.5); p.maxlod = 1
    return p


def make_ear(f, side, hx):
    """Ear as a cupped shell with a rolled helix, antihelix ridge and deep concha; hx is the half width of the skull."""
    nr, nc = 56, 64
    a = np.linspace(0, 2 * np.pi, nc)[None]
    s = np.linspace(0, 1, nr)[:, None]
    k = 0.92 + 0.06 * f['age'] - 0.05 * f['fem']
    ey, ez = np.cos(a), np.sin(a)          # ez>0 toward the back
    oy = ey * 30 * k
    oz = ez * np.where(ez > 0, 18, 12) * (1 - 0.35 * ss(0.2, -1, ey)) * k + ey * 5
    rad = table([(0, 0.5), (0.2, 1.0), (0.28, 0.99), (0.36, 0.88), (0.45, 0.8), (0.55, 0.68), (0.7, 0.5), (0.85, 0.3), (1, 0.02)], s)[..., 0]
    h = table([(0, -6), (0.2, 6), (0.28, 10), (0.36, 9.5), (0.45, 6.5), (0.55, 9), (0.7, 5.5), (0.85, 2.5), (1, 2)], s)[..., 0]
    back = 0.5 + 0.5 * ez
    lobe = ss(-0.5, -0.9, ey) * (s > 0.2)
    h = mix(h, 6.0 + 0 * h, lobe)
    # tragus in front of the concha
    h = h + 3 * g(ez, -1, 0.5) * g(ey, -0.15, 0.45) * g(s, 0.62, 0.14)
    X = hx - 9 + (7 + h * (0.35 + 0.4 * back) + 3.5 * back * rad) * ss(0, 0.2, s)
    L = np.stack([side * X, -12 + oy * rad, -12 - oz * rad - 4 * (1 - rad)], -1)
    p = Patch(to_game(L), closed=True, inside=to_game(np.array([side * (hx - 20), -12, -14])), mat='skin', tint='skin',
              w=rigid('head'), res=(10, 16))
    p.col, p.rough = skin_col(f, L)
    p.col *= np.array([1.0, 0.92, 0.9])
    cav = ss(0.6, 0.95, s) * (1 - lobe) + 0.5 * g(s, 0.45, 0.05) * (1 - lobe)
    p.col *= (1 - 0.22 * np.clip(cav, 0, 1))[..., None]
    p.ao = np.clip(1 - 0.6 * cav - 0.35 * ss(0.18, 0, s), 0, 1) * np.ones_like(X)
    p.lod = (1, 0.6, 0.35)
    return p


def build_head(f, H=440, W=520, scalp=True, ears=True, torso=None):
    sc, L, th = head_grid(f, H, W)
    L = sculpt_face(f, L)
    if torso is not None:
        # carry the neck down onto the upper chest so there is no seam
        Pg = to_game(L)
        n = 40
        last = Pg[-1]
        C0 = np.array([0, 1.40, 0.01])
        d0 = norm(last - C0)
        d1 = norm(d0 * [1, 0, 1] + [0, -0.7, 0])
        ext = []
        for k in np.linspace(0, 1, n + 1)[1:]:
            d = norm(mix(d0, d1, k))
            r = torso.cast(C0 + 0 * d, d, 0.3)
            r = r + 0.003 - 0.012 * ss(0.7, 0.95, np.abs(d[:, 0])) * ss(0.45, 0.9, k) - 0.015 * ss(0.0, 0.6, d[:, 2]) * ss(0.45, 0.8, k)
            ext.append(mix(last, C0 + d * r[:, None], ss(0, 0.25, k)))
        ext = np.array(ext)
        L = np.concatenate([L, to_loc(ext)])
        sm = blur(L[-n - 30:], (8, 3), True)
        L[-n - 30:] = mix(L[-n - 30:], sm, ss(0, 15, np.arange(n + 30))[:, None, None])
    fm = FaceMap(L)
    hw = eye_shape(f)[0]
    # Split the grid at the eye line so one row rides each lid margin.
    c0 = int(np.argmin(np.abs(L[H // 2, :, 0] - EX) + (L[H // 2, :, 2] < 0) * 1e3))
    r0 = int(np.argmin(np.abs(L[:, c0, 1])))
    gap = 6
    ra, rb = r0 - gap // 2, r0 + gap // 2
    idx = np.arange(len(L))
    x, y, z = L[..., 0].copy(), L[..., 1].copy(), L[..., 2].copy()
    side_row = np.where(idx < r0, 1.0, -1.0)[:, None]
    inner = ((idx > ra) & (idx < rb))[:, None] * 1.0
    u = np.abs(x) - EX
    up, lo = lid_curves(f, u)
    ya, yb = L[ra, :, 1][None], L[rb, :, 1][None]
    reach = 20.0
    wgt = ss(hw + 6, hw - 1, np.abs(u)) * (z > 40)
    # keep a sliver between the margins at the canthi; elsewhere spread the same rows out evenly
    mid = (up + lo) / 2
    tu, tl = np.maximum(up, mid + 0.6), np.minimum(lo, mid - 0.6)
    sp = 5.0
    tu, tl = mix(ya + sp, tu, wgt), mix(yb - sp, tl, wgt)
    fu = np.clip(1 - (y - ya) / reach, 0, 1); fl = np.clip(1 - (yb - y) / reach, 0, 1)
    t_in = ((idx - ra) / gap)[:, None]
    yn = np.where(idx[:, None] <= ra, y + (tu - ya) * fu, np.where(idx[:, None] >= rb, y + (tl - yb) * fl, mix(tu, tl, t_in)))
    # resample the grid along each column at the new heights
    band = np.where(np.abs(yn - y).max(1) > 1e-9)[0]
    sl = slice(band[0] - 2, band[-1] + 3)
    for j in range(W):
        col = np.maximum.accumulate(-y[sl, j])
        x[sl, j] = np.interp(-yn[sl, j], col, L[sl, j, 0]); z[sl, j] = np.interp(-yn[sl, j], col, L[sl, j, 2])
    y = yn
    u = np.abs(x) - EX
    up, lo = lid_curves(f, u)
    near = (np.abs(u) < 30) & (np.abs(y) < 25) & (z > 40)
    zl = z.copy()
    zl[near] = lid_surface(f, u[near], y[near], z[near], fm, np.sign(x[near]))
    # fade the lid field out at its border
    fade = ss(1.0, 0.5, np.hypot(u / 30, y / 25)) * ss(8, 15, np.abs(x))
    dz = (zl - z) * fade
    dz = mix(blur(dz, (6, 4), True), blur(dz, 1.2, True), ss(hw, hw - 6, np.abs(u)) * ss(9, 4, np.abs(y)))
    z = z + dz
    Ls = np.stack([x, y, z], -1)
    # inner rows tuck behind the globe
    open_ = ss(hw, hw - 2.5, np.abs(u)) * (z > 40)
    tuck = inner * open_
    zi = mix(z, np.minimum(z - 1.5, globe(u, y, ER - 1.0)), tuck)
    Lr = np.stack([x, y, zi], -1)

    p = Patch(to_game(Lr), closed=True, inside=(0, 1.58, 0), mat='skin', tint='skin', w=head_w, res=(60, 72))
    p.rows = [ra, r0, rb]
    Ns = norm(blur(grid_normals(to_game(Ls), True, p.flip), (4, 3), True))
    p.N = Ns
    p.Pb = to_game(Ls)
    p.col, p.rough = skin_col(f, Ls)
    ax = np.abs(x); front = ss(30, 50, z)
    bump = 0.00005 * noise(Ls, 1.6, 2, f['seed'] + 3) + 0.00004 * noise(Ls, 4, 2, f['seed'] + 4)
    age = f['age']
    if age > 0.1:
        wob = 2.5 * noise(Ls, 25, 2, f['seed'])
        fh = g(y, 42, 14) * ss(50, 25, ax) * front
        wr = fh * g(((y + wob) % 9) - 4.5, 0, 0.9) + g(ax, 5, 1.2) * g(y, 14, 7) * front
        ang = np.arctan2(y, ax - 44); rr = np.hypot(ax - 44, y)
        wr = wr + 0.6 * g(rr, 12, 5) * (np.abs(ang) < 0.8) * g(np.sin(ang * 7 + wob), 0, 0.35) * front
        wr = wr * np.clip(0.5 + noise(Ls, 12, 2, 21), 0, 1)
        bump = bump - 0.0004 * age * wr
        p.col *= (1 - 0.10 * age * wr)[..., None]
        # creases on the neck and shading in the deeper folds
        nk = g(y, -128, 10) * ss(45, 15, ax) * ss(-10, 10, z) * g(((y + wob + 0.01 * ax ** 2) % 11) - 5.5, 0, 1.2)
        p.col *= (1 - 0.16 * age * nk)[..., None]
        bump = bump - 0.0004 * age * nk
        dist, t = seg_d(ax, y, [(17, -36), (24, -48), (30, -62), (32, -78)])
        p.col *= (1 - 0.10 * age * g(dist, 0, 4) * np.sin(np.pi * t) * front)[..., None]
        p.col *= (1 - 0.13 * age * g2(ax, y, 30, -20, 13, 3) * front)[..., None]
    p.bump = bump * (1 - tuck)
    vol = sc.volume((-0.14, 1.38, -0.16), (0.14, 1.75, 0.16), 0.004)
    ao = ao_from(to_game(Ls), Ns, vol, 0.08, 6, 20)
    cav = z - blur(z, 8, True)
    ao = ao * np.clip(1 + 0.01 * np.minimum(cav, 0) * front, 0.93, 1)
    p.ao = (0.5 + 0.5 * ao) * (1 - 0.2 * ss(-170, -220, y))
    # lash lines
    du, dl = y - up, lo - y
    span = ss(hw + 1.5, hw - 1, u) * ss(-hw, -hw + 5, u) * (z > 40)
    mk = f['makeup']
    lash = g(du, 0.5, 0.9 + 0.6 * mk) * (side_row > 0) * span
    p.paint(srgb('#1a1412'), np.clip(lash * 1.4, 0, 1) * (0.8 + 0.2 * mk))
    p.paint(srgb('#5a4038'), g(dl, 0.3, 0.6) * (side_row < 0) * span * 0.25)
    p.paint(srgb('#6a4a40'), g(du, 4.0, 1.2) * span * 0.35 * f['crease'])
    p.paint(srgb('#7a5048'), g(du, 3, 4) * span * 0.25 * mk)
    p.ao = p.ao * (1 - 0.12 * g(np.abs(du), 2, 6) * span * (side_row > 0))
    # tucked strip: dark above, caruncle and wet line below; reads as an eye at mid level
    p.paint(srgb('#4a3630'), tuck)
    p.paint(srgb('#8a6458'), g2(u, y, -hw + 0.5, -1.2, 2.0, 1.6) * (z > 40) * 0.5)
    if scalp:
        hl = hairline_y(f, th)[None] + 2 * noise(Ls, 12, 2, 4)
        m = ss(hl - 12, hl + 10, y + 2.5 * noise(Ls * [2, 0.5, 2], 3, 2, 8))
        p.paint(srgb(f['scalp']), m * (0.75 - 0.25 * ss(-20, -60, y)))
        p.rough = mix(p.rough, 0.7, m)
    p.lod = (1, 0.47, 0.2)
    parts = [p, make_eye(f, 1), make_eye(f, -1)]
    if ears:
        m = (np.abs(y + 12) < 5) & (np.abs(z + 10) < 6)
        parts += both(make_ear(f, 1, float(np.abs(x[m]).max())))
    return parts, sc
