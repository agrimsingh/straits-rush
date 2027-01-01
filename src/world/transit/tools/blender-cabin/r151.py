"""The R151 saloon, built from the dimensions in kit/stock.ts and kit/train-shell.ts.

The core is modelled with the cab end toward +z; cars in the front half of the train turn it round.
Modules:
  core    four doorways and three seating bays, |z| < CUT
  perch   the perch beside the shortened bench in the -z bay, with the wall it shades
  chair   the wheelchair bay that replaces it in the two middle cars
  end     gangway end at +z
  cab     bulkhead of the driver's cab at +z
  leaf0, leaf1  inner faces of the two door leaves
"""
import collections
import math
import random
import numpy as np
from geo import Mesh, V, norm, lerp, smooth, spline, fillet, rrect, offset2, area2, arclen, Chart, triangulate
from materials import art_uv, art_aspect, TREAD, PAINT, FLOOR, BRUSH, RUBBER, LAMP, VENT, SCREEN, PERF, SEAT as SEATK
from model import side, wall, flat, across, extrude_y, arch
import stock
from pack import flatten, reduce, pack
from stock import Stock, LEAVES, LEAF_GLASS, windows

# finishes added for this stock
GRIPK, GLAZE, LIT = 14, 15, 16

DOORS = [-8.55, -2.85, 2.85, 8.55]
BAYS = [-5.7, 0.0, 5.7]
DW, DH = 0.75, 1.95
CUT = 9.3
WX = 1.465
PX = 1.43           # pillar face
PW = 0.30           # pillar width
CAV = 1.495
GX = 1.55
WY0, WY1, WH = 0.97, 1.86, 1.29
CY = 2.28
END = 11.15
CABF = 10.35
KICK = 0.15
PITCH = 0.47
LX, LY, LW = 0.93, 2.252, 0.095
LAMP_PITCH, LAMP_LEN = 1.425, 1.30
RX, RY = 0.76, 2.04
MRY = 2.02
HUNG = (-4.1, 4.1)
# centre poles stand in the middle of the seating bays, leaving the doorways clear
POLES = BAYS
SHORT = 5           # seats on the benches beside a perch

# A flat soffit over the doors turns up into the long slope that carries the displays.
COVE = fillet([(WX, DH), (1.415, DH), (1.075, 2.245), (1.045, 2.252)], [0, 0.05, 0.03, 0], 4)
SLOPE_A, SLOPE_B = np.array([1.415, DH]), np.array([1.075, 2.245])
UP = norm(SLOPE_B - SLOPE_A)
IN = np.array([-UP[1], UP[0]])


def slope(t):
    return lerp(SLOPE_A, SLOPE_B, t)


def slope_frame(m, z, t, lift=0.0):
    p = slope(t) + IN * lift
    return m.frame(V(p[0], p[1], z), (0, 0, 1), (UP[0], UP[1], 0), (IN[0], IN[1], 0))


def face(m, s, x, y, z):
    """Frame on wall s in true coordinates: x to the viewer's right, y up, z into the car."""
    return m.frame((s * x, y, z), (0, 0, s), (0, 1, 0), (-s, 0, 0))


def front(m, x, y, z):
    """Frame on a bulkhead at +z, facing back into the car."""
    return m.frame((x, y, z), (-1, 0, 0), (0, 1, 0), (0, 0, -1))


class Builder:
    def __init__(self, seed=151):
        self.m = Mesh()
        self.rng = random.Random(seed)
        self.lamps = []
        self.glass = []
        self.seats = []

    def vary(self):
        self.m.var = self.rng.random()

    def art(self, name, c, R, U, h, mat='decal', w=None, slot=0, lift=0.002):
        w = w or h * art_aspect(name)
        pt = self.m.decal(mat, c, R, U, w, h, uv=art_uv(name), lift=lift)
        pt.slot = slot
        return pt

    def here(self, name, x, y, z, h, **kw):
        """Artwork in the current frame."""
        return self.art(name, (x, y, z), (1, 0, 0), (0, 1, 0), h, **kw)

    def side_art(self, s, name, x, y, z, h, **kw):
        return self.art(name, (s * x, y, z), (0, 0, s), (0, 1, 0), h, **kw)

    def slope_art(self, s, name, z, t, h, lift=0.003, **kw):
        p = slope(t)
        return self.art(name, (s * p[0], p[1], z), (0, 0, s), (s * UP[0], UP[1], 0), h, lift=lift, **kw)

    def sit(self, s, z):
        self.seats.append([s * 1.2, round(z, 3), s * math.pi / 2, 1])

    def stand(self, x, z, h):
        self.seats.append([round(x, 3), round(z, 3), round(h, 4), 0])


def small(m, on=True):
    m.far = False if on else None


def collar(m, c, axis, r=0.03, seg=8, mat='steel'):
    small(m)
    m.lathe(mat, c, axis, [(r, 0), (r * 0.92, 0.008), (r * 0.55, 0.02)], seg)
    small(m, False)


def circle(r, n=12, rx=None):
    a = np.linspace(0, 2 * math.pi, n, endpoint=False)
    return np.c_[np.cos(a) * (rx or r), np.sin(a) * r]


# ------------------------------------------------------------------ shell

def floor(b, z0, z1, x0=-WX, x1=WX, **kw):
    kw.setdefault('density', 1.1)
    flat(b.m, 'floor', 0, x0, x1, z0, z1, **kw)


def lamp(b, s, a, c):
    """One diffuser in its frame. Works in the +x frame."""
    m = b.m
    xs = np.linspace(-LW, LW, 4)
    m.sweep('lamp', [(LX + x, LY + 0.004 * (x / LW) ** 2) for x in xs], a, c, (0, -1, 0), mode='vert')
    b.lamps.append(((s * LX, LY - 0.012, (a + c) / 2), (LW, (c - a) / 2), 0.75))


def lamp_runs(z0, z1):
    out = []
    for k in range(-9, 9):
        zc = (k + 0.5) * LAMP_PITCH
        a, c = max(zc - LAMP_LEN / 2, z0 + 0.04), min(zc + LAMP_LEN / 2, z1 - 0.04)
        if c - a > 0.35: out.append((a, c))
    return out


def ceiling(b, z0, z1):
    m = b.m
    runs = lamp_runs(z0, z1)
    for s in (-1, 1):
        side(m, s)
        b.vary()
        m.sweep('ceil', COVE, z0, z1, (-1, -1, 0), soft=0.3, share=True)
        # lamp channel with raised lips
        o, i = LX + LW + 0.008, LX - LW - 0.008
        m.sweep('trim', [(1.045, 2.252), (o + 0.006, 2.244), (o, 2.246), (o, 2.27)], z0, z1, lambda p: (LX - p[0], -0.08, 0), soft=0.5, density=0.4)
        m.sweep('trim', [(i, 2.27), (i, 2.246), (i - 0.006, 2.244), (i - 0.014, 2.256)], z0, z1, lambda p: (LX - p[0], -0.08, 0), soft=0.5, density=0.4)
        flat(m, 'trim', 2.27, i, o, z0, z1, -1, density=0.2)
        for a, c in runs:
            lamp(b, s, a, c)
            for z in (a - 0.012, c + 0.012):
                small(m); m.box('alu', (i, 2.247, z - 0.012), (o, 2.27, z + 0.012), 0, skip='YxX'); small(m, False)
        m.sweep('ceil', [(i - 0.014, 2.256), (0.665, 2.272)], z0, z1, (0, -1, 0))
        # twin-slot diffuser
        m.sweep('alu', [(0.665, 2.272), (0.66, 2.262), (0.648, 2.262), (0.645, 2.31)], z0, z1, lambda p: (0.6 - p[0], -0.1, 0), density=0.4)
        m.sweep('alu', [(0.555, 2.31), (0.552, 2.262), (0.54, 2.262), (0.535, CY)], z0, z1, lambda p: (0.6 - p[0], -0.1, 0), density=0.4)
        flat(m, 'duct', 2.31, 0.555, 0.645, z0, z1, -1, density=0.2)
        n = max(1, int((z1 - z0) / 2.5))
        m.sweep('vent', [(0.585, 2.30), (0.59, 2.268), (0.61, 2.268), (0.615, 2.30)], z0, z1, lambda p: (p[0] - 0.6, -0.05, 0), mode='vert', n=n)
        m.pop()
    b.vary()
    flat(m, 'ceil', CY, -0.535, 0.535, z0, z1, -1)


