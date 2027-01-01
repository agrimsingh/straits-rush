"""The C951 saloon, built from the dimensions in kit/stock.ts and kit/train-shell.ts.

Modules:
  core    the four doorways and three seating bays, |z| < CUT
  end     gangway end at +z (turned half a circle for -z)
  perch   the perch on the left of `end`; `chair` replaces it in the middle car
  cab     short end ahead of the procedural cab interior
  leaf0, leaf1  inner faces of the two door leaves
"""
import math
import random
import numpy as np
from geo import Mesh, V, norm, lerp, smooth, spline, fillet, rrect, offset2, area2, arclen, Chart
from materials import art_uv, art_aspect

DOORS = [-8.55, -2.85, 2.85, 8.55]
BAYS = [-5.7, 0.0, 5.7]
DW, DH = 0.75, 1.95
CUT = 9.3
WX = 1.465          # lining
PX = 1.425          # pillar face
CAV = 1.495
GX = 1.55
WY0, WY1, WH = 0.97, 1.86, 1.29
CY = 2.28           # ceiling
END = 11.15
CABF = 10.65        # header face of the procedural cab
KICK = 0.24
PITCH = 0.47
LX, LY = 0.90, 2.262   # lamp rows
RX, RY = 0.74, 2.06    # side rails
SX = 1.035             # top of the stanchions
MRY = 2.04             # centre rail
LAMP_PITCH, LAMP_LEN = 1.425, 1.18

# cove from the wall top to the lamp channel
COVE = fillet([(WX, DH), (1.462, 2.0), (1.10, 2.245), (1.01, 2.262)], [0, 0.06, 0.12, 0], 5)
COVE_L = arclen(COVE)


def cove_at(t):
    """Point, up-slope direction and inward normal at fraction t of the cove."""
    s = t * COVE_L[-1]
    i = int(np.clip(np.searchsorted(COVE_L, s) - 1, 0, len(COVE) - 2))
    f = (s - COVE_L[i]) / (COVE_L[i + 1] - COVE_L[i])
    p = lerp(COVE[i], COVE[i + 1], f)
    d = norm(COVE[i + 1] - COVE[i])
    return p, d, np.array([-d[1], d[0]])


def side(m, s):
    """Work on side s as if it were +x."""
    return m.move(sx=s)


def cove_frame(m, z, t, lift=0.0):
    p, d, n = cove_at(t)
    o = V(p[0] + n[0] * lift, p[1] + n[1] * lift, z)
    return m.frame(o, (0, 0, 1), (d[0], d[1], 0), (n[0], n[1], 0))


def wall(m, mat, x, z0, z1, y0, y1, **kw):
    """Flat lining on +x facing -x."""
    kw.setdefault('share', True)
    return m.quad(mat, (x, y0, z0), (x, y0, z1), (x, y1, z1), (x, y1, z0), (-1, 0, 0), uv=[(z0, y0), (z1, y0), (z1, y1), (z0, y1)], **kw)


def flat(m, mat, y, x0, x1, z0, z1, d=1, **kw):
    return m.quad(mat, (x0, y, z0), (x1, y, z0), (x1, y, z1), (x0, y, z1), (0, d, 0), uv=[(x0, z0), (x1, z0), (x1, z1), (x0, z1)], **kw)


def across(m, mat, z, x0, x1, y0, y1, d=-1, **kw):
    return m.quad(mat, (x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z), (0, 0, d), uv=[(x0, y0), (x1, y0), (x1, y1), (x0, y1)], **kw)


class Builder:
    def __init__(self):
        self.m = Mesh()
        self.rng = random.Random(951)
        self.lamps = []   # (centre, half extents) for the bake
        self.glass = []

    def vary(self):
        self.m.var = self.rng.random()

    def art(self, name, c, R, U, h, mat='decal', w=None, slot=0, lift=0.002):
        w = w or h * art_aspect(name)
        pt = self.m.decal(mat, c, R, U, w, h, uv=art_uv(name), lift=lift)
        pt.slot = slot
        return pt

    def side_art(self, s, name, x, y, z, h, **kw):
        """Artwork on wall s in true coordinates, so it is never mirrored."""
        return self.art(name, (s * x, y, z), (0, 0, s), (0, 1, 0), h, **kw)

    def cove_art(self, s, name, z, t, h, lift=0.004, **kw):
        p, d, n = cove_at(t)
        return self.art(name, (s * p[0], p[1], z), (0, 0, s), (s * d[0], d[1], 0), h, lift=lift, **kw)


# ------------------------------------------------------------------ shell

def floor(b, z0, z1, half=WX):
    m = b.m
    cuts = [z0]
    for d in DOORS:
        for c in (d - 0.95, d + 0.95):
            if z0 < c < z1: cuts.append(c)
    cuts.append(z1)
    for a, c in zip(cuts, cuts[1:]):
        mid = (a + c) / 2
        dark = any(abs(mid - d) < 0.95 for d in DOORS)
        flat(m, 'pad' if dark else 'floor', 0, -half, half, a, c, density=1.1)


