"""Shell, ceilings, screen doors and lift of Bayfront's B2 hall and the void above it."""
import math

import numpy as np

from banks import bank
from geom import V, slab_rects
from runtime import bayfront_b2 as runtime  # noqa: F401
from parts import (COOL, NEUTRAL, WARM, balustrade, bench, column, diffuser, downlight, guard_rail, guide,
                   rod_cam, services, stand)


# Balance between groups of fittings.
GAIN = dict(fill=0.55, high=0.6, cove=1.6, fascia=1.1, fill3=0.8)
# Settings read by bake.py and pack.py.
VOLUME = ((-11.0, 8.0, 1.6), [-20.0, -18.2, -16.0, -14.2, -13.2, -12.2, -11.2, -9.5, -7.7, -6.5, -5.4, -4.5], (-50.0, 51.0, 2.0))
SHELL = (-13, -23, -80, 13, -3, 80)
PACK, TINT, CUTS, STEPS = {}, (1.04, 1.0, 0.97), (-26, 0, 26), True
FIXTURES = dict(low=1.0, high=1.6)
level = lambda L: L['B2']


def spans(a, b, step=26.0):
    n = max(1, math.ceil((b - a) / step - 1e-6))
    return [(a + (b - a) * i / n, a + (b - a) * (i + 1) / n) for i in range(n)]


def floor(M, m, x0, z0, x1, z1, y, holes, density=1.0, up=True):
    for a, b in spans(z0, z1):
        with M.chart((0, y, 0), (1, 0, 0), (0, 0, -1 if up else 1), density):
            for r in slab_rects(x0, a, x1, b, holes):
                M.hrect(m, *r, y, up)


def tiled(M, m, x0, z0, x1, z1, y, holes, cell=(1.2, 1.2), density=0.8, pick=None, back='gap', gap=0.012, bevel=0.006):
    """Downward ceiling of separate panels on a fixed grid, trimmed around openings."""
    cw, cd = cell
    for a, b in spans(z0, z1):
        with M.chart((0, y, 0), (1, 0, 0), (0, 0, 1), density):
            for i in range(math.floor(x0 / cw), math.ceil(x1 / cw)):
                for j in range(math.floor(a / cd), math.ceil(b / cd)):
                    r = (max(x0, i * cw), max(a, j * cd), min(x1, (i + 1) * cw), min(b, (j + 1) * cd))
                    for q in slab_rects(*r, holes):
                        if q[2] - q[0] < 0.02 or q[3] - q[1] < 0.02:
                            continue
                        mm = pick((q[0] + q[2]) / 2, (q[1] + q[3]) / 2) if pick else m
                        M.panel(mm, (q[0], y, q[1]), (1, 0, 0), (0, 0, 1), q[2] - q[0], q[3] - q[1], gap, bevel, 0.02 if bevel else 0.0)
        with M.detail():
            for r in slab_rects(x0, a, x1, b, holes):
                M.hrect(back, *r, y + (0.02 if bevel else 0.006), False)


def wall(M, m, a, b, y0, y1, cell=(1.6, 0.8), skirt=True, density=0.8, **kw):
    """Panelled wall from a to b, facing left of travel as in the kit (normal = (-dz, dx))."""
    a, b = np.array(a, float), np.array(b, float)
    L = np.linalg.norm(b - a)
    d = (b - a) / L
    u = V(d[0], 0, d[1])
    n = np.cross(u, V(0, 1, 0))
    s = 0.12 if skirt else 0.0
    for p, q in spans(0, L, 24):
        o = V(a[0], y0 + s, a[1]) + u * p
        M.panels(m, o, u, (0, 1, 0), q - p, y1 - y0 - s, cell[0], cell[1], density=density, **kw)
    if skirt:
        o = V(a[0], y0, a[1])
        with M.detail(1.0, 0.5):
            M.extrude('plinth', [(0, 0, 0), (0, s - 0.01, 0), tuple(-n * 0.01 + V(0, s, 0)), tuple(-n * 0.02 + V(0, s, 0))], o, o + u * L, flip=True)


# ---------------------------------------------------------------- void glazing
def frit_wall(M, a, b, y0, rows, density=0.8):
    """Striped frit glazing in slim steel mullions. rows: [(height, material)]."""
    a, b = np.array(a, float), np.array(b, float)
    L = np.linalg.norm(b - a)
    d = (b - a) / L
    rot = math.atan2(-d[1], d[0])
    H = sum(h for h, _ in rows)
    n = max(1, round(L / 1.5))
    w = L / n
    with M.at(a[0], y0, a[1], rot):
        with M.chart((0, 0, 0), (1, 0, 0), (0, 1, 0), density):
            y = 0
            for h, m in rows:
                for i in range(n):
                    with M.vary():
                        M.zrect(m, -0.03, i * w, (i + 1) * w, y, y + h, 1)
                y += h
        with M.detail():
            for i in range(n + 1):
                M.box('frame', i * w - 0.015, 0, -0.04, i * w + 0.015, H, -0.005, 0.004, 'zyY')
            y = 0
            for h, _ in [(0, None)] + rows:
                y += h
                t = 0.05 if y in (0, H) else 0.012
                M.box('frame', 0, max(0, y - t), -0.04, L, min(H, y + t), 0.02 if t > 0.02 else -0.008, 0.004, 'z')