def return_vent(b, x, z, w=0.34, l=0.5):
    """Perforated return-air panel set into the centre ceiling."""
    m = b.m
    m.frame((x, CY, z), (1, 0, 0), (0, 0, 1), (0, -1, 0))
    o, i = rrect(-w / 2 - 0.02, -l / 2 - 0.02, w / 2 + 0.02, l / 2 + 0.02, 0.03, 2), rrect(-w / 2, -l / 2, w / 2, l / 2, 0.015, 2)
    mp = lambda d: (lambda q: np.c_[q, np.full(len(q), d)])
    m.band('trim', mp(0)(o), mp(0.008)(offset2(o, 0.006)), lambda G: np.stack([G[..., 0], G[..., 1], np.full(G.shape[:2], 0.3)], -1), mode='vert')
    m.ring('trim', offset2(o, 0.006), i, mp(0.008), (0, 0, 1), mode='vert')
    m.band('trim', mp(0.008)(i), mp(0.002)(i), lambda G: np.stack([-G[..., 0], -G[..., 1], np.full(G.shape[:2], 0.1)], -1), mode='vert')
    m.poly('grille', i, mp(0.002), (0, 0, 1), mode='vert')
    m.pop()


def kick(m, z0, z1, x=WX):
    m.sweep('brush', [(x - 0.006, 0), (x - 0.006, KICK), (x, KICK + 0.006)], z0, z1, (-1, 0.3, 0), soft=0.5, density=0.7)


def pillar(b, z, d):
    """Rounded door pillar on +x with a grab bar in a tall recess. z is the door edge; d points away."""
    m = b.m
    b.vary()
    P = lambda x, o: (x, z + d * o)
    R = 0.06
    arc = [P(PX + R - R * math.sin(a), R - R * math.cos(a)) for a in np.linspace(0, math.pi / 2, 5)]
    hint = lambda p: (p[0] - PX - 0.25, 0, p[2] - (z + d * 0.25))
    full = np.array([P(CAV, 0)] + arc + [P(PX, PW)])
    extrude_y(m, 'brush', full, 0, KICK, hint, density=0.7)
    extrude_y(m, 'wall', np.array([P(CAV, 0)] + arc), KICK, DH, hint)
    # a tapered recess cut into the face, widest at the top
    za, zb = sorted((z + d * R, z + d * PW))
    ch = Chart(zb - za, DH - KICK, 1.2, lo=(za, KICK))
    y0, y1, o = 0.60, 1.60, 0.118
    ys = np.linspace(y0, y1, 11)
    t = (ys - y0) / (y1 - y0)
    half = (0.03 + 0.014 * t) * np.sqrt(np.clip(1 - (np.abs(2 * t - 1) ** 8), 0.1, 1))
    half[0] = half[-1] = 0.012
    zc = z + d * o
    A, B = zc - half, zc + half
    mp = lambda x: (lambda q: np.c_[np.full(len(q), x), q[:, 1], q[:, 0]])
    wall(m, 'wall', PX, za, zb, KICK, y0, chart=ch); wall(m, 'wall', PX, za, zb, y1, DH, chart=ch)
    for edge, out in ((A, za), (B, zb)):
        m.ring('wall', np.c_[np.full(len(ys), out), ys], np.c_[edge, ys], mp(PX), (-1, 0, 0), closed=False, chart=ch, share=True)
    deep = 0.05 * np.clip(np.minimum(t, 1 - t) * 9, 0.0, 1)
    sec = [(-1, 0), (-0.8, 0.75), (-0.45, 1), (0.45, 1), (0.8, 0.75), (1, 0)]
    G = np.array([[(PX + deep[i] * q, ys[i], zc + u * half[i]) for u, q in sec] for i in range(len(ys))])
    uv = np.stack(np.meshgrid(ys - y0, np.linspace(0, 0.16, len(sec)), indexing='ij'), -1)
    m.grid('wall', G, lambda G: np.stack([np.full(G.shape[:2], -1.0), np.zeros(G.shape[:2]), (zc - G[..., 2]) * 12], -1), uv=uv, density=2.5)
    bx, ex = PX + 0.012, PX + 0.05
    m.rod('steel', [(ex, y0 + 0.07, zc), (bx, y0 + 0.13, zc), (bx, y1 - 0.13, zc), (ex, y1 - 0.07, zc)], 0.015, 0.05, 8, 3)
    # chamfer back to the lining
    step = np.array([P(PX, PW), P(PX + 0.008, PW + 0.02), P(WX, PW + 0.06)])
    h2 = lambda p: (-1, 0, d)
    extrude_y(m, 'brush', step, 0, KICK, h2, mode='vert')
    extrude_y(m, 'wall', step, KICK, DH, h2, mode='vert')
    deep = z + d * 0.78
    small(m)
    m.quad('rubber', (CAV - 0.012, 0, z), (CAV - 0.012, 0, deep), (CAV - 0.012, DH, deep), (CAV - 0.012, DH, z), (1, 0, 0), mode='vert')
    across(m, 'rubber', deep, CAV - 0.012, 1.56, 0, DH, -d, mode='vert')
    small(m, False)
    m.quad('rubber', (1.56, 0, z), (1.56, 0, deep), (1.56, DH, deep), (1.56, DH, z), (-1, 0, 0), mode='vert')
    m.box('rubber', (CAV - 0.014, 0, z), (CAV + 0.004, DH, z - d * 0.012), 0, skip='yYX')


BAY_HALF = 2.1 - PW - 0.06
UNIT = PW + 0.135   # intercom, from the door edge


def window(b, zc):
    """Deep moulded reveal with a projecting sill."""
    m = b.m
    b.vary()
    z0, z1 = zc - BAY_HALF, zc + BAY_HALF
    e = 0.045
    hole = (zc - WH, WY0, zc + WH, WY1)
    mp = lambda x: (lambda q: np.c_[np.full(len(q), x), q[:, 1], q[:, 0]])
    seg = 4
    inner = rrect(*hole, 0.09, seg)
    rim = rrect(hole[0] - e, hole[1] - e, hole[2] + e, hole[3] + e, 0.09 + e, seg)
    a, lo, c, hi = hole[0] - e, hole[1] - e, hole[2] + e, hole[3] + e
    ch = Chart(z1 - z0, DH - lo, 1.2, lo=(z0, lo))
    kw = dict(chart=ch, share=True)
    wall(m, 'wall', WX, z0, z1, hi, DH, chart=ch)
    wall(m, 'wall', WX, z0, a, lo, hi, **kw)
    wall(m, 'wall', WX, c, z1, lo, hi, **kw)
    k = seg + 1
    for i, q in enumerate([(c, lo), (c, hi), (a, hi), (a, lo)]):
        m.poly('wall', np.vstack([q, rim[i * k:(i + 1) * k]]), mp(WX), (-1, 0, 0), chart=ch)
    mid = rrect(hole[0] - 0.012, hole[1] - 0.012, hole[2] + 0.012, hole[3] + 0.012, 0.102, seg)
    tow = lambda G: np.stack([-np.ones(G.shape[:2]) * 0.5, 1.4 - G[..., 1], (zc - G[..., 2]) * 0.5], -1)
    G = np.array([mp(WX)(rim), mp(WX + 0.015)(mid), mp(WX + 0.05)(inner)])
    m.grid('wall', np.concatenate([G, G[:, :1]], 1), tow, closed=True, density=0.6)
    g2 = rrect(hole[0] + 0.02, hole[1] + 0.02, hole[2] - 0.02, hole[3] - 0.02, 0.07, seg)
    G = np.array([mp(WX + 0.05)(inner), mp(WX + 0.06)(g2), mp(GX)(g2)])
    m.grid('rubber', np.concatenate([G, G[:, :1]], 1), tow, closed=True, mode='vert')
    # sill
    # kept above the tops of the seat backs
    sill = [(WX, lo - 0.012), (WX - 0.022, lo - 0.008), (WX - 0.026, lo + 0.004), (WX - 0.015, lo + 0.014), (WX + 0.02, lo + 0.02)]
    m.sweep('wall', sill, zc - WH + 0.06, zc + WH - 0.06, (-1, 0.6, 0), mode='vert')
    small(m)
    for o in (-1, 1): m.poly('wall', sill, lambda q, o=o: np.c_[q, np.full(len(q), zc + o * (WH - 0.06))], (0, 0, o), mode='vert')
    small(m, False)