def ceiling(b, z0, z1, lamps):
    m = b.m
    for s in (-1, 1):
        side(m, s)
        b.vary()
        m.sweep('ceil', COVE, z0, z1, (-1, -1, 0), soft=0.3)
        # lamp channel: a shallow trough with a bright lip
        m.sweep('trim', [(1.01, 2.262), (0.99, 2.262), (0.985, 2.275), (0.815, 2.275), (0.81, 2.262), (0.79, 2.262)], z0, z1, lambda p: (0.9 - p[0], -0.05, 0), soft=0.5, density=0.6)
        m.sweep('ceil', [(0.79, 2.262), (0.70, 2.275)], z0, z1, (0, -1, 0))
        # ventilation grille: longitudinal blades over a dark duct
        m.sweep('alu', [(0.70, 2.275), (0.69, 2.268), (0.675, 2.268), (0.67, 2.30)], z0, z1, lambda p: (0.6 - p[0], -0.1, 0), density=0.4)
        m.sweep('alu', [(0.49, 2.30), (0.485, 2.272), (0.47, 2.272), (0.46, CY)], z0, z1, lambda p: (0.6 - p[0], -0.1, 0), density=0.4)
        flat(m, 'duct', 2.30, 0.49, 0.67, z0, z1, -1, density=0.2)
        for i in range(9):
            x = 0.5 + i * 0.02
            m.sweep('vent', [(x - 0.006, 2.29), (x, 2.276), (x + 0.006, 2.29)], z0, z1, (0, -1, 0), mode='vert', n=max(1, int((z1 - z0) / 1.5)))
        for zc in lamps:
            a, c = zc - LAMP_LEN / 2, zc + LAMP_LEN / 2
            # diffuser with a gentle crown
            xs = np.linspace(-0.068, 0.068, 5)
            prof = [(LX + x, LY + 0.006 * (x / 0.068) ** 2) for x in xs]
            m.sweep('lamp', prof, a, c, (0, -1, 0), mode='vert')
            for z, d in ((a, -1), (c, 1)):
                m.box('darksteel', (LX - 0.08, LY - 0.002, z), (LX + 0.08, 2.275, z + d * 0.02), 0.0, skip='Y')
            b.lamps.append(((s * LX, LY - 0.01, zc), (0.068, LAMP_LEN / 2), 1.0))
        m.pop()
    b.vary()
    flat(m, 'ceil', CY, -0.46, 0.46, z0, z1, -1)


def lamp_centres(z0, z1):
    out = []
    for k in range(-9, 9):
        zc = (k + 0.5) * LAMP_PITCH
        if zc - LAMP_LEN / 2 > z0 - 0.6 and zc + LAMP_LEN / 2 < z1 + 0.6 and z0 <= zc < z1:
            out.append(zc)
    return out


def extrude_y(m, mat, prof, y0, y1, hint, **kw):
    """Extrude an (x, z) profile vertically."""
    # local (x, y, z) -> (x, z, y)
    M = np.array([[1, 0, 0, 0], [0, 0, 1, 0], [0, 1, 0, 0], [0, 0, 0, 1]], float)
    m.push(M)
    h = (lambda p: (lambda q: (q[0], q[2], q[1]))(hint(np.array([p[0], p[2], p[1]])))) if callable(hint) else (hint[0], hint[2], hint[1])
    ch = m.sweep(mat, prof, y0, y1, h, **kw)
    m.pop()
    return ch


def pillar(b, z, d):
    """Door pillar on +x. z is the door edge; d points away from the door."""
    m = b.m
    b.vary()
    P = lambda x, o: (x, z + d * o)
    # full section: jamb, chamfer, face
    full = fillet([P(CAV, 0), P(PX + 0.075, 0), P(PX, 0.075), P(PX, 0.40)], [0, 0.012, 0.02, 0], 3)
    # notched section where the grab bar sits
    notch = fillet([P(CAV, 0), P(PX + 0.085, 0), P(PX + 0.085, 0.085), P(PX, 0.085), P(PX, 0.40)], [0, 0.01, 0.03, 0.012, 0], 3)
    hint = lambda p: (p[0] - PX - 0.2, 0, p[2] - (z + d * 0.2))
    y0, y1 = 0.62, 1.62
    # kick plate with a flared foot
    foot = offset2(full if area2(np.vstack([full, P(PX + 0.3, 0.3)])) > 0 else full[::-1], -0.018, closed=False)
    if area2(np.vstack([full, P(PX + 0.3, 0.3)])) <= 0: foot = foot[::-1]
    extrude_y(m, 'brush', full, 0.03, KICK, hint)
    A = np.c_[foot[:, 0], np.zeros(len(foot)), foot[:, 1]]
    B = np.c_[full[:, 0], np.full(len(full), 0.03), full[:, 1]]
    m.band('brush', A, B, lambda G: np.stack([G[..., 0] - PX - 0.2, np.ones(G.shape[:2]) * 0.2, G[..., 2] - (z + d * 0.2)], -1), closed=False, mode='vert')
    # the flat face is one chart; the corner sections are separate
    za, zb = sorted((z + d * 0.1, z + d * 0.40))
    wall(m, 'wall', PX, za, zb, KICK, DH + 0.01)
    fullc, notchc = np.vstack([full[:-1], P(PX, 0.1)]), np.vstack([notch[:-1], P(PX, 0.1)])
    extrude_y(m, 'wall', fullc, KICK, y0, hint)
    extrude_y(m, 'wall', notchc, y0, y1, hint)
    extrude_y(m, 'wall', fullc, y1, DH + 0.01, hint)
    # shelves closing the notch
    cap = np.array([P(PX + 0.075, 0), P(PX + 0.09, 0), P(PX + 0.09, 0.09), P(PX, 0.09), P(PX, 0.075)])
    for y, s in ((y0, 1), (y1, -1)):
        m.poly('wall', cap, lambda q, y=y: np.c_[q[:, 0], np.full(len(q), y), q[:, 1]], (0, s, 0), mode='vert')
    # grab bar, bowed slightly out of the notch
    bx, bz = P(PX + 0.045, 0.045)
    path = spline([(bx, y0 - 0.01, bz), (bx - 0.012, lerp(y0, y1, 0.3), bz - d * 0.012), (bx - 0.012, lerp(y0, y1, 0.7), bz - d * 0.012), (bx, y1 + 0.01, bz)], 3)
    m.tube('steel', path, 0.015, 10)
    for y, s in ((y0, 1), (y1, -1)):
        m.lathe('steel', (bx, y, bz), (0, s, 0), [(0.028, 0), (0.026, 0.008), (0.016, 0.02)], 10)
    # step back to the lining
    across(m, 'brush', z + d * 0.40, PX, WX, 0, KICK, d, mode='vert')
    across(m, 'wall', z + d * 0.40, PX, WX, KICK, DH, d, mode='vert')
    # door pocket
    deep = z + d * 0.78
    m.quad('rubber', (CAV - 0.012, 0, z), (CAV - 0.012, 0, deep), (CAV - 0.012, DH, deep), (CAV - 0.012, DH, z), (1, 0, 0), mode='vert')
    m.quad('rubber', (1.56, 0, z), (1.56, 0, deep), (1.56, DH, deep), (1.56, DH, z), (-1, 0, 0), mode='vert')
    across(m, 'rubber', deep, CAV - 0.012, 1.56, 0, DH, -d, mode='vert')
    m.box('rubber', (CAV - 0.014, 0, z), (CAV + 0.004, DH, z - d * 0.012), 0, skip='yYX')