def gallery(M, G, L):
    """Tall glazing on the eastern flank of the void, with a lit stretch of concourse seen through it."""
    B1, C1, x0, x1 = L['B1'], L['C1'], L['VE'], L['EAST']
    _, z0, _, z1 = L['well']
    head = C1 - DROP - 0.5
    n = max(1, round((z1 - z0) / 1.5))
    w = (z1 - z0) / n
    for i in range(n):
        G.xrect('screen', x0 + 0.03, z0 + i * w, z0 + (i + 1) * w, B1, head, -1)
    with M.detail():
        for i in range(n + 1):
            z = z0 + i * w
            M.box('frame', x0 - 0.01, B1, z - 0.02, x0 + 0.08, head, z + 0.02, 0.005, 'yY')
        for y in (B1 + 0.04, B1 + 1.1, head - 0.03):
            M.box('frame', x0 - 0.01, y - 0.03, z0, x0 + 0.08, y + 0.03, z1, 0.005)
    wall(M, 'wall', (x0, z0), (x0, z1), head, C1 - DROP, (2.4, 0.5), False)
    # interior
    i0, i1, back = z0 + 0.08, z1 - 0.08, x1 - 0.08
    floor(M, 'terrazzo', x0, i0, back, i1, B1, [], 0.5)
    floor(M, 'ceil', x0, i0, back, i1, C1 - 0.1, [], 0.5, False)
    wall(M, 'wall', (back, i0), (back, i1), B1, C1 - 0.1, (1.6, 0.95), True, 0.5)
    wall(M, 'wall', (x0, i0), (back, i0), B1, C1 - 0.1, (1.6, 0.95), True, 0.5)
    wall(M, 'wall', (back, i1), (x0, i1), B1, C1 - 0.1, (1.6, 0.95), True, 0.5)
    wall(M, 'wall', (x0 + 0.06, i1), (x0 + 0.06, i0), head, C1 - 0.1, (2.4, 0.8), False, 0.4)
    guide(M, (x0 + 1.4, i0 + 1), (x0 + 1.4, i1 - 1), B1)
    fx = x1 - 0.16  # plane of the station's own signs (baked/gallery.ts)

    def frame(z, y, w, h, m='steel'):
        M.box(m, fx + 0.004, B1 + y - h / 2 - 0.05, z - w / 2 - 0.05, back, B1 + y + h / 2 + 0.05, z + w / 2 + 0.05, 0.01, 'X')

    for b in L['gallery']:
        z, k = b['z'], b['kind']
        downlight(M, x0 + 1.6, C1 - 0.1, z, 420, 0.11, 120, 'gallery', 0.5)
        M.light('AREA', (x0 + 0.8, B1 + 0.4, z), 160, 3.0, NEUTRAL, d=(0.8, 0.6, 0), size2=0.6, along=(0, 0, 1), group='gallery')
        if k == 'pier':
            column(M, back - 0.7, z - 0.6, back, z + 0.6, B1, C1 - 0.1, 1.25, faces='xzZ', density=0.6)
            with M.detail():
                M.box('steel', back - 0.3, B1, z + 1.0, back, B1 + 2.2, z + 1.9, 0.01, 'yX')
            continue
        with M.detail():
            if k == 'posters':
                for s in (-1, 1):
                    frame(z + s * 0.72, 1.6, 1.1, 1.75)
            elif k == 'maps':
                frame(z - 0.55, 1.6, 0.9, 1.63); frame(z + 0.55, 1.6, 0.98, 1.63)
            else:
                for s in (-1, 1):
                    frame(z + s * 0.62, 1.55, 1.1, 0.62, 'black')
                frame(z, 2.55, 1.9, 0.86, 'header')
                M.box('steel_dark', back - 0.25, B1, z - 1.2, back, B1 + 0.9, z + 1.2, 0.01, 'yX')