def lower_wall(b, z0, z1, density=1.0):
    wall(b.m, 'wall', WX, z0, z1, KICK, WY0 - 0.045, density=density)
    kick(b.m, z0, z1)


# ------------------------------------------------------------------ seats

SEAT = spline([(1.03, 0.31), (1.005, 0.325), (0.995, 0.37), (1.0, 0.42), (1.03, 0.452), (1.09, 0.462), (1.18, 0.455), (1.26, 0.447),
               (1.32, 0.46), (1.36, 0.51), (1.383, 0.59), (1.398, 0.70), (1.412, 0.80), (1.425, 0.875), (1.445, 0.905), (1.47, 0.91)], 2)
SEAT = np.vstack([SEAT[:6], SEAT[6:-4:2], SEAT[-4:]])
_t = norm(np.gradient(SEAT, axis=0))
SEAT_N = np.stack([-_t[:, 1], _t[:, 0]], 1)
SEAT_L = arclen(SEAT)


def shell_edge(c):
    """Section of the shell at c across one place."""
    f = SEAT_L / SEAT_L[-1]
    body = smooth(0.16, 0.36, f) * (1 - smooth(0.8, 0.96, f))
    back = smooth(0.5, 0.72, f)
    sh = float(smooth(0.3, 1.0, abs(c)))
    return SEAT + SEAT_N * ((0.014 + 0.012 * back) * sh * body)[:, None]


def seat(b, zc, mat):
    """One dished place in the moulded bench, with raised shoulders between neighbours."""
    m = b.m
    b.vary()
    cols = np.array([-1, -0.85, -0.65, -0.4, 0.4, 0.65, 0.85, 1])
    G = np.zeros((len(SEAT), len(cols), 3))
    for j, c in enumerate(cols):
        G[:, j, :2] = shell_edge(c); G[:, j, 2] = zc + c * PITCH / 2
    uv = np.stack(np.meshgrid(SEAT_L, cols * PITCH / 2, indexing='ij'), -1)
    m.grid(mat, G, (-0.5, 1, 0), uv=uv, density=1.3)


def cheek(b, z, out, mat):
    """Square-cut end of the shell."""
    o = np.vstack([shell_edge(1), [(WX + 0.005, 0.91), (WX + 0.005, 0.31)]])
    b.m.poly(mat, o, lambda q: np.c_[q, np.full(len(q), z)], (0, 0, out), density=1.0)


def bench(b, s, zc, n, screens=(True, True)):
    """Works in the +x frame; `s` is the true side, for the seat list."""
    m = b.m
    h = n * PITCH / 2
    for i in range(n):
        z = zc - h + (i + 0.5) * PITCH
        seat(b, z, 'reserved' if i in (0, n - 1) else 'seat')
        b.sit(s, z)
    # dark heater box over a steel foot, set back under the lip
    x, e = 1.13, h - 0.03
    flat(m, 'plinth', 0.31, 1.03, x, zc - h, zc + h, -1, density=0.5)
    k = max(1, round(n / 3.5))
    for i in range(k):
        a, c = zc - e + i * 2 * e / k, zc - e + (i + 1) * 2 * e / k
        b.vary()
        wall(m, 'plinth', x, a + 0.004, c - 0.004, 0.11, 0.31, share=False)
    wall(m, 'seam', x + 0.006, zc - e, zc + e, 0.11, 0.31, share=False, mode='vert')
    m.sweep('brush', [(x - 0.004, 0), (x - 0.004, 0.105), (x, 0.11)], zc - e, zc + e, (-1, 0.2, 0), density=0.7)
    for o, on in zip((-1, 1), screens):
        z = zc + o * h
        cheek(b, z, o, 'reserved')
        across(m, 'plinth', z - o * 0.03, x, WX, 0.11, 0.31, o, density=0.7)
        across(m, 'brush', z - o * 0.03 + o * 0.003, x - 0.004, WX, 0, 0.11, o, mode='vert')
        if on: stanchion(b, z + o * 0.03)


def stanchion(b, z):
    """L-shaped tube from the wall under the bench up to the side rail, holding a glass screen."""
    m = b.m
    X = 0.985
    pts = [(WX, 0.25, z), (X, 0.25, z), (X, 1.50, z), (RX, RY - 0.02, z), (RX, 2.265, z)]
    m.rod('steel', pts, 0.017, [0, 0.13, 0.16, 0.10, 0], 8, 4)
    collar(m, (WX, 0.25, z), (-1, 0, 0), 0.03)
    collar(m, (RX, 2.262, z), (0, -1, 0), 0.036, mat='steel')
    small(m)
    m.tube('steel', [(RX, RY - 0.035, z), (RX, RY + 0.035, z)], 0.023, 8)
    for y in (0.62, 1.36):
        m.box('steel', (X - 0.005, y - 0.016, z - 0.011), (X + 0.07, y + 0.016, z + 0.011), 0.005, skip='x')
    m.box('steel', (1.25, 0.25, z - 0.012), (1.295, 0.33, z + 0.012), 0, skip='y')
    small(m, False)
    pane = fillet([(X + 0.03, 0.30), (WX - 0.02, 0.30), (WX - 0.02, 1.80), (1.20, 1.80), (X + 0.03, 1.50)], [0.1, 0.01, 0.02, 0.1, 0.12], 3, closed=True)
    b.glass.append(m.world(np.c_[pane, np.full(len(pane), z)]).tolist())


def perch(b, zc, half=0.42):
    """One smooth leaning bar on a pale carrier."""
    m = b.m
    sec = fillet([(1.40, 0.66), (1.29, 0.66), (1.275, 0.72), (1.365, 0.86), (1.42, 0.88), (1.44, 0.84)], 0.045, 3, closed=True)
    c = sec.mean(0)
    zs = [(-1, 0.8), (-0.99, 0.92), (-0.97, 0.98), (-0.94, 1), (0.94, 1), (0.97, 0.98), (0.99, 0.92), (1, 0.8)]
    loop = np.vstack([sec, sec[:1]])
    G = np.array([[(*(c + (q - c) * k), zc + t * half) for q in loop] for t, k in zs])
    b.vary()
    uv = np.stack(np.meshgrid(np.array([t for t, _ in zs]) * half, arclen(loop), indexing='ij'), -1)
    m.grid('perch', G, lambda G: np.stack([G[..., 0] - c[0], G[..., 1] - c[1], np.zeros(G.shape[:2])], -1), uv=uv, closed=True, density=1.3)
    for i, o in ((0, -1), (-1, 1)):
        m.poly('perch', G[i, :-1, :2], lambda q, i=i: np.c_[q, np.full(len(q), G[i, 0, 2])], (0, 0, o), mode='vert')
    m.box('trim', (1.40, 0.69, zc - half + 0.03), (WX, 0.84, zc + half - 0.03), 0.012, skip='X', mode='vert')
    small(m)
    for o in (-0.6, 0.6):
        m.box('darksteel', (1.39, 0.62, zc + o * half - 0.02), (WX, 0.70, zc + o * half + 0.02), 0, skip='XY')
    small(m, False)


# ------------------------------------------------------------------ rails and straps

GRIP = fillet([(0, 0.0), (0.088, -0.14), (-0.088, -0.14)], [0.026, 0.03, 0.03], 3, closed=True)