def kick(m, z0, z1, x=WX):
    m.sweep('brush', [(x - 0.02, 0), (x - 0.004, 0.03), (x - 0.004, KICK), (x, KICK + 0.006)], z0, z1, (-1, 0.3, 0), soft=0.5)


def window(b, zc):
    m = b.m
    b.vary()
    z0, z1 = zc - 1.7, zc + 1.7
    hole = (zc - WH, WY0, zc + WH, WY1)
    mp = lambda x: (lambda q: np.c_[np.full(len(q), x), q[:, 1], q[:, 0]])
    inner = rrect(*hole, 0.09, 5)
    rim = rrect(hole[0] - 0.03, hole[1] - 0.03, hole[2] + 0.03, hole[3] + 0.03, 0.12, 5)
    # one chart for the whole wall so decals share it
    ch = Chart(z1 - z0, DH - 0.85, 1.0, lo=(z0, 0.85))
    kw = dict(chart=ch, share=True)
    wall(m, 'wall', WX, z0, z1, 0.85, hole[1] - 0.03, **kw)
    wall(m, 'wall', WX, z0, z1, hole[3] + 0.03, DH, **kw)
    wall(m, 'wall', WX, z0, hole[0] - 0.03, hole[1] - 0.03, hole[3] + 0.03, **kw)
    wall(m, 'wall', WX, hole[2] + 0.03, z1, hole[1] - 0.03, hole[3] + 0.03, **kw)
    # corner fills
    k = 6
    corners = [(hole[2] + 0.03, hole[1] - 0.03), (hole[2] + 0.03, hole[3] + 0.03), (hole[0] - 0.03, hole[3] + 0.03), (hole[0] - 0.03, hole[1] - 0.03)]
    for i, c in enumerate(corners):
        m.poly('wall', np.vstack([c, rim[i * k:(i + 1) * k]]), mp(WX), (-1, 0, 0), chart=ch)
    # rolled reveal into a rubber gasket
    mid = rrect(hole[0] - 0.008, hole[1] - 0.008, hole[2] + 0.008, hole[3] + 0.008, 0.098, 5)
    G = np.array([mp(WX)(rim), mp(WX + 0.012)(mid), mp(WX + 0.035)(inner)])
    G = np.concatenate([G, G[:, :1]], 1)
    tow = lambda G: np.stack([-np.ones(G.shape[:2]) * 0.6, 1.4 - G[..., 1], zc - G[..., 2]], -1)
    m.grid('wall', G, tow, closed=True, density=0.5)
    g2 = rrect(hole[0] + 0.012, hole[1] + 0.012, hole[2] - 0.012, hole[3] - 0.012, 0.08, 5)
    G = np.array([mp(WX + 0.035)(inner), mp(WX + 0.05)(g2), mp(GX - 0.015)(g2), mp(GX)(inner)])
    G = np.concatenate([G, G[:, :1]], 1)
    m.grid('rubber', G, tow, closed=True, mode='vert')


# ------------------------------------------------------------------ seats

SEAT = spline([(1.035, 0.365), (1.005, 0.385), (0.998, 0.415), (1.015, 0.445), (1.07, 0.458), (1.16, 0.452), (1.26, 0.438),
               (1.325, 0.452), (1.362, 0.50), (1.382, 0.58), (1.395, 0.68), (1.412, 0.78), (1.43, 0.86), (1.448, 0.905), (1.468, 0.918)], 2)


def seat(b, zc, mat):
    m = b.m
    b.vary()
    t = np.gradient(SEAT, axis=0); t = norm(t)
    n2 = np.stack([-t[:, 1], t[:, 0]], 1)
    L = arclen(SEAT); f = L / L[-1]
    cols = np.array([-1, -0.95, -0.75, -0.4, 0, 0.4, 0.75, 0.95, 1])
    G = np.zeros((len(SEAT), len(cols), 3))
    for i, (p, n) in enumerate(zip(SEAT, n2)):
        body = float(smooth(0.12, 0.3, f[i]) * (1 - smooth(0.9, 1.0, f[i])))
        back = float(smooth(0.55, 0.75, f[i]))
        for j, c in enumerate(cols):
            dish = (0.004 + 0.003 * back) * c * c * body
            q = p + n * dish
            G[i, j] = (q[0], q[1], zc + c * PITCH / 2)
    uv = np.stack(np.meshgrid(L, cols * PITCH / 2, indexing='ij'), -1)
    m.grid(mat, G, (-0.5, 1, 0), uv=uv, density=1.3)


def cheek(b, z, out):
    """Moulded end panel of a bench; `out` points away from the bench."""
    m = b.m
    top = spline([(1.47, 0.95), (1.43, 0.945), (1.40, 0.90), (1.365, 0.76), (1.335, 0.63), (1.29, 0.55), (1.21, 0.515), (1.10, 0.515), (1.0, 0.52), (0.972, 0.50)], 2)
    o = np.vstack([top, fillet([(0.972, 0.50), (0.965, 0.40), (1.0, 0.375), (1.47, 0.33)], [0, 0.03, 0.02, 0], 3)[1:]])
    # local frame: x = world x, y = world y, z = out
    th = 0.045
    m.frame((0, 0, z), (1, 0, 0), (0, 1, 0), (0, 0, out))
    m.slab('cheek', o, th, 0.014, 3, back=True, density=1.2)
    m.pop()