# ---------------------------------------------------------------- screen doors
def screens(M, G, L, f, rib='rib', louvre='louvre', grille='grille', mat='mat_black', bars=4, bar='steel'):
    side, px, y, half = f['side'], f['x'], f.get('y', L['B2']), L['HALF']
    # local frame: +z into the platform, x along the doors
    rot = -side * math.pi / 2
    A = lambda z: z * side  # station z -> local x
    H, TOP = 2.25, 2.85
    with M.at(px, y, 0, rot), G.at(px, y, 0, rot):
        def B(m, a, b, y0, y1, d0, d1, bev=0.008, skip=''):
            M.box(m, A(a), y0, d0, A(b), y1, d1, bev, skip)

        doors = f['doors']
        edges = [-half] + [e for d in doors for e in (d - 1, d + 1)] + [half]
        with M.detail(2.0, 0.5):
            B('concrete', -half, half, -1.3, -0.002, -0.12, 0.6, 0, 'Y')
        for d in doors:
            with M.detail(1.0, 1.0):
                B('plate', d - 1, d + 1, -0.01, 0.006, -0.15, 0.15, 0.004, 'y')
                B('header', d - 1, d + 1, H, TOP, -0.14, 0.142, 0.006)
            with M.detail():
                M.hrect('gap', min(A(d - 1), A(d + 1)), -0.1, max(A(d - 1), A(d + 1)), -0.08, 0.007)
                B('chrome', d - 1, d + 1, H - 0.01, H + 0.005, 0.1, 0.15, 0)
            e = 0.006

            def F(m, d0, z0, d1, z1, lift=0.0):
                M.hrect(m, A(z0), d0, A(z1), d1, e + lift)
            with M.detail(1.5, 1.0):
                F(mat, 0.3, d - 0.7, 1.85, d + 0.7)
            with M.detail():
                F('mat_green', 0.85, d - 0.07, 1.3, d + 0.07, 0.003)
                M.face('mat_green', [(A(d), e + 0.003, 1.6), (A(d + 0.2), e + 0.003, 1.3), (A(d - 0.2), e + 0.003, 1.3)], want=(0, 1, 0))
                for s in (-1, 1):
                    z = d + s * 1.15
                    F('mat_red', 0.75, z - 0.045, 1.85, z + 0.045)
                    M.quad('mat_red', (A(z - 0.045), e, 0.75), (A(z + 0.045), e, 0.75), (A(z - s * 0.3 + 0.045), e, 0.35), (A(z - s * 0.3 - 0.045), e, 0.35), (0, 1, 0))
                    for k in (-0.1, 0.1):
                        fz = A(d + s * 1.5 + k)
                        M.face('mat_foot', [(fz + 0.045 * math.cos(t), e, 1.08 + 0.1 * math.sin(t)) for t in np.linspace(0, 2 * math.pi, 9)[:-1]], want=(0, 1, 0))
                        M.disc('mat_foot', (fz, e, 1.24), 0.04, (0, 1, 0), 6)

        def fixed(a, b):
            if b - a < 0.05:
                return
            G.zrect('glass', 0, A(a), A(b), 0.1, H, 1)
            with M.detail(1.0, 0.8):
                B('header', a, b, H, TOP, -0.14, 0.142, 0.006)
            with M.detail():
                B('psd', a, b, 0, 0.12, -0.05, 0.05, 0.008, 'y')
                B('psd', a, b, H - 0.05, H, -0.05, 0.05, 0.006, 'Y')
                B('chrome', a, b, H - 0.01, H + 0.005, 0.1, 0.15, 0)
                for z in (a, b):
                    B('psd', z - 0.035, z + 0.035, 0, H, -0.06, 0.06, 0.008, 'yY')
                if b - a > 1.2:
                    B('psd', (a + b) / 2 - 0.03, (a + b) / 2 + 0.03, 0, H, -0.05, 0.05, 0.008, 'yY')
                if b - a >= 0.3:
                    z = a + 0.1
                    while z < b - 0.08:
                        for hh, o in ((1.0, 0), (1.04, 0.03)):
                            M.zrect('dots', 0.012, A(z + o) - 0.011, A(z + o) + 0.011, hh - 0.011, hh + 0.011, 1)
                        z += 0.06

        for k in range(len(edges) // 2):
            a, b = edges[2 * k], edges[2 * k + 1]
            if b - a <= 2.5:
                fixed(a, b)
                continue
            mid = (a + b) / 2
            fixed(a, mid - 0.65)
            fixed(mid + 0.65, b)
            c = A(mid)
            column(M, c - 0.65, -0.25, c + 0.65, 0.25, 0, 2.96, course=0.94, faces='xXZ')
            if k % 3 != 1:
                with M.detail():
                    M.box('steel', c - 0.13, 1.1, 0.25, c + 0.13, 1.85, 0.29, 0.008, 'z')
                    M.box('estop_y', c - 0.09, 1.3, 0.29, c + 0.09, 1.55, 0.3, 0.004, 'z')
                    M.lathe('estop_r', (c, 1.42, 0.3), [(0.025, 0), (0.025, 0.015), (0.04, 0.015), (0.04, 0.03), (0, 0.035)], 10, (0, 0, 1))
                    M.zrect('white', 0.294, c - 0.09, c + 0.09, 1.6, 1.8, 1)
                    M.zrect('label_g', 0.294, c - 0.09, c + 0.09, 1.15, 1.25, 1)

        # continuous sloped ribbed fascia, washed by a louvred trough
        sl = V(0, 0.5, 1.0) / math.hypot(0.5, 1.0)
        with M.detail():
            M.zrect('gap', -0.14, -half, half, TOP, 3.6, 1)
        for a, b in spans(-half, half, 20):
            x0, x1 = sorted((A(a), A(b)))
            with M.chart((0, TOP, 0.12), (1, 0, 0), sl, 1.0):
                n = max(1, round((x1 - x0) / 1.2))
                for i in range(n):
                    w = (x1 - x0) / n
                    M.panel(rib, (x0 + i * w, TOP, 0.12), (1, 0, 0), sl, w, math.hypot(0.5, 1.0), 0.012, 0.006, 0.02)
            with M.detail():
                o = np.cross(V(1, 0, 0), sl) * -0.02
                p0, p1 = V(x0, TOP, 0.12) + o, V(x1, TOP, 0.12) + o
                t = sl * math.hypot(0.5, 1.0)
                M.quad('gap', p0, p1, p1 + t, p0 + t, -o)
            M.light('AREA', ((x0 + x1) / 2, 3.22, 1.3), 50 * (x1 - x0), x1 - x0, NEUTRAL, d=(0, -0.55, -0.83), size2=0.1, along=(1, 0, 0), group='fascia')
        with M.detail():
            for a, b in spans(-half, half, 4):
                B('soffit', a, b, 3.35, 3.6, 1.12, 1.16, 0, 'YxX')
                B('soffit', a, b, 3.4, 3.6, 1.4, 1.44, 0.008, 'YxX')
                M.hrect(grille, A(a), 1.44, A(b), 1.8, 3.595, False)
                B('frame', a, b, 3.585, 3.6, 1.78, 1.82, 0, 'YxX')
                M.hrect(louvre, A(a), 1.16, A(b), 1.4, 3.44, False)
            # close the space above the fascia and cap both of its ends
            M.hrect('gap', A(-half), -0.3, A(half), 1.16, 3.62, False)
            M.hrect('header', A(-half), -0.14, A(half), 0.142, TOP, False)
            for e in (-1, 1):
                x = A(e * half)
                M.face('soffit', [(x, TOP, -0.3), (x, 3.65, -0.3), (x, 3.65, 1.16), (x, 3.35, 1.16), (x, TOP, 0.12)], want=(e * side, 0, 0))
                M.xrect('soffit', x, 1.16, 1.44, 3.4, 3.65, e * side)
                M.xrect('soffit', x, 1.44, 1.82, 3.58, 3.65, e * side)
                M.xrect('header', x, -0.3, 0.142, 0, TOP, e * side)
        M.light('AREA', (0, 3.38, 1.28), 45 * 2 * half, 2 * half, NEUTRAL, size2=0.22, along=(1, 0, 0), group='trough')
    gx = px - side * (2.2 + (bars - 4) * 0.045)
    guide(M, (gx, -half), (gx, half), y, 0.09 * bars, bars, bar)


# ---------------------------------------------------------------- lift
def lift(M, L, x, z, y=None):
    w = 1.6
    for y, H, canopy in ((L['B2'] if y is None else y, L['LOW'], True),):
        with M.at(x, y, z):
            column(M, -w, -w, w, w, 0, H, course=2.6, plinth=0.12, m='satin', density=0.8)
            f = w
            with M.detail(0.6, 0.8):
                M.zrect('black', f + 0.004, -0.7, 0.7, 0, 2.25, 1)
                for s in (-1, 1):
                    M.box('steel', s * 0.7, 0, f, s * 0.9, 2.45, f + 0.08, 0.012, 'yz')
                    M.box('steel_dark', s * 0.008, 0, f, s * 0.7, 2.25, f + 0.03, 0.005, 'yz')
                    M.zrect('darkglass', f + 0.034, s * 0.16 - 0.07, s * 0.16 + 0.07, 0.45, 1.95, 1)
                M.box('steel', -0.9, 2.25, f, 0.9, 2.5, f + 0.08, 0.01, 'z')
                M.zrect('black', f + 0.084, -0.35, 0.35, 2.31, 2.43, 1)
                M.zrect('green_lamp', f + 0.088, -0.25, 0.05, 2.345, 2.395, 1)
                M.box('black', 0.76, 1.0, f + 0.08, 0.86, 1.3, f + 0.1, 0.005)
                M.box('green_lamp', 0.79, 1.12, f + 0.1, 0.83, 1.17, f + 0.11)
            if canopy:
                c, d, e = 2.75, f + 0.9, w + 0.5
                with M.detail(1.0, 0.8):
                    M.box('satin', -e, c, -w, e, c + 0.1, d, 0.012)
                with M.detail():
                    M.hrect('strip', -1.2, f + 0.4, 1.2, f + 0.5, c - 0.004, False)
                M.light('AREA', (0, c - 0.05, f + 0.45), 60, 2.4, WARM, size2=0.1, along=(1, 0, 0))
                with M.detail(0.5, 0.6):
                    for s in (-1, 1):
                        M.zrect('frost', d - 0.05 + s * 0.004, -e, e, c + 0.1, H, s)
                        for sx in (-1, 1):
                            M.xrect('frost', sx * (e - 0.05) + s * 0.008, -w, d - 0.05, c + 0.1, H, s)
                with M.detail():
                    M.box('glass_edge', -e, c + 0.1, d - 0.06, e, c + 0.28, d - 0.04)
                    for k in range(5):
                        px = -e + k * 2 * e / 4
                        M.box('psd', px - 0.03, c + 0.1, d - 0.08, px + 0.03, H, d - 0.02, 0.006, 'yY')
                    for sx in (-1, 1):
                        for zz in (-w + 0.03, 0.4):
                            M.box('psd', sx * (e - 0.05) - 0.03, c + 0.1, zz - 0.03, sx * (e - 0.05) + 0.03, H, zz + 0.03, 0.006, 'yY')


# ---------------------------------------------------------------- ceiling over the void
DROP = 0.5  # the void ceiling hangs below the concourse slab, which stays procedural
COVE = (0.82, 0.9, 1.0)


def void_ceiling(M, L):
    top, VE, VW = L['C1'], L['VE'], L['VW']
    C1 = top - DROP
    _, N0, _, S0 = L['well']
    # shallow vault over the escalator bank
    vz0, vz1, vx = 16.2, 22.6, 2.4
    # transverse coves: wide recessed slots with a concealed strip washing a sloped reflector
    cw = 0.6
    coves = [z for z in np.arange(N0 + 3, S0 - 1, 6.0) if not vz0 - 1.2 < z < vz1 + 1.2] + [vz0 - 1.6, vz1 + 1.6]
    coves = sorted(set(round(float(z), 2) for z in coves))
    coves = [z for i, z in enumerate(coves) if i == 0 or z - coves[i - 1] > 2.5]
    # longitudinal cove along the east wall
    cut = [(VW, z - cw, VE, z + cw) for z in coves] + [(-vx, vz0, vx, vz1), (VE - 0.5, N0, VE, S0)]
    pale = lambda x, z: 'soffit' if 3.6 < abs(x) < 4.8 else 'ceil_hi'
    tiled(M, 'ceil_hi', VW, N0, VE, S0, C1, cut, (1.2, 2.4), 0.9, pale)
    # fascia closing the step up to the concourse ceiling
    wall(M, 'lining', (VW, N0), (VW, S0), C1, top, (2.4, DROP), False, 0.6)
    wall(M, 'lining', (VE, N0), (VW, N0), C1, top, (2.4, DROP), False, 0.6)
    wall(M, 'lining', (VW, S0), (VE, S0), C1, top, (2.4, DROP), False, 0.6)
    with M.detail():
        M.xrect('lining', VW + 0.03, N0, S0, C1, top, 1)
        M.zrect('lining', N0 + 0.03, VW, VE, C1, top, 1)
        M.zrect('lining', S0 - 0.03, VW, VE, C1, top, -1)
    x0, x1c = VW, VE - 0.5
    mid, span = (x0 + x1c) / 2, x1c - x0
    for z in coves:
        # the reflector falls from the lit lip toward the far edge
        prof = [(0, C1 + 0.42 - 0.36 * t ** 1.4, z + cw - 2 * cw * t) for t in np.linspace(0, 1, 7)]
        with M.chart((0, C1, z), (1, 0, 0), (0, 0, 1), 1.2, loose=True):
            M.extrude('reflector', prof, (x1c, 0, 0), (x0, 0, 0), smooth=True, flip=True)
        with M.detail():
            M.zrect('reflector', z + cw, x0, x1c, C1, C1 + 0.42, -1)
            M.zrect('reflector', z - cw, x0, x1c, C1, C1 + 0.06, 1)
            M.xrect('reflector', x0, z - cw, z + cw, C1, C1 + 0.45, 1)
            M.xrect('reflector', x1c, z - cw, z + cw, C1, C1 + 0.45, -1)
            M.box('ceil_hi', x0, C1 - 0.02, z + cw - 0.22, x1c, C1 + 0.05, z + cw, 0.01)
            M.hrect('cove', x0, z + cw - 0.18, x1c, z + cw - 0.1, C1 + 0.052)
        M.light('AREA', (mid, C1 + 0.1, z + cw - 0.14), 30 * span, span - 0.2, COVE, d=(0, 0.7, -0.7), size2=0.1, along=(1, 0, 0), group='cove')
        M.light('AREA', (mid, C1 - 0.05, z), 14 * span, span - 0.4, COVE, size2=0.8, along=(1, 0, 0), group='cove')
    # east cove
    with M.chart((0, C1, 0), (1, 0, 0), (0, 0, 1), 0.8):
        M.hrect('reflector', VE - 0.5, N0, VE, S0, C1 + 0.35, False)
    with M.detail():
        M.xrect('lining', VE - 0.5, N0, S0, C1, C1 + 0.35, 1)
        M.xrect('lining', VE, N0, S0, C1, C1 + 0.35, -1)
        M.box('ceil_hi', VE - 0.5, C1, N0, VE - 0.38, C1 + 0.06, S0)
        M.xrect('cove', VE - 0.37, N0, S0, C1 + 0.02, C1 + 0.1, 1)
    M.light('AREA', (VE - 0.3, C1 + 0.08, (N0 + S0) / 2), 25 * (S0 - N0), S0 - N0, COVE, d=(0.6, 0.8, 0), size2=0.1, along=(0, 0, 1), group='cove')
    M.light('AREA', (VE - 0.25, C1 - 0.05, (N0 + S0) / 2), 15 * (S0 - N0), S0 - N0, COVE, d=(0.5, -0.85, 0), size2=0.3, along=(0, 0, 1), group='cove')
    # barrel vault with a lit rim
    arc = [(vx * math.cos(t), C1 + 0.05 + 0.4 * math.sin(t), 0) for t in np.linspace(0, math.pi, 17)]
    with M.chart((0, C1, vz0), (1, 0, 0), (0, 0, 1), 1.0, loose=True):
        M.extrude('vault', arc, (0, 0, vz0), (0, 0, vz1), smooth=True, flip=True)
    with M.detail():
        M.face('lining', [(vx, C1, vz0)] + [(a, b, vz0) for a, b, _ in arc] + [(-vx, C1, vz0)], want=(0, 0, 1))
        M.face('lining', [(vx, C1, vz1)] + [(a, b, vz1) for a, b, _ in arc] + [(-vx, C1, vz1)], want=(0, 0, -1))
        for s in (-1, 1):
            M.box('ceil_hi', s * vx, C1 - 0.06, vz0, s * (vx - 0.2), C1 + 0.04, vz1, 0.01)
            M.hrect('cove', s * (vx - 0.18), vz0, s * (vx - 0.08), vz1, C1 + 0.045)
    for s in (-1, 1):
        M.light('AREA', (s * (vx - 0.35), C1 + 0.02, (vz0 + vz1) / 2), 110, vz1 - vz0, COVE, d=(-s * 0.95, 0.3, 0), size2=0.1, along=(0, 0, 1), group='cove')
    M.light('AREA', (0, C1 - 1.5, (vz0 + vz1) / 2), 500, 4.0, NEUTRAL, d=(0, 1, 0), size2=5.0, along=(1, 0, 0), group='fill')
    M.light('AREA', (VW - 2.0, C1 - 0.8, (N0 + S0) / 2), 40 * (S0 - N0), S0 - N0, NEUTRAL, d=(0.95, 0.3, 0), size2=0.8, along=(0, 0, 1), group='wash')
    for z, s in ((N0, -1), (S0, 1)):
        M.light('AREA', (0, C1 - 0.8, z + s * 2.0), 350, 8, NEUTRAL, d=(0, 0.3, -s * 0.95), size2=0.8, along=(1, 0, 0), group='wash')
    # suspension tracks, broken at every cove
    stops = [N0] + [e for z in coves for e in (z - cw - 0.15, z + cw + 0.15)] + [S0]
    with M.detail():
        for x in (-1.8, 1.8):
            for a, b in zip(stops[::2], stops[1::2]):
                for p, q in ((a, min(b, vz0 - 0.15)), (max(a, vz1 + 0.15), b)):
                    if q - p > 0.5:
                        M.box('steel_dark', x - 0.025, C1 - 0.12, p, x + 0.025, C1 - 0.07, q, 0.005)
                        for zz in (p + 0.2, q - 0.2):
                            M.box('steel_dark', x - 0.01, C1 - 0.07, zz - 0.01, x + 0.01, C1, zz + 0.01, 0, 'yY')
    free = lambda x, z: not any(h[0] - 0.3 < x < h[2] + 0.3 and h[1] - 0.3 < z < h[3] + 0.3 for h in cut)
    for za, zb in zip([N0 - 1.5] + coves, coves + [S0 + 1.5]):
        for x in (-2.4, 0.0, 2.4):
            for t in ((0.3, 0.7) if zb - za > 5 else (0.5,)):
                zz = za + (zb - za) * t
                if free(x, zz):
                    downlight(M, x, C1, zz, 700, 0.13, 85, 'high')
    # light thrown back up into the void
    for z in np.arange(N0 + 3, S0, 6.0):
        M.light('AREA', (0.1, L['B1'] - 2.5, z), 1100, 8.0, NEUTRAL, d=(0, 1, 0), size2=5.0, along=(1, 0, 0), group='fill')
    # stand-ins for the concourse lighting, so the banks and the void receive its spill
    for z in range(-45, 50, 8):
        for x in (-8.0, 0.0, 5.5):
            if not (VW < x < VE + 4 and N0 - 2 < z < S0 + 2):
                M.light('AREA', (x, top - 0.4, z), 900, 3.0, WARM, group='spill')


# ---------------------------------------------------------------- assembly
def shaft(M, G, h, y, d, depth, guard=True):
    """Guard and lining of a floor opening above a bank climbing toward d."""
    x0, z0, x1, z1 = h
    zb = z0 if d > 0 else z1
    if guard:
        balustrade(M, G, (x0, z0), (x0, z1), y)
        balustrade(M, G, (x1, z0), (x1, z1), y)
        balustrade(M, G, (x0, zb), (x1, zb), y)
    wall(M, 'wall', (x0, z1), (x0, z0), y - depth, y, (1.6, 1.2), False, 0.6)
    wall(M, 'wall', (x1, z0), (x1, z1), y - depth, y, (1.6, 1.2), False, 0.6)
    if d > 0:
        wall(M, 'wall', (x0, z0), (x1, z0), y - depth, y, (1.6, 1.2), False, 0.6)
    else:
        wall(M, 'wall', (x1, z1), (x0, z1), y - depth, y, (1.6, 1.2), False, 0.6)


def build(M, G, L):
    B1, B2, B3, C1, LOW = L['B1'], L['B2'], L['B3'], L['C1'], L['LOW']
    E, HALF, D, VW, VE = L['E'], L['HALF'], L['D'], L['VW'], L['VE']
    well = L['well']
    _, N0, _, S0 = well
    top = B2 + LOW

    # platform floor with a paler boarding zone
    edge = E - 2.0
    floor(M, 'terrazzo', -edge, -D, edge, D, B2, L['lowerHoles'], 1.2)
    for s in (-1, 1):
        a, b = sorted((s * edge, s * E))
        floor(M, 'terrazzo_pale', a, -HALF, b, HALF, B2, [], 1.0)
        for c, d in ((-D, -HALF), (HALF, D)):
            floor(M, 'terrazzo', a, c, b, d, B2, [], 0.8)

    # platform ceiling
    ceil_holes = [well] + L['upperHoles'] + [(-E, -HALF, -E + 1.8, HALF), (E - 1.8, -HALF, E, HALF)]
    tiled(M, 'ceil_perf', -E, -D, E, D, top, ceil_holes, (1.2, 1.2), 0.8,
          lambda x, z: 'soffit' if 4.8 < abs(x) < 6.0 and abs(z) < HALF else 'ceil_perf')
    free = lambda x, z, m=0.4: not any(h[0] - m < x < h[2] + m and h[1] - m < z < h[3] + m for h in ceil_holes)
    i = 0
    z = -48.6
    while z < D - 1:
        for x in (-4.2, -1.8, 1.8, 4.2):
            if free(x, z):
                downlight(M, x, top, z, 420 if abs(z) > HALF else 320, 0.1, 90, 'low', 0.4)
                i += 1
                cx, cz = x * 0.72, z + 2.4
                if free(cx, cz) and abs(cz) < D - 1:
                    services(M, cx, top, cz, i)
        for x in (-5.4, 5.4):
            if abs(z) < HALF - 1 and int(z) % 3 == 0:
                rod_cam(M, x, top, z + 1.2, (math.pi if z > 0 else 0) + math.copysign(0.3, x), 0.3)
        z += 4.8
    for s in (-1, 1):
        # broad washers keep the end walls evenly lit
        for z in (42.5, 47.5):
            downlight(M, s * 5.8, top, s * z, 120, 0.1, 150, 'low', 0.8)
            downlight(M, -s * 5.8, top, s * z, 120, 0.1, 150, 'low', 0.8)
            M.light('AREA', (s * 5.0, top - 0.6, s * z), 160, 4.5, NEUTRAL, d=(s * 0.9, -0.4, 0), size2=0.8, along=(0, 0, 1), group='wash')
            M.light('AREA', (-s * 5.0, top - 0.6, s * z), 160, 4.5, NEUTRAL, d=(-s * 0.9, -0.4, 0), size2=0.8, along=(0, 0, 1), group='wash')
        M.light('AREA', (0, top - 0.6, s * (D - 3)), 420, 12, NEUTRAL, d=(0, -0.4, s * 0.9), size2=0.8, along=(1, 0, 0), group='wash')
        # light from the lit door headers
        M.light('AREA', (s * (E - 0.4), B2 + 2.55, 0), 12 * 2 * HALF, 2 * HALF, (0.95, 0.97, 1.0), d=(-s, 0, 0), size2=0.5, along=(0, 0, 1), group='sign')
        downlight(M, s * 5.4, top, N0 + 4, 150, 0.08, 110, 'low')
        diffuser(M, s * 5.4, top, 8.0, 0.28)

    # Interreflection that a diffuse-only bake misses: broad upward fill from the lit floor.
    for z in np.arange(-D + 3, D, 6.0):
        for x in (-5.0, 0.0, 5.0):
            if any(h[0] - 1 < x < h[2] + 1 and h[1] - 2 < z < h[3] + 2 for h in L['lowerHoles']):
                continue
            M.light('AREA', (x, B2 + 0.08, z), 260 if x else 200, 5.0, NEUTRAL, d=(0, 1, 0), size2=3.5, along=(0, 0, 1), group='fill')

    # stand-ins for the B3 lighting around the banks that rise from it
    for z in [*np.arange(-16, 6, 5.0), *np.arange(32, 50, 5.0)]:
        for x in (-4.5, 4.5):
            M.light('AREA', (x, B3 + 0.08, z), 300, 4.0, NEUTRAL, d=(0, 1, 0), size2=3.5, along=(0, 0, 1), group='fill3')
            M.light('AREA', (x, B3 + LOW - 0.1, z), 600, 3.0, WARM, size2=3.0, along=(0, 0, 1), group='fill3')

    # platform ends
    for s in (-1, 1):
        # seal the corners and the roof of each end
        with M.detail():
            for sx in (-1, 1):
                M.xrect('gap', sx * (E + 0.06), s * HALF, s * (D + 0.1), B2 - 0.1, top + 0.1, -sx)
            M.zrect('gap', s * (D + 0.06), -E - 0.1, E + 0.1, B2 - 0.1, top + 0.1, -s)
        # corner piers cover the track headwalls, which overlap the end wall
        for sx in (-1, 1):
            xa, xb = sorted((sx * (E + 0.05), sx * (E - 0.3)))
            za, zb = sorted((s * (D + 0.05), s * (D - 0.3)))
            column(M, xa, za, xb, zb, B2, top, 0.87, 0.12, ('x' if sx > 0 else 'X') + ('z' if s > 0 else 'Z'), 'wall', 0.8)
        w = D
        a, b = sorted((s * HALF, s * w))
        wall(M, 'wall', (-E, b), (-E, a), B2, top)
        wall(M, 'wall', (E, a), (E, b), B2, top)
        if s > 0:
            wall(M, 'wall', (E, w), (-E, w), B2, top)
        else:
            wall(M, 'wall', (-E, -w), (E, -w), B2, top)

    # openings
    for h in L['lowerHoles']:
        shaft(M, G, h, B2, -1 if h[1] > 20 else 1, B2 - (B3 + LOW))
    for h in L['upperHoles']:
        # inset so the lining covers the procedural one left above it
        shaft(M, G, (h[0] + 0.01, h[1], h[2] - 0.01, h[3] - 0.01), B1, -1, B1 - top, False)

    # void
    rows = [(1.7, 'frit'), (B1 - top - 1.7, 'frit_hi')]
    frit_wall(M, (VW, S0), (VW, N0), top, rows)
    frit_wall(M, (VW, N0), (VE, N0), top, rows)
    frit_wall(M, (VE, S0), (VW, S0), top, rows)
    frit_wall(M, (VE, N0), (VE, S0), top, rows)
    gallery(M, G, L)
    void_ceiling(M, L)

    for f in L['faces']:
        screens(M, G, L, f)
    furnish(M, G, L)


def furnish(M, G, L):
    for p in L['parts']:
        k = p['kind']
        if k == 'bank':
            bank(M, G, p)
        elif k == 'bench':
            bench(M, p['x'], p['y'], p['z'], p['rot'])
        elif k == 'stand':
            stand(M, p['x'], p['y'], p['z'], p['rot'], p['n'], p.get('head', True))
        elif k == 'guardRail':
            guard_rail(M, p['x'], p['y'], p['z0'], p['z1'])
        elif k == 'guide':
            guide(M, p['a'], p['b'], p['y'])
        elif k == 'lift':
            lift(M, L, p['x'], p['z'], p.get('y'))