def grip_mesh():
    """Crisp moulded section: flat faces, narrow chamfers and a thicker lower bar."""
    g = GRIP if area2(GRIP) > 0 else GRIP[::-1]
    k = len(g)
    T = norm(np.roll(g, -1, 0) - np.roll(g, 1, 0))
    O = np.stack([T[:, 1], -T[:, 0]], 1)
    sec = np.array([(1, 0.55), (0.6, 1), (-0.6, 1), (-1, 0.55), (-1, -0.55), (-0.6, -1), (0.6, -1), (1, -0.55), (1, 0.55)])
    G, N = [], []
    for i in list(range(k)) + [0]:
        low = float(smooth(-0.10, -0.135, g[i, 1]))
        th, dp = 0.0105 + 0.004 * low, 0.010 + 0.003 * low
        G.append([(g[i, 0] + O[i, 0] * u * th, g[i, 1] + O[i, 1] * u * th, v * dp) for u, v in sec])
        N.append([norm((O[i, 0] * u, O[i, 1] * u, v)) for u, v in sec])
    return np.array(G), np.array(N)


GRIP_G, GRIP_N = grip_mesh()


def strap(b, x, y, z, drop=0.13):
    m, r = b.m, b.rng
    yaw, sw, sw2 = r.uniform(-0.3, 0.3), r.uniform(-0.04, 0.04), r.uniform(-0.03, 0.03)
    c, s = math.cos(yaw), math.sin(yaw)
    M = np.array([[c, sw, s, x], [-sw * c, 1, sw2, y], [-s, sw2, c, z], [0, 0, 0, 1]], float)
    m.push(M)
    b.vary()
    top = -drop
    small(m)
    # dark webbing looped over the rail
    for k in (-1, 1):
        a, e, w = V(0, 0.0, k * 0.02), V(0, top + 0.05, k * 0.003), V(0.008, 0, 0)
        for f in (-1, 1):
            m.quad('web', a - w, a + w, e + w, e - w, (0, 0, f), mode='vert')
    # collar and flared neck
    m.lathe('grip', (0, top + 0.062, 0), (0, -1, 0), [(0.0, 0), (0.013, 0.004), (0.014, 0.058), (0.011, 0.064)], 6)
    m.lathe('grip', (0, top + 0.002, 0), (0, -1, 0), [(0.010, -0.004), (0.013, 0.012), (0.024, 0.034)], 6)
    small(m, False)
    m.grid('grip', GRIP_G + V(0, top - 0.022, 0), N=GRIP_N, mode='vert')
    m.pop()


def hanger(m, x, y, z, top=CY):
    m.tube('steel', [(x, y, z), (x, top, z)], 0.014, 8)
    small(m)
    m.lathe('darksteel', (x, y - 0.02, z), (0, 1, 0), [(0.0, 0.0), (0.024, 0.01), (0.024, 0.045), (0.015, 0.09)], 8)
    small(m, False)
    collar(m, (x, top, z), (0, -1, 0), 0.036)


def centre_pole(b, z):
    """Two arms open in a long V across the car and close quickly under the upper joint."""
    m = b.m
    lo, hi = 0.62, 1.80
    m.tube('steel', [(0, 0.1, z), (0, lo, z)], 0.019, 10)
    m.tube('steel', [(0, hi, z), (0, CY, z)], 0.019, 10)
    m.lathe('steel', (0, 0, z), (0, 1, 0), [(0.042, 0), (0.04, 0.015), (0.028, 0.11), (0.02, 0.125)], 10)
    collar(m, (0, CY, z), (0, -1, 0), 0.045, 10)
    small(m)
    m.lathe('steel', (0, lo - 0.06, z), (0, 1, 0), [(0.02, 0), (0.026, 0.05), (0.03, 0.09), (0.0, 0.1)], 8)
    m.lathe('steel', (0, hi + 0.06, z), (0, -1, 0), [(0.02, 0), (0.026, 0.05), (0.03, 0.09), (0.0, 0.1)], 8)
    small(m, False)
    arm = spline([(0.008, lo), (0.06, 0.95), (0.115, 1.28), (0.14, 1.48), (0.125, 1.62), (0.07, 1.73), (0.008, hi)], 3)
    for s in (-1, 1):
        m.tube('steel', np.c_[s * arm[:, 0], arm[:, 1], np.full(len(arm), z)], 0.015, 8)


# ------------------------------------------------------------------ fittings with relief

def intercom(b):
    """Communication unit in the current frame: raised green surround, steel plate, button and switches."""
    m = b.m
    h = 0.62
    m.slab('green', rrect(-0.062, -h / 2, 0.062, h / 2, 0.06, 4), 0.008, 0.005, 1, mode='vert')
    py = 0.13
    m.frame((0, py, 0.008), (1, 0, 0), (0, 1, 0), (0, 0, 1))
    m.slab('plate', rrect(-0.044, -0.15, 0.044, 0.15, 0.042, 3), 0.006, 0.003, 1, mode='vert')
    small(m)
    m.lathe('darksteel', (0, 0, 0.014), (0, 0, 1), [(0.022, 0), (0.021, 0.006), (0.015, 0.008)], 10)
    m.lathe('red', (0, 0, 0.02), (0, 0, 1), [(0.015, 0), (0.014, 0.008), (0.0, 0.011)], 10)
    for y in (-0.085, 0.085):
        m.box('rubber', (-0.008, y - 0.02, 0.014), (0.008, y + 0.02, 0.022), 0, skip='z')
    small(m, False)
    m.pop()
    b.here('help', 0, -0.155, 0.008, 0.25, w=0.095, lift=0.0015)


def hatch(b, w, h, pull=True):
    """Access panel in the current frame, standing slightly proud inside a dark seam."""
    m = b.m
    o = rrect(-w / 2, -h / 2, w / 2, h / 2, 0.012, 1)
    m.poly('seam', offset2(o, -0.005), lambda q: np.c_[q, np.full(len(q), 0.001)], (0, 0, 1), mode='vert')
    m.slab('panel', o, 0.007, 0.004, 1, share=True)
    if pull:
        small(m)
        m.lathe('steel', (w / 2 - 0.04, 0, 0.007), (0, 0, 1), [(0.014, 0), (0.013, 0.006), (0, 0.008)], 8)
        small(m, False)


def grab(m, a, c, out=0.06):
    """Straight grab rail between two points on the current frame's surface."""
    a, c, o = V(a[0], a[1], 0), V(c[0], c[1], 0), V(0, 0, out)
    m.rod('steel', [a, a + o, c + o, c], 0.015, 0.04, 8, 3)
    for p in (a, c): collar(m, p, (0, 0, 1), 0.03)


def speaker(m, z, t):
    slope_frame(m, z, t)
    small(m)
    o = circle(0.045, 12, 0.07)
    mp = lambda d: (lambda q: np.c_[q, np.full(len(q), d)])
    m.band('trim', mp(0)(o), mp(0.006)(offset2(o, 0.008)), lambda G: np.stack([G[..., 0], G[..., 1], np.full(G.shape[:2], 0.1)], -1), mode='vert')
    m.poly('speaker', offset2(o, 0.008), mp(0.006), (0, 0, 1), mode='vert')
    small(m, False)
    m.pop()


def screen(b, s, z, t, w, h, slot):
    """Flush display in a thin recessed surround."""
    m = b.m
    side(m, s); slope_frame(m, z, t)
    o, i = rrect(-w / 2 - 0.018, -h / 2 - 0.016, w / 2 + 0.018, h / 2 + 0.016, 0.012, 1), rrect(-w / 2, -h / 2, w / 2, h / 2, 0.004, 1)
    mp = lambda d: (lambda q: np.c_[q, np.full(len(q), d)])
    m.band('housing', mp(0.0)(o), mp(0.012)(offset2(o, 0.006)), lambda G: np.stack([G[..., 0], G[..., 1], np.full(G.shape[:2], 0.2)], -1), mode='vert')
    m.ring('housing', offset2(o, 0.006), i, mp(0.012), (0, 0, 1), mode='vert')
    m.band('bezel', mp(0.012)(i), mp(0.004)(i), lambda G: np.stack([-G[..., 0], -G[..., 1], np.full(G.shape[:2], 0.1)], -1), mode='vert')
    m.pop(); m.pop()
    p = slope(t)
    pt = m.decal('screen', (s * p[0], p[1], z), (0, 0, s), (s * UP[0], UP[1], 0), w, h, lift=0.005)
    pt.slot = slot