def bench(b, zc):
    m = b.m
    n = 7
    h = n * PITCH / 2
    for i in range(n):
        seat(b, zc - h + (i + 0.5) * PITCH, 'reserved' if i in (0, n - 1) else 'seat')
    # plinth
    m.sweep('darksteel', [(1.035, 0.372), (1.07, 0.36)], zc - h, zc + h, (-0.3, -1, 0), mode='vert')
    for k in range(3):
        a, c = zc - h + k * 2 * h / 3, zc - h + (k + 1) * 2 * h / 3
        b.vary()
        wall(m, 'brush', 1.07, a + 0.003, c - 0.003, 0, 0.362, share=False)
    wall(m, 'seam', 1.075, zc - h, zc + h, 0, 0.362, share=False, mode='vert')
    for o in (-1, 1):
        z = zc + o * h
        cheek(b, z, o)
        m.box('brush', (1.07, 0, z), (WX, 0.37, z + o * 0.03), 0.008, skip='yYX')
        stanchion(b, z + o * 0.022)


def stanchion(b, z):
    """Rises from the cheek, is braced to the wall, then curves inward and up into the ceiling."""
    m = b.m
    pts = [(1.005, 0.50), (1.05, 0.95), (1.105, 1.40), (1.125, 1.56), (1.115, 1.66), (1.06, 1.78), (SX + 0.005, 1.90), (SX, 2.02), (SX, 2.27)]
    path = spline(pts, 4)
    m.tube('steel', np.c_[path, np.full(len(path), z)], 0.017, 10)
    m.lathe('steel', (1.006, 0.515, z), (0.1, 1, 0), [(0.026, 0), (0.024, 0.02), (0.018, 0.035)], 10)
    m.lathe('trim', (SX, 2.262, z), (0, -1, 0), [(0.035, 0), (0.03, 0.01), (0.018, 0.022)], 10)
    m.tube('steel', [(SX, RY - 0.03, z), (SX, RY + 0.03, z)], 0.021, 10, caps=True)
    # brace to the wall beside the window
    m.tube('steel', [(1.125, 1.56, z), (WX, 1.56, z)], 0.014, 8)
    m.lathe('steel', (WX, 1.56, z), (-1, 0, 0), [(0.032, 0), (0.03, 0.01), (0.015, 0.025)], 10)


# ------------------------------------------------------------------ rails and straps

GRIP = fillet([(0, 0.0), (0.085, -0.135), (-0.085, -0.135)], [0.03, 0.028, 0.028], 3, closed=True)


def strap(b, x, y, z, drop=0.18):
    m = b.m
    r = b.rng
    yaw = r.uniform(-0.35, 0.35)
    sw, sw2 = r.uniform(-0.05, 0.05), r.uniform(-0.04, 0.04)
    c, s = math.cos(yaw), math.sin(yaw)
    # local x across the grip (mostly along world x), y up
    M = np.array([[c, sw, s, x], [-sw * c, 1, sw2, y], [-s, sw2, c, z], [0, 0, 0, 1]], float)
    m.push(M)
    b.vary()
    top = -drop
    # webbing in a V over the rail; the rail runs along world z
    for k in (-1, 1):
        a = V(0, 0.0, k * 0.019); e = V(0, top + 0.06, k * 0.004)
        w = V(0.011, 0, 0)
        for f in (-1, 1):
            m.quad('web', a - w, a + w, e + w, e - w, (0, 0, f), mode='vert')
    m.box('grip', (-0.014, top - 0.005, -0.009), (0.014, top + 0.07, 0.009), 0.0, skip='y')
    # grip: flattened rounded section
    g = GRIP
    k = len(g)
    T = norm(np.roll(g, -1, 0) - np.roll(g, 1, 0))
    O = np.stack([T[:, 1], -T[:, 0]], 1)
    if area2(g) < 0: O = -O
    sec = [(1, 0), (0.5, 1), (-0.5, 1), (-1, 0), (-0.5, -1), (0.5, -1), (1, 0)]
    G, N = [], []
    for i in list(range(k)) + [0]:
        thick = 0.014 if g[i, 1] < -0.11 else 0.011
        G.append([(g[i, 0] + O[i, 0] * u * thick, top - 0.01 + g[i, 1] + O[i, 1] * u * thick, v * 0.011) for u, v in sec])
        N.append([norm((O[i, 0] * u, O[i, 1] * u, v * 0.9)) for u, v in sec])
    m.grid('grip', np.array(G), N=np.array(N), mode='vert')
    m.pop()


def hanger(m, x, y, z):
    m.tube('steel', [(x, y, z), (x, CY, z)], 0.013, 8)
    m.lathe('darksteel', (x, y - 0.02, z), (0, 1, 0), [(0.0, 0.0), (0.024, 0.008), (0.024, 0.04), (0.015, 0.09)], 8)
    m.lathe('trim', (x, CY, z), (0, -1, 0), [(0.035, 0), (0.03, 0.008), (0.014, 0.014)], 10)


def side_rail(b, zc):
    """Grab rail over a bench, carried between its two stanchions."""
    h = 7 * PITCH / 2 + 0.022
    b.m.rod('steel', [(SX, RY, zc - h), (RX, RY, zc - h + 0.15), (RX, RY, zc + h - 0.15), (SX, RY, zc + h)], 0.017, 0.12, 10, 5)


def end_rail(b, z1):
    """U-shaped grab rail under the lamps, from the outer doorway to the end of the car."""
    m = b.m
    z0, z1 = 8.45, z1 - 0.25
    for s in (-1, 1):
        x = s * SX
        m.rod('steel', [(x, 2.27, z0), (x, RY + 0.04, z0), (x, RY + 0.04, z1), (x, 2.27, z1)], 0.017, 0.07, 10, 4)
        for z in (z0, z1):
            m.lathe('trim', (x, 2.262, z), (0, -1, 0), [(0.03, 0), (0.027, 0.008), (0.018, 0.016)], 10)