def door_head(b, s, d):
    m = b.m
    side(m, s)
    flat(m, 'housing', DH, WX, CAV, d - DW, d + DW, -1, density=0.4)
    m.box('amber', (1.47, DH - 0.009, d - 0.16), (1.488, DH, d + 0.16), 0, skip='Y')
    # ribbed threshold
    flat(m, 'sill', 0.007, 1.33, CAV, d - DW, d + DW, 1, density=0.6)
    wall(m, 'alu', 1.33, d - DW, d + DW, 0, 0.007, share=False, mode='vert')
    speaker(m, d - 1.05, 0.5)
    # unlock hatch beside the display
    slope_frame(m, d + 1.05, 0.45)
    small(m)
    hatch(b, 0.2, 0.16)
    m.lathe('amber', (0.17, 0.0, 0), (0, 0, 1), [(0.016, 0), (0.014, 0.012), (0, 0.018)], 8)
    small(m, False)
    m.pop(); m.pop()
    screen(b, s, d, 0.5, 1.12, 0.28, 1 if s > 0 else 2)


def hung_display(b, z):
    m = b.m
    m.box('housing', (-0.56, 2.085, z - 0.045), (0.56, 2.25, z + 0.045), 0.015, mode='map')
    for x in (-0.4, 0.4):
        m.box('housing', (x - 0.03, 2.24, z - 0.02), (x + 0.03, CY, z + 0.02), 0, skip='yY')
    for f in (-1, 1):
        across(m, 'bezel', z + f * 0.047, -0.52, 0.52, 2.105, 2.23, f, mode='vert')
        pt = m.decal('led', (0, 2.1675, z + f * 0.047), (f, 0, 0), (0, 1, 0), 1.0, 0.11, lift=0.002)
        pt.slot = 3 if f > 0 else 16


def dome(m, x, z):
    small(m)
    m.lathe('trim', (x, CY, z), (0, -1, 0), [(0.075, 0), (0.07, 0.014), (0.052, 0.018)], 10)
    m.lathe('dome', (x, CY - 0.015, z), (0, -1, 0), [(0.052 * math.cos(a), 0.05 * math.sin(a)) for a in np.linspace(0, 1.57, 4)], 10)
    small(m, False)


def extinguisher(b, x0, x1, y0, y1, z):
    """Recessed locker behind an opening in the bulkhead at z."""
    m = b.m
    zb = z + 0.17
    across(m, 'cabinet', zb, x0, x1, y0, y1, -1, density=0.6)
    wall(m, 'cabinet', x1, z, zb, y0, y1, share=False, density=0.5)
    m.quad('cabinet', (x0, y0, z), (x0, y0, zb), (x0, y1, zb), (x0, y1, z), (1, 0, 0), density=0.5)
    flat(m, 'cabinet', y0, x0, x1, z, zb, 1, density=0.5)
    flat(m, 'cabinet', y1, x0, x1, z, zb, -1, density=0.5)
    cx, cz = (x0 + x1) / 2, z + 0.09
    m.lathe('red', (cx, y0 + 0.01, cz), (0, 1, 0), [(0.065, 0), (0.068, 0.02), (0.068, 0.38), (0.056, 0.43), (0.024, 0.45)], 12)
    m.lathe('steel', (cx, y0 + 0.46, cz), (0, 1, 0), [(0.02, 0), (0.02, 0.05), (0.0, 0.06)], 8)
    m.box('rubber', (cx - 0.06, y0 + 0.51, cz - 0.01), (cx + 0.05, y0 + 0.53, cz + 0.01), 0)
    m.rod('rubber', [(cx + 0.02, y0 + 0.49, cz), (cx + 0.085, y0 + 0.46, cz), (cx + 0.085, y0 + 0.15, cz)], 0.01, 0.04, 6)
    small(m)
    for y in (y0 + 0.12, y1 - 0.12): m.box('rubber', (x1 - 0.01, y - 0.03, z - 0.016), (x1 + 0.03, y + 0.03, z), 0.003)
    small(m, False)
    b.glass.append([(x0, y0, z + 0.004), (x1, y0, z + 0.004), (x1, y1, z + 0.004), (x0, y1, z + 0.004)])
    b.art('extlabel', (cx, y0 + 0.24, cz - 0.069), (-1, 0, 0), (0, 1, 0), 0.09)


def holed(m, mat, z, outer, hole, **kw):
    """Bulkhead rectangle at z with a rectangular opening."""
    a, lo, c, hi = outer
    x0, y0, x1, y1 = hole
    ch = Chart(c - a, hi - lo, 1.0, lo=(a, lo))
    for q in ((a, x0, lo, hi), (x1, c, lo, hi), (x0, x1, lo, y0), (x0, x1, y1, hi)):
        across(m, mat, z, *q, -1, chart=ch, share=True, **kw)


def header(m, z, y0):
    """Bulkhead over the car end, following the ceiling section so that no gap opens along it."""
    top = [(WX, DH), (1.42, DH), (1.40, 1.963), (1.08, 2.241), (1.045, 2.252), (1.035, 2.272), (0.665, 2.274), (0.66, 2.312), (0.54, 2.312), (0.535, CY)]
    if y0 < DH: top = [(WX, y0)] + top
    else:
        k = (y0 - 1.963) / (2.241 - 1.963)
        top = [(1.40 - 0.32 * k, y0)] + top[3:]
    pts = np.array(top + [(-x, y) for x, y in top[::-1]])
    mp = lambda q, d=0.0: np.c_[q, np.full(len(q), z + d)]
    pt = m.poly('wall', pts, mp, (0, 0, -1), share=True, density=1.3)
    # a skirt behind the ceiling closes any crack; it reads the light just inside the edge
    out = pts + np.c_[np.sign(pts[:, 0]) * 0.02, np.where(pts[:, 1] > y0 + 1e-6, 0.02, 0.0)]
    inn = pts - np.c_[np.sign(pts[:, 0]) * 0.03, np.where(pts[:, 1] > y0 + 1e-6, 0.03, -0.03)]
    m.ring('wall', pts, out, lambda q: mp(q, 0.0005), (0, 0, -1), lm=np.vstack([inn, inn]), chart=pt.chart)
    return pt


# ------------------------------------------------------------------ modules

# The two shortened benches sit diagonally opposite, each with its gap toward the middle of the car.
# Looking toward the cab (+z) the near gap is on the right (-x).
GAPS = {-1: 5.7, 1: -5.7}


def gap_span(zc):
    """(bench centre, gap start, gap end) of a shortened bay."""
    o = 1 if zc > 0 else -1
    full = 7 * PITCH / 2
    c = zc + o * (7 - SHORT) * PITCH / 2
    inner = c - o * SHORT * PITCH / 2
    return c, *sorted((inner, zc - o * BAY_HALF))


def pillar_art(b, s, z, d, code, unit, cam=True):
    b.side_art(s, 'code0', PX, 1.90, z + d * 0.235, 0.035, mat='print', slot=8 + code)
    if cam: b.side_art(s, 'cctv', PX, 1.76, z + d * 0.235, 0.13, mat='print')
    if unit:
        face(b.m, s, WX, 1.32, z + d * UNIT); intercom(b); b.m.pop()


def core():
    b = Builder(); m = b.m
    floor(b, -CUT, CUT)
    ceiling(b, -CUT, CUT)
    for s in (-1, 1):
        for k, zc in enumerate(BAYS):
            gap = GAPS[s] == zc
            side(m, s)
            pillar(b, zc - 2.1, 1); pillar(b, zc + 2.1, -1)
            window(b, zc)
            if gap:
                c, a, e = gap_span(zc)
                bench(b, s, c, SHORT, (zc < 0, zc > 0))
                if zc > 0:
                    lower_wall(b, e, zc + BAY_HALF); lower_wall(b, a, e, 1.8); perch(b, (a + e) / 2)
                else:
                    lower_wall(b, zc - BAY_HALF, a)
            else:
                bench(b, s, zc, 7)
                lower_wall(b, zc - BAY_HALF, zc + BAY_HALF)
            speaker(m, zc - 0.9, 0.5)
            m.pop()
            if zc == 0: screen(b, s, zc + s * 0.6, 0.5, 0.84, 0.21, 1 if s > 0 else 2)
            for o in (-1, 1):
                di = k + (o > 0)
                pick = (k * 2 + (o > 0) + (s > 0)) % 3
                beside_gap = gap and (o < 0) == (zc > 0)
                unit = d_unit(s, -o) and not beside_gap
                # placards move over to make room for the intercom
                zz = zc + o * (WH + 0.045 + (BAY_HALF - WH - 0.045) / 2 - (0.07 if unit else 0))
                k2 = 0.78 if unit else 1.0
                pillar_art(b, s, zc + o * 2.1, -o, di + (4 if s > 0 else 0), unit, not beside_gap)
                if beside_gap:
                    if s < 0: gap_art(b, s, zc, False)
                    continue
                b.side_art(s, 'care' if pick % 2 else 'care2', WX, 1.17, zz, 0.36 * k2)
                if pick == 0:
                    b.side_art(s, 'bans', WX, 1.83, zz, 0.1 * k2, mat='print')
                    b.side_art(s, 'map', WX, 1.58, zz, 0.3 * k2, mat='print')
                else:
                    b.side_art(s, 'evac', WX, 1.76, zz, 0.2 * k2, mat='print')
                    if pick == 1: b.side_art(s, 'notice', WX, 1.50, zz, 0.14 * k2)
        # standing passengers keep to the doorways, clear of the benches and perches
        for d in DOORS:
            door_head(b, s, d)
            b.stand(s * 0.55, d + (0.5 if s > 0 else -0.5), -s * math.pi / 2)
        # continuous side rail
        r0 = 9.0
        m.rod('steel', [(s * RX, 2.27, -r0), (s * RX, RY, -r0), (s * RX, RY, r0), (s * RX, 2.27, r0)], 0.017, 0.09, 8, 4)
        for z in (-r0, r0): collar(m, (s * RX, 2.262, z), (0, -1, 0), 0.036)
        for z in (-5.7, 0.0, 5.7, -2.85, 2.85): hanger(m, s * RX, RY, z + 0.2, 2.265)
        for zc in BAYS:
            for i in range(10):
                z = zc - 2.25 + i * 0.5 + 0.25
                if abs(abs(z - zc) - 1.675) < 0.1: z += 0.12 * math.copysign(1, z - zc)
                strap(b, s * RX, RY, z)
    # centre rail from one outer doorway to the other, passing under the displays
    r1 = 8.3
    m.rod('steel', [(0, CY, -r1), (0, MRY, -r1), (0, MRY, r1), (0, CY, r1)], 0.018, 0.08, 8, 4)
    for z in (-r1, r1): collar(m, (0, CY, z), (0, -1, 0), 0.036)
    posts = [-7.0, -2.6, -1.5, 1.5, 2.6, 7.0]
    for z in posts: hanger(m, 0, MRY, z)
    for i in range(-15, 16):
        z = i * 0.52 + 0.26
        if abs(z) < 8.1 and all(abs(z - q) > 0.2 for q in POLES) and all(abs(z - q) > 0.08 for q in posts): strap(b, 0, MRY, z, 0.12)
    for z in POLES: centre_pole(b, z)
    for z in HUNG:
        hung_display(b, z)
        return_vent(b, 0.22, z + 0.5 * math.copysign(1, z))
        dome(m, -0.25, z - 0.4 * math.copysign(1, z))
    return_vent(b, -0.2, 0.8)
    return b


def d_unit(s, d):
    return d == s


def gap_insert(chair):
    b = Builder(7); m = b.m
    s, zc = 1, GAPS[1]
    _, a, e = gap_span(zc)
    c = (a + e) / 2
    b.vary(); lower_wall(b, a, e, 1.8)
    if chair:
        face(m, s, WX, 0.80, c); grab(m, (-0.3, 0), (0.3, 0)); m.pop()
        face(m, s, WX, 1.12, zc + 2.1 - UNIT); intercom(b); m.pop()
        b.slope_art(s, 'wheel', c, 0.5, 0.14)
    else:
        perch(b, c)
    gap_art(b, s, zc, chair)
    return b


def gap_art(b, s, zc, chair):
    o = -1 if zc > 0 else 1
    zz = zc + o * (WH + 0.045 + (BAY_HALF - WH - 0.045) / 2)
    b.side_art(s, 'bans', WX, 1.83, zz, 0.1, mat='print')
    if chair:
        b.side_art(s, 'map', WX, 1.62, zz - o * 0.06, 0.24, mat='print')
        b.side_art(s, 'wheel', WX, 1.15, zc + o * (WH + 0.14), 0.14)
    else:
        b.side_art(s, 'map', WX, 1.55, zz, 0.3, mat='print')
        b.side_art(s, 'campaign', PX, 1.70, zc + o * (2.1 - 0.235), 0.12, mat='print')


FACE, INNER = 10.72, 0.93   # front and inner face of the end cabinets


def end_common(b, z1, **kw):
    m = b.m
    floor(b, CUT, z1, **kw)
    ceiling(b, CUT, z1)
    for s in (-1, 1):
        side(m, s)
        pillar(b, CUT, 1)
        b.vary()
        wall(m, 'wall', WX, CUT + PW + 0.06, z1, KICK, DH)
        kick(m, CUT + PW + 0.06, z1)
        m.pop()
        pillar_art(b, s, CUT, 1, 3 + (4 if s > 0 else 0), False)


def cabinet(b, s):
    """Deep equipment cabinet with a tapered front."""
    m = b.m
    side(m, s)
    b.vary()
    prof = fillet([(WX, FACE), (INNER + 0.14, FACE), (INNER, FACE + 0.08), (INNER, END - 0.06)], [0, 0.03, 0.03, 0], 3)
    hint = lambda p: (p[0] - 1.3, 0, p[2] - 11.0)
    extrude_y(m, 'brush', prof, 0, KICK, hint, density=0.7)
    extrude_y(m, 'wall', prof, KICK, 2.0, hint, share=True)
    m.pop()
    # grab rail on the tapered corner
    x, z = s * (INNER + 0.07), FACE + 0.04
    n = norm((-s * 0.08, 0, -0.14))
    m.frame((x, 0, z), np.cross((0, 1, 0), n), (0, 1, 0), n)
    grab(m, (0, 0.75), (0, 1.6), 0.055)
    m.pop()
    front(m, s * 1.27, 1.05, FACE)
    for q in ((-0.17, -0.164, -0.85, 0.85), (0.164, 0.17, -0.85, 0.85), (-0.17, 0.17, 0.844, 0.85), (-0.17, 0.17, -0.85, -0.844)):
        m.quad('seam', (q[0], q[2], 0.003), (q[1], q[2], 0.003), (q[1], q[3], 0.003), (q[0], q[3], 0.003), (0, 0, 1), mode='vert')
    small(m)
    for y in (-0.75, 0, 0.7):
        m.lathe('steel', (s * 0.13, y, 0), (0, 0, 1), [(0.012, 0), (0.011, 0.005), (0, 0.007)], 8)
    small(m, False)
    m.pop()