def centre_pole(b, z):
    m = b.m
    m.tube('steel', [(0, 0.1, z), (0, 0.62, z)], 0.019, 12)
    m.tube('steel', [(0, 1.9, z), (0, CY, z)], 0.019, 12)
    m.lathe('steel', (0, 0, z), (0, 1, 0), [(0.048, 0), (0.046, 0.02), (0.03, 0.13), (0.02, 0.15)], 12)
    m.lathe('steel', (0, CY, z), (0, -1, 0), [(0.045, 0), (0.04, 0.015), (0.02, 0.08)], 12)
    m.lathe('steel', (0, 0.58, z), (0, 1, 0), [(0.02, 0), (0.03, 0.06), (0.036, 0.1), (0.0, 0.12)], 10)
    m.lathe('steel', (0, 1.94, z), (0, -1, 0), [(0.02, 0), (0.03, 0.06), (0.036, 0.1), (0.0, 0.12)], 10)
    for i in range(3):
        a = i * 2 * math.pi / 3 + math.pi / 6
        t = np.linspace(0, 1, 17)
        r = 0.012 + 0.095 * np.sin(math.pi * t) ** 0.6 * (0.8 + 0.4 * t)
        y = lerp(0.64, 1.88, t)
        m.tube('steel', np.c_[np.cos(a) * r, y, z + np.sin(a) * r], 0.015, 8)


# ------------------------------------------------------------------ displays and fittings

def trapezoid(w, h, r, flare=0.07, seg=4):
    return fillet([(-w / 2 + flare, -h / 2), (w / 2 - flare, -h / 2), (w / 2, h / 2), (-w / 2, h / 2)], r, seg, closed=True)


def door_head(b, s, d):
    m = b.m
    side(m, s)
    flat(m, 'trim', DH - 0.002, PX + 0.01, CAV, d - DW, d + DW, -1, density=0.5)
    m.box('amber', (1.45, DH - 0.008, d - 0.08), (1.47, DH, d + 0.08), 0, skip='Y')
    # sill
    flat(m, 'sill', 0.006, 1.40, CAV, d - DW, d + DW, 1, density=0.6)
    wall(m, 'alu', 1.40, d - DW, d + DW, 0, 0.006, share=False, mode='vert')
    # moulded housing and black bezel
    t = 0.5
    cove_frame(m, d, t, -0.02)
    m.slab('ceil', trapezoid(1.86, 0.30, 0.06), 0.035, 0.012, 3, density=0.8)
    m.frame((0, 0, 0.035), (1, 0, 0), (0, 1, 0), (0, 0, 1))
    m.slab('bezel', trapezoid(1.76, 0.255, 0.045, 0.06), 0.006, 0.004, 1, mode='vert')
    m.pop(); m.pop()
    speaker(m, d + s * 1.2, 0.5)
    m.pop()
    p, dd, n = cove_at(t)
    w = 1.50
    pt = m.decal('screen', (s * p[0], p[1], d), (0, 0, s), (s * dd[0], dd[1], 0), w, w * 128 / 1000, lift=0.023)
    pt.slot = 1 if s > 0 else 2
    b.cove_art(s, 'cctv', d - s * 1.12, 0.5, 0.14, mat='print', lift=0.003)


def speaker(m, z, t):
    cove_frame(m, z, t, -0.01)
    m.slab('speaker', rrect(-0.07, -0.045, 0.07, 0.045, 0.02, 3), 0.014, 0.004, 1, mode='vert')
    m.pop()


def hung_display(b, z):
    m = b.m
    m.box('trim', (-0.5, 2.07, z - 0.05), (0.5, CY, z + 0.05), 0.02, skip='Y', mode='map')
    for f in (-1, 1):
        across(m, 'bezel', z + f * 0.052, -0.46, 0.46, 2.095, 2.235, f, mode='vert')
        pt = m.decal('led', (0, 2.165, z + f * 0.052), (f, 0, 0), (0, 1, 0), 0.88, 0.124, lift=0.002)
        pt.slot = 3