def gangway_end():
    b = Builder(3); m = b.m
    zf = END - 0.06
    # one chart, so the light runs on between the cabinets without a step
    ch = Chart(2 * WX, zf - 0.1 - CUT, 1.1, lo=(-WX, CUT))
    end_common(b, FACE, chart=ch)
    for s in (-1, 1): cabinet(b, s)
    HY = 2.0
    b.vary()
    header(m, FACE, HY)
    flat(m, 'ceil', HY, -INNER - 0.17, INNER + 0.17, FACE, zf, -1)
    for x in (-0.5, 0.5):
        m.lathe('spot', (x, HY - 0.003, FACE + 0.2), (0, -1, 0), [(0.035, 0), (0.03, 0.004), (0, 0.005)], 10)
        b.lamps.append(((x, HY - 0.02, FACE + 0.2), (0.08, 0.08), 1.5))
    R = (-1, 0, 0)
    b.art('num0', (0.35, 2.13, FACE), R, (0, 1, 0), 0.11, mat='print', slot=4)
    b.art('firesign', (-0.12, 2.13, FACE), R, (0, 1, 0), 0.12)
    front(m, -0.45, 2.13, FACE); exit_light(b); m.pop()
    b.art('fault', (1.27, 1.74, FACE), R, (0, 1, 0), 0.16)
    # square gangway portal with pale side panels
    gw, gh = 0.88, 1.96
    m.band('wall', arch(INNER + 0.01, HY + 0.01, 0.01, zf), arch(gw, gh, 0.06, zf), (0, 0, -1), closed=False)
    tow = lambda G: np.stack([-G[..., 0], np.minimum(0, 1.2 - G[..., 1]), np.zeros(G.shape[:2])], -1)
    m.band('gang', arch(gw, gh, 0.06, zf), arch(gw, gh, 0.06, END + 0.04), tow, closed=False, density=0.6)
    zs = np.linspace(END + 0.04, 11.405, 9)
    G = np.array([arch(gw + (0.03 if i % 2 else 0.0), gh + (0.02 if i % 2 else 0), 0.06, z) for i, z in enumerate(zs)])
    m.grid('bellows', G, tow, density=0.5)
    floor(b, FACE, zf - 0.1, -INNER, INNER, chart=ch)
    for s in (-1, 1): floor(b, FACE, FACE + 0.08, *sorted((s * INNER, s * (INNER + 0.17))), chart=ch)
    flat(m, 'tread', 0.005, -gw - 0.06, gw + 0.06, zf - 0.12, 11.405, 1, density=0.7)
    # side walls
    face(m, -1, WX, 0.85, 10.2); grab(m, (-0.28, 0), (0.28, 0)); m.pop()
    b.side_art(-1, 'bans', WX, 1.84, 10.2, 0.12, mat='print')
    b.side_art(-1, 'map', WX, 1.52, 10.2, 0.42, mat='print')
    face(m, 1, WX, 0.85, 10.2); grab(m, (-0.28, 0), (0.28, 0)); m.pop()
    return b


def exit_light(b):
    m = b.m
    m.slab('housing', rrect(-0.14, -0.065, 0.14, 0.065, 0.012, 2), 0.03, 0.008, 1, mode='vert')
    b.here('exitlit', 0, 0, 0.03, 0.085, mat='lit', w=0.22)


def cab_end():
    b = Builder(5); m = b.m
    z = CABF
    end_common(b, z)
    b.vary()
    header(m, z, 1.93)
    R = (-1, 0, 0)
    # cab door on the viewer's left (+x), equipment doors on the right, the last holding the extinguisher
    hole = (-1.0, 0.30, -0.74, 0.94)
    holed(m, 'wall', z, (-WX, KICK, WX, 1.93), hole)
    extinguisher(b, hole[0], hole[2], hole[1], hole[3], z)
    across(m, 'brush', z - 0.006, -WX, WX, 0, KICK, -1, density=0.7)
    flat(m, 'brush', KICK, -WX, WX, z - 0.006, z, 1, mode='vert')
    b.art('num0', (0.85, 2.08, z), R, (0, 1, 0), 0.1, mat='print', slot=4)
    b.art('firesign', (0.48, 2.08, z), R, (0, 1, 0), 0.11)
    front(m, 0.12, 2.08, z); exit_light(b); m.pop()
    front(m, -0.32, 2.08, z)
    m.slab('seam', rrect(-0.11, -0.075, 0.11, 0.075, 0.008, 1), 0.006, 0.003, 1, mode='vert')
    b.here('plate', 0, 0, 0.006, 0.14, w=0.21, lift=0.0015)
    m.pop()
    # cab door
    front(m, 0.72, 1.04, z)
    hatch(b, 0.8, 1.76, pull=False)
    b.here('evacbig', 0.0, 0.40, 0.007, 0.5)
    small(m)
    m.box('duct', (-0.2, 0.69, 0.007), (0.2, 0.83, 0.010), 0, skip='z')
    for i in range(6):
        y = 0.70 + i * 0.022
        m.box('alu', (-0.2, y, 0.010), (0.2, y + 0.012, 0.018), 0, skip='z')
    m.box('darksteel', (-0.33, -0.16, 0.007), (-0.27, 0.0, 0.011), 0, skip='z')
    m.lathe('steel', (-0.3, 0.06, 0.007), (0, 0, 1), [(0.028, 0), (0.026, 0.01), (0, 0.012)], 10)
    m.box('steel', (-0.31, -0.12, 0.02), (-0.29, -0.03, 0.04), 0.005)
    m.box('steel', (-0.308, -0.09, 0.01), (-0.292, -0.06, 0.025), 0)
    small(m, False)
    m.pop()
    # equipment doors
    front(m, -0.08, 1.04, z)
    hatch(b, 0.72, 1.76)
    b.here('evac', 0, 0.62, 0.007, 0.18, mat='print')
    b.here('notice', 0, 0.40, 0.007, 0.13)
    b.here('fire', 0, 0.0, 0.007, 0.16)
    m.pop()
    # frame of the door around the locker
    x0, x1, y0, y1 = -1.24, -0.50, 0.16, 1.92
    for q in ((x0, x0 + 0.006, y0, y1), (x1 - 0.006, x1, y0, y1), (x0, x1, y1 - 0.006, y1)):
        across(m, 'seam', z - 0.003, *q, -1, mode='vert')
    for q in ((hole[0] - 0.02, hole[0], hole[1] - 0.02, hole[3] + 0.02), (hole[2], hole[2] + 0.02, hole[1] - 0.02, hole[3] + 0.02),
              (hole[0], hole[2], hole[1] - 0.02, hole[1]), (hole[0], hole[2], hole[3], hole[3] + 0.02)):
        m.box('rubber', (q[0], q[2], z - 0.008), (q[1], q[3], z), 0, skip='Z')
    b.art('fire', (-0.87, 1.08, z), R, (0, 1, 0), 0.14)
    small(m)
    for y in (0.4, 1.1, 1.75): m.lathe('steel', (-0.55, y, z), (0, 0, -1), [(0.012, 0), (0.011, 0.005), (0, 0.007)], 8)
    small(m, False)
    return b


def leaf(flip):
    """Inner skin of a door leaf. Leaf space: inner face at x=-0.018, meeting edge at z=-0.375."""
    b = Builder(); m = b.m
    a, c = -0.36, 0.375
    h0, h1, y0, y1 = -0.275, 0.305, 0.80, 1.90
    r, top = 0.05, 0.26
    x = -0.022
    Z = (lambda z: -z) if flip else (lambda z: z)
    mp = lambda xx: (lambda q: np.c_[np.full(len(q), xx), q[:, 1], Z(q[:, 0])])
    ch = Chart(c - a, DH, 1.0, lo=(a, 0))
    def q(mat, za, zb, ya, yb):
        m.poly(mat, [(za, ya), (zb, ya), (zb, yb), (za, yb)], mp(x), (-1, 0, 0), chart=ch)
    q('brush', a, c, 0.005, 0.22)
    q('door', a, c, 0.22, y0); q('door', a, c, y1, DH)
    q('door', a, h0, y0, y1); q('door', h1, c, y0, y1)
    seg = 6
    # the opening is drawn inside the procedural one, whose coarser corners cut across the arc
    hole = rrect(h0, y0, h1, y1, r, seg, top)
    k = seg + 1
    for i, p in enumerate([(h1, y0), (h1, y1), (h0, y1), (h0, y0)]):
        m.poly('door', np.vstack([p, hole[i * k:(i + 1) * k]]), mp(x), (-1, 0, 0), chart=ch)
    o = rrect(h0 - 0.022, y0 - 0.022, h1 + 0.022, y1 + 0.012, r + 0.022, seg, top + 0.02)
    i = rrect(h0 + 0.014, y0 + 0.014, h1 - 0.014, y1 - 0.014, r - 0.01, seg, top - 0.014)
    mid = (h0 + h1) / 2
    tow = lambda G: np.stack([np.full(G.shape[:2], -0.4), 1.35 - G[..., 1], Z(mid) - G[..., 2]], -1)
    lip = offset2(o, 0.008)
    m.band('rubber', mp(x)(o), mp(x - 0.004)(lip), (-1, 0, 0), mode='vert')
    m.ring('rubber', lip, i, mp(x - 0.004), (-1, 0, 0), mode='vert')
    m.band('rubber', mp(x - 0.004)(i), mp(-0.008)(i), tow, mode='vert')
    # red banner filling the head of the window
    bh, xb = 0.18, -0.010
    w = h1 - h0
    u0, v0, u1, v1 = art_uv('banner1' if flip else 'banner0')
    # outline of the banner, following the arc
    edge = [(h1, y1 - bh)] + [tuple(p) for p in hole[k:3 * k]] + [(h0, y1 - bh)]
    pts = np.array(edge)
    P = mp(xb)(pts)
    fu = (P[:, 2] - Z(mid)) / w + 0.5
    fv = (P[:, 1] - (y1 - bh)) / bh
    pt = m.add('glaze', P, np.tile((-1, 0, 0), (len(P), 1)), np.c_[u0 + fu * (u1 - u0), v0 + fv * (v1 - v0)], triangulate(pts), mode='vert')
    pt.cast = False
    # yellow strip above the window
    m.decal('decal', (x - 0.001, 1.931, Z(mid)), (0, 0, 1), (0, 1, 0), 0.70, 0.034, uv=art_uv('clear1' if flip else 'clear0'), lift=0)
    # caution sticker covering the plain one on the outer leaf
    m.decal('glaze', (xb, 1.42, Z(c - 0.17)), (0, 0, 1), (0, 1, 0), 0.105, 0.24, uv=art_uv('caution'), lift=0)
    return b