def pillar_art(b, s, z, d, code, pcu=True):
    """Fittings on the pillar face. The communication unit sits to the viewer's right of each door."""
    zc = z + d * 0.25
    b.side_art(s, 'code0', PX, 1.90, z + d * 0.14, 0.04, mat='print', slot=8 + code)
    if d == s:
        b.side_art(s, 'unlock', PX, 1.765, zc + d * 0.03, 0.25, mat='print')
        if pcu: b.side_art(s, 'pcu', PX, 1.32, zc + d * 0.03, 0.5)
    elif (code + code // 4) % 2 == 0:
        b.side_art(s, 'campaign', PX, 1.75, zc + d * 0.03, 0.2, mat='print')


# ------------------------------------------------------------------ modules

def core():
    b = Builder(); m = b.m
    floor(b, -CUT, CUT)
    ceiling(b, -CUT, CUT, lamp_centres(-CUT, CUT))
    for s in (-1, 1):
        for k, zc in enumerate(BAYS):
            side(m, s)
            pillar(b, zc - 2.1, 1); pillar(b, zc + 2.1, -1)
            window(b, zc); bench(b, zc); side_rail(b, zc)
            m.pop()
            for o in (-1, 1):
                di = k + (o > 0)
                pillar_art(b, s, zc + o * 2.1, -o, di + (4 if s > 0 else 0))
                zz = zc + o * (WH + 0.205)
                b.side_art(s, 'care' if (k + (o > 0) + (s > 0)) % 2 else 'care2', WX, 1.20, zz, 0.44)
                if (k + (o > 0) + (s > 0)) % 3 == 0:
                    b.side_art(s, 'map', WX, 1.74, zz, 0.22, mat='print')
                else:
                    b.side_art(s, 'bans', WX, 1.80, zz, 0.095, mat='print')
                    if (k + (s > 0)) % 2: b.side_art(s, 'notice', WX, 1.52, zc + o * (WH + 0.19), 0.13)
            side(m, s); speaker(m, zc + s * 0.3, 0.5); m.pop()
            for i in range(-3, 4):
                strap(b, s * RX, RY, zc + i * 0.45)
        for d in DOORS:
            door_head(b, s, d)
            if (d > 0) == (s > 0):
                m.lathe('trim', (s * 0.25, CY, d + 0.6), (0, -1, 0), [(0.07, 0), (0.065, 0.012), (0.05, 0.015)], 12)
                m.lathe('dome', (s * 0.25, CY - 0.012, d + 0.6), (0, -1, 0), [(0.05 * math.cos(a), 0.05 * math.sin(a)) for a in np.linspace(0, 1.57, 5)], 12)
    # centre rail
    m.rod('steel', [(0, CY, -CUT + 0.02), (0, MRY, -CUT + 0.02), (0, MRY, CUT - 0.02), (0, CY, CUT - 0.02)], 0.018, 0.08, 10, 4)
    for zc in BAYS:
        for o in (-1.5, 0.0, 1.5):
            if zc == 0 and o < 0: o = -1.6
            hanger(m, 0, MRY, zc + o)
        for i in range(-4, 5):
            z = zc + i * 0.5 + 0.25
            if zc == 0 and abs(z + 1.0) < 0.2: continue
            if i == 4: continue
            strap(b, 0, MRY, z, 0.24 if i == 1 else 0.16)
    for e in (-1, 1):
        hanger(m, 0, MRY, e * 8.55)
        for z in (8.0, 8.35, 8.75, 9.1):
            strap(b, 0, MRY, e * z, 0.16)
    # only the two inner doorways of each car have a centre pole
    for d in DOORS[1:3]:
        centre_pole(b, d)
    hung_display(b, -1.0)
    return b


def perch(b, zc, half=0.5):
    """Two rounded pads in a steel frame, leaning out from the +x wall."""
    m = b.m
    # section in (x, y) from the lower lip over the crown to the wall
    ang = np.linspace(0.1, 1.0, 13)
    sec = np.c_[1.63 - 0.30 * np.cos(ang), 0.64 + 0.30 * np.sin(ang)]
    sec = np.vstack([[sec[0, 0] + 0.012, sec[0, 1] - 0.012], sec])
    t = norm(np.gradient(sec, axis=0)); n2 = np.stack([-t[:, 1], t[:, 0]], 1)
    under = np.vstack([sec, [(1.47, 0.89), (1.47, 0.80), (1.43, 0.80), (1.39, 0.72), (1.37, 0.648)]])
    m.sweep('alu', np.vstack([under, under[:1]]), zc - half, zc + half, lambda p: (p[0] - 1.40, p[1] - 0.78, 0), soft=0.5, density=1.0)
    for o in (-1, 1):
        m.poly('alu', under, lambda q, o=o: np.c_[q, np.full(len(q), zc + o * half)], (0, 0, o), mode='vert')
    pad = sec[2:-1] + n2[2:-1] * 0.006
    for o in (-1, 1):
        a, c = sorted((zc + o * 0.018, zc + o * (half - 0.025)))
        zs = np.array([a, a + 0.008, (a + c) / 2, c - 0.008, c])
        G = np.zeros((len(pad), 5, 3))
        for j, z in enumerate(zs):
            inset = 0.008 if j in (0, 4) else 0
            G[:, j, :2] = pad - n2[2:-1] * inset; G[:, j, 2] = z
        b.vary()
        m.grid('perch', G, (-1, 0.5, 0), density=1.3)
        for i, dd in ((0, -1), (-1, 1)):
            e = np.c_[sec[2:-1][i][None].repeat(5, 0), zs]
            m.band('perch', G[i], e, (dd * t[2][0], dd * t[2][1], 0), closed=False, mode='vert')
    # bracket under the middle
    for o in (-0.6, 0.6): m.box('alu', (1.40, 0.74, zc + o * half - 0.02), (WX, 0.81, zc + o * half + 0.02), 0.005)


CAB_FACE = 10.80   # front of the end cabinets
CAB_IN = 0.97      # inner face of the cabinets


def cabinet(b, s):
    """Deep equipment cabinet beside the gangway, on side s of the +z end."""
    m = b.m
    side(m, s)
    b.vary()
    prof = fillet([(WX, CAB_FACE), (CAB_IN, CAB_FACE), (CAB_IN, END)], [0, 0.07, 0], 5)
    hint = lambda p: (p[0] - 1.25, 0, p[2] - 11.05)
    extrude_y(m, 'brush', prof, 0, KICK, hint)
    fire = s < 0
    if fire:
        # recessed extinguisher locker in the front face
        x0, x1, y0, y1 = 1.15, 1.38, 0.30, 0.92
        corner = prof[1:]
        extrude_y(m, 'wall', corner, KICK, DH, hint)
        ch = Chart(0.5, DH, 1.0, lo=(1.0, 0))
        for a, c, e, f in ((CAB_IN + 0.07, x0, KICK, DH), (x1, WX, KICK, DH), (x0, x1, KICK, y0), (x0, x1, y1, DH)):
            across(m, 'wall', CAB_FACE, a, c, e, f, -1, chart=ch, share=True)
        zb = CAB_FACE + 0.2
        across(m, 'cabinet', zb, x0, x1, y0, y1, -1, density=0.6)
        wall(m, 'cabinet', x1, CAB_FACE, zb, y0, y1, share=False, density=0.5)
        m.quad('cabinet', (x0, y0, CAB_FACE), (x0, y0, zb), (x0, y1, zb), (x0, y1, CAB_FACE), (1, 0, 0), density=0.5)
        flat(m, 'cabinet', y0, x0, x1, CAB_FACE, zb, 1, density=0.5)
        flat(m, 'cabinet', y1, x0, x1, CAB_FACE, zb, -1, density=0.5)
        cx, cz = 1.265, CAB_FACE + 0.11
        m.lathe('red', (cx, y0 + 0.01, cz), (0, 1, 0), [(0.07, 0), (0.072, 0.02), (0.072, 0.40), (0.06, 0.45), (0.025, 0.47)], 14)
        m.lathe('steel', (cx, y0 + 0.48, cz), (0, 1, 0), [(0.02, 0), (0.02, 0.05), (0.0, 0.06)], 8)
        m.box('rubber', (cx - 0.06, y0 + 0.53, cz - 0.01), (cx + 0.05, y0 + 0.55, cz + 0.01), 0)
        m.rod('rubber', [(cx + 0.02, y0 + 0.51, cz), (cx + 0.09, y0 + 0.48, cz), (cx + 0.09, y0 + 0.15, cz)], 0.01, 0.04, 6)
        for y in (0.42, 0.8):
            m.box('rubber', (x1 - 0.01, y, CAB_FACE - 0.012), (x1 + 0.02, y + 0.06, CAB_FACE + 0.01), 0.003)
        b.glass.append([(-x1, y0, CAB_FACE + 0.004), (-x0, y0, CAB_FACE + 0.004), (-x0, y1, CAB_FACE + 0.004), (-x1, y1, CAB_FACE + 0.004)])
    else:
        extrude_y(m, 'wall', prof, KICK, DH, hint, share=True)
    # grab rail on the front, near the corner
    gx = 1.085
    m.rod('steel', [(gx, 0.6, CAB_FACE), (gx, 0.6, CAB_FACE - 0.06), (gx, 1.62, CAB_FACE - 0.06), (gx, 1.62, CAB_FACE)], 0.015, 0.04, 10, 4)
    for y in (0.6, 1.62):
        m.lathe('steel', (gx, y, CAB_FACE), (0, 0, -1), [(0.03, 0), (0.028, 0.01), (0.016, 0.025)], 10)
    for y in (0.5, 1.1, 1.7):
        m.lathe('steel', (1.425, y, CAB_FACE), (0, 0, -1), [(0.012, 0), (0.011, 0.005), (0, 0.007)], 8)
    m.pop()
    R = (-1, 0, 0)
    if fire:
        b.art('fire', (-1.265, 1.04, CAB_FACE), R, (0, 1, 0), 0.16)
        b.art('extlabel', (-1.265, 0.55, CAB_FACE + 0.11 - 0.073), R, (0, 1, 0), 0.1)
    else:
        b.art('plate', (1.26, 1.82, CAB_FACE), R, (0, 1, 0), 0.1)


def arch(hw, top, r, z, seg=6):
    pts = [(hw, 0.0)]
    for i in range(seg + 1):
        a = math.pi / 2 * i / seg; pts.append((hw - r + r * math.cos(a), top - r + r * math.sin(a)))
    for i in range(seg + 1):
        a = math.pi / 2 + math.pi / 2 * i / seg; pts.append((-hw + r + r * math.cos(a), top - r + r * math.sin(a)))
    pts.append((-hw, 0.0))
    return np.array([(x, y, z) for x, y in pts])


def header(m, z, y0):
    """Bulkhead closing the ceiling section above y0."""
    right = [(WX + 0.02, y0), (WX + 0.02, 2.06), (1.12, 2.33)]
    pts = right + [(-x, y) for x, y in right[::-1]]
    return m.poly('wall', pts, lambda q: np.c_[q, np.full(len(q), z)], (0, 0, -1), share=True)


def end_common(b, z1, wx=WX):
    m = b.m
    floor(b, CUT, z1)
    ceiling(b, CUT, z1, [10.0] if z1 > 10.7 else [])
    for s in (-1, 1):
        side(m, s)
        pillar(b, CUT, 1)
        b.vary(); b.wall_var = m.var
        wall(m, 'wall', wx, CUT + 0.4, z1, KICK, DH + 0.01)
        kick(m, CUT + 0.4, z1, wx)
        m.pop()


def gangway_end():
    b = Builder(); m = b.m
    end_common(b, CAB_FACE)
    end_rail(b, CAB_FACE)
    for s in (-1, 1):
        cabinet(b, s)
        pillar_art(b, s, CUT, 1, 3 + (4 if s > 0 else 0), pcu=False)
    HY = 2.06
    b.vary()
    header(m, CAB_FACE, HY)
    for s in (-1, 1):
        across(m, 'wall', CAB_FACE, s * CAB_IN, s * (WX + 0.02), DH - 0.01, HY, -1)
    zf = END - 0.08
    flat(m, 'ceil', HY, -CAB_IN, CAB_IN, CAB_FACE, zf, -1)
    for s in (-1, 1):
        m.quad('wall', (s * CAB_IN, DH, CAB_FACE), (s * CAB_IN, DH, zf), (s * CAB_IN, HY, zf), (s * CAB_IN, HY, CAB_FACE), (-s, 0, 0), mode='vert')
    for x in (-0.45, 0.45):
        m.lathe('spot', (x, HY - 0.003, CAB_FACE + 0.13), (0, -1, 0), [(0.035, 0), (0.03, 0.004), (0, 0.005)], 12)
        b.lamps.append(((x, HY - 0.02, CAB_FACE + 0.13), (0.05, 0.05), 4.0))
    b.art('num0', (-0.4, 2.165, CAB_FACE), (-1, 0, 0), (0, 1, 0), 0.1, mat='print', slot=4)
    # gangway portal
    gw, gh = 0.88, 1.98
    outer = arch(CAB_IN + 0.01, HY + 0.01, 0.02, zf)
    inner = arch(gw, gh, 0.22, zf)
    m.band('wall', outer, inner, (0, 0, -1), closed=False)
    tow = lambda G: np.stack([-G[..., 0], np.minimum(0, 1.2 - G[..., 1]), np.zeros(G.shape[:2])], -1)
    m.band('bellows', inner, arch(gw, gh, 0.22, END), tow, closed=False, density=0.6)
    # bellows; each half stops at the joint
    zs = np.linspace(END, 11.405, 11)
    G = np.array([arch(gw + (0.035 if i % 2 else 0.0), gh + (0.025 if i % 2 else 0), 0.22, z) for i, z in enumerate(zs)])
    m.grid('bellows', G, tow, density=0.5)
    flat(m, 'floor', 0, -CAB_IN, CAB_IN, CAB_FACE, zf)
    flat(m, 'tread', 0.004, -gw - 0.05, gw + 0.05, zf - 0.12, 11.405, 1, density=0.7)
    # right-hand perch with the map printed on the wall
    side(m, -1); perch(b, 10.27, 0.46); m.pop()
    b.side_art(-1, 'map', WX, 1.68, 10.36, 0.42, mat='print')
    return b


def end_perch(host):
    b = Builder(); b.m.planes = list(host.m.planes); b.m.var = host.wall_var
    perch(b, 10.27, 0.46)
    b.side_art(1, 'pcu', PX, 1.32, CUT + 0.28, 0.5)
    b.side_art(1, 'bans', WX, 1.80, 10.25, 0.13, mat='print')
    return b


def end_chair(host):
    b = Builder(); m = b.m; m.planes = list(host.m.planes); m.var = host.wall_var
    x, z0, z1, y = WX, 9.85, 10.5, 0.8
    m.rod('steel', [(x, y, z0), (x - 0.06, y, z0), (x - 0.06, y, z1), (x, y, z1)], 0.016, 0.04, 10, 4)
    for xx, z in ((x, z0), (x, z1)):
        m.lathe('steel', (xx, y, z), (-1, 0, 0), [(0.03, 0), (0.028, 0.01), (0.017, 0.025)], 10)
    # the communication unit sits lower beside a wheelchair bay
    b.side_art(1, 'pcu', WX, 1.15, 10.3, 0.5)
    b.side_art(1, 'map', WX, 1.7, 9.95, 0.3, mat='print')
    b.art('wheel', (1.2, 1.82, CAB_FACE), (-1, 0, 0), (0, 1, 0), 0.13)
    return b


def cab_end():
    b = Builder(); m = b.m
    end_common(b, CABF, WX - 0.006)
    end_rail(b, CABF)
    # one shorter pair of lamps
    for s in (-1, 1):
        side(m, s)
        m.sweep('lamp', [(LX + x, LY + 0.012 * (x / 0.068) ** 2) for x in np.linspace(-0.068, 0.068, 5)], 9.55, 10.45, (0, -1, 0), mode='vert')
        b.lamps.append(((s * LX, LY - 0.01, 10.0), (0.068, 0.45), 1.0))
        perch(b, 10.17, 0.38)
        m.pop()
        pillar_art(b, s, CUT, 1, 3 + (4 if s > 0 else 0))
        b.side_art(s, 'pcu', WX - 0.006, 1.4, 10.2, 0.5)
    # header in front of the procedural one
    z = CABF - 0.01
    header(m, z, 1.90)
    flat(m, 'wall', 1.90, -1.40, 1.40, z, CABF + 0.02, -1, mode='vert')
    R = (-1, 0, 0)
    b.art('plate', (0.36, 2.08, z), R, (0, 1, 0), 0.14)
    b.art('exit', (0.0, 2.08, z), R, (0, 1, 0), 0.13)
    b.art('num0', (-0.34, 2.08, z), R, (0, 1, 0), 0.1, mat='print', slot=4)
    return b


def leaf(flip):
    """Inner skin of a door leaf. Leaf space: inner face at x=-0.018, meeting edge at z=-0.375."""
    b = Builder(); m = b.m
    a, c = -0.36, 0.375
    h0, h1, y0, y1 = -0.275, 0.325, 0.78, 1.90
    x = -0.021
    Z = (lambda z: -z) if flip else (lambda z: z)
    mp = lambda xx: (lambda q: np.c_[np.full(len(q), xx), q[:, 1], Z(q[:, 0])])
    def q(mat, za, zb, ya, yb, xx=x):
        m.poly(mat, [(za, ya), (zb, ya), (zb, yb), (za, yb)], mp(xx), (-1, 0, 0))
    q('brush', a, c, 0.005, KICK)
    q('door', a, c, KICK, y0)
    q('door', a, c, y1, DH)
    q('door', a, h0, y0, y1)
    q('door', h1, c, y0, y1)
    o = rrect(h0 - 0.018, y0 - 0.018, h1 + 0.018, y1 + 0.018, 0.045, 3)
    i = rrect(h0, y0, h1, y1, 0.03, 3)
    m.ring('rubber', o, i, mp(x - 0.002), (-1, 0, 0), mode='vert')
    m.band('rubber', mp(x - 0.002)(i), mp(-0.004)(i), lambda G: np.stack([np.zeros(G.shape[:2]), 1.35 - G[..., 1], Z(0.025) - G[..., 2]], -1), mode='vert')
    # yellow strip across the top of the glass
    zc = Z((h0 + h1) / 2)
    m.decal('decal', (-0.006, y1 - 0.02, zc), (0, 0, 1), (0, 1, 0), h1 - h0, 0.036, uv=art_uv('clear1' if flip else 'clear0'), lift=0)
    return b


def build():
    end = gangway_end()
    return {'core': core(), 'end': end, 'perch': end_perch(end), 'chair': end_chair(end), 'cab': cab_end(), 'leaf0': leaf(False), 'leaf1': leaf(True)}


if __name__ == '__main__':
    for k, b in build().items():
        ps = b.m.patches
        charts = {id(p.chart): p.chart for p in ps if p.chart}
        print(k, sum(len(p.tri) for p in ps), 'tris', len(charts), 'charts', round(sum(c.w * c.h * c.density ** 2 for c in charts.values()), 1), 'm2',
              'unshared decals', sum(1 for p in ps if p.tag == 'decal' and p.mode == 'vert'))