def build():
    return {'core': core(), 'perch': gap_insert(False), 'chair': gap_insert(True), 'end': gangway_end(), 'cab': cab_end(),
            'leaf0': leaf(False), 'leaf1': leaf(True)}


def spec(mod):
    mods = build()
    return {
        'parts': [
            {'name': 'core', 'at': 'car'}, {'name': 'glass', 'at': 'car'},
            {'name': 'perch', 'at': 'car', 'cars': 'outer'}, {'name': 'chair', 'at': 'car', 'cars': 'inner'},
            {'name': 'end', 'at': 'end'}, {'name': 'cab', 'at': 'cab'}, {'name': 'glass_cab', 'at': 'cab'},
        ],
        'halves': True,
        'scheme': 'inward',
        'poles': POLES,
        'seats': {k: v.seats for k, v in mods.items() if v.seats},
        'colours': {'seat': [0xbc526e, 0x5aa8ac, 0x5aa252], 'reserved': [0x98404e, 0x4c868c, 0x3e8668], 'grip': [0xc05864, 0x6cb0ac, 0x5ea05a]},
        'lamp': {'x': LX, 'y': LY, 'w': LW, 'pitch': LAMP_PITCH, 'len': LAMP_LEN, 'colour': [1.0, 0.98, 0.95]},
        'box': {'x': 1.52, 'y': 2.27, 'z': 14.0, 'seatX': 1.2, 'seatY': 0.92},
        'vent': [0.53, 0.67, 2.255],
        'codes': 24,
        'cabFloor': 0,
        'closedCab': True,
        'numbers': ['13807', '11807', '12807'],
        'tune': {'gain': [1.1, 1.3, 1.0, 0.92], 'tint': [1.0, 1.0, 1.0, 0.45], 'endLift': 0.5, 'locker': [-1.01, -0.73, 0.29, 0.95, round(CABF - 0.001, 3), round(CABF + 0.2, 3), 1.3],
                 'floor': [0.4, 1.8, 1.3, 0.4], 'seat': [0.24, 1.1, 1.0], 'glass': [0.16, 0.24, 0.3, 0.9]},
        'lod': {'near': 1, 'far': 3},
    }


ART = {
    'help': (1240, 0, 160, 420),
    'evac': (0, 640, 300, 220),
    'evacbig': (300, 640, 260, 340),
    'firesign': (560, 640, 240, 120),
    'exitlit': (800, 640, 260, 100),
    'fault': (800, 740, 240, 140),
    'caution': (1060, 640, 130, 300),
    'banner0': (0, 1260, 640, 200),
    'banner1': (640, 1260, 640, 200),
    'plate': (1560, 220, 300, 200),
    'exit': (1560, 430, 300, 130),
}
for i in range(48):
    ART[f'code{i}'] = ((i % 24) * 84, 1120 + (i // 24) * 64, 84, 64)

STOCK = Stock(
    'r151', 'r151',
    where={'cab': (0, 0, True), **LEAVES},
    hidden=('perch', 'chair'), swap=('perch', 'chair'),
    tinted={'seat': 1, 'reserved': 2, 'perch': 2, 'grip': 3},
    preview={1: (0.05, 0.45, 0.47), 2: (0.04, 0.26, 0.29)},
    hung=tuple(('housing', 0.57, z, 0.06, 2.05) for z in HUNG),
    lamp=(LX, LY), light=(1.0, 0.98, 0.95),
    mats={
        'wall': (0xdcdcd8, 0.36, 0, PAINT, 0), 'ceil': (0xdadad6, 0.45, 0, PAINT, 0), 'trim': (0xcfcdc8, 0.4, 0, PAINT, 0),
        'housing': (0xd6d6d2, 0.4, 0, PAINT, 0), 'panel': (0xd8d8d4, 0.36, 0, PAINT, 0), 'door': (0xd2d2ce, 0.32, 0, PAINT, 0),
        'floor': (0x6c6f73, 0.5, 0, FLOOR, 0),
        'seat': (0xffffff, 0.2, 0, SEATK, 0), 'reserved': (0xffffff, 0.22, 0, SEATK, 0), 'perch': (0xffffff, 0.28, 0, SEATK, 0),
        'grip': (0xffffff, 0.2, 0, GRIPK, 0),
        'plinth': (0x4c4f55, 0.45, 0.3, BRUSH, 0), 'brush': (0xb4b6b8, 0.36, 0.7, BRUSH, 0),
        'lamp': (0xfffaf4, 0.3, 0, LAMP, 4.5), 'amber': (0xff5a20, 0.3, 0, LAMP, 1.2),
        'vent': (0x8c8e90, 0.45, 0.4, VENT, 0), 'duct': (0x3a3c3e, 0.8, 0, RUBBER, 0),
        'web': (0x2a2b2d, 0.8, 0, RUBBER, 0), 'bellows': (0x6a6d70, 0.6, 0, RUBBER, 0), 'gang': (0xb8babc, 0.4, 0.2, PAINT, 0),
        'cabinet': (0xe4e4e2, 0.5, 0, PAINT, 0), 'green': (0x1f6e48, 0.35, 0, PAINT, 0), 'plate': (0xc8cacc, 0.3, 0.6, BRUSH, 0),
        'grille': (0xc8c8c4, 0.5, 0, PERF, 0), 'tread': (0x8a8c8e, 0.5, 0.6, TREAD, 0),
        'glaze': (0xffffff, 0.4, 0, GLAZE, 0), 'lit': (0xffffff, 0.3, 0, LIT, 1.6),
        'screen': (0xffffff, 0.12, 0, SCREEN, 0.7), 'led': (0xffffff, 0.15, 0, SCREEN, 0.8),
    },
    art=ART,
    glass=lambda m, g: {'glass': windows(m) + [(q, 2) for q in g['core']], 'glass_cab': [(q, 1) for q in g['cab']], 'glass_leaf': LEAF_GLASS},
    far=('core', 'end', 'cab'),
    mend=True,
    spec=spec,
    views={'a': ((0.0, 1.45, 9.6), (0, 1.3, 0), 80), 'b': ((-0.5, 1.5, 3.2), (1.2, 1.0, 5.2), 75),
           'c': ((0.2, 1.5, 8.3), (0, 1.2, 11), 75), 'd': ((-0.2, 1.5, -2.85), (-1.5, 1.6, -2.85), 80),
           'e': ((0.3, 1.5, -8.0), (0, 1.2, -11), 80), 'f': ((0.5, 1.3, 0.8), (-1.1, 0.7, -0.6), 65)},
)

if __name__ == '__main__':
    stock.load('r151')
    mods = build()
    charts = {id(p.chart): p.chart for b in mods.values() for p in b.m.patches if p.chart}
    print('texels/m', pack(charts.values(), 2048))
    for k, b in mods.items():
        F = flatten(b.m.patches, 2048)
        print(k, len(F['tri']), 'far', len(reduce(b.m.patches, F['spans'])), 'seats', sum(q[3] for q in b.seats))
    C = collections.Counter()
    for p in mods['core'].m.patches: C[p.mat] += len(p.tri)
    print(C.most_common(10))
