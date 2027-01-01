"""Bayfront's B3 platform hall (platforms C and D): a low perforated ceiling, louvred enclosures under the escalators."""
import math

import numpy as np

from geom import V
from hall import floor, furnish, screens, shaft, tiled, wall
from parts import COOL, NEUTRAL, column, downlight, rod_cam, services
from runtime import BAYFRONT_LOOK, lane, walk

GAIN = dict(fill=0.55, fascia=1.1, trough=1.0)
VOLUME = ((-7.2, 7.3, 1.2), [-20.7, -20.0, -19.2, -18.4, -17.7, -16.0, -14.9], (-50.0, 51.0, 2.0))
SHELL = (-13, -23, -80, 13, -13, 80)
PACK, TINT, CUTS, STEPS = {}, (1.02, 1.0, 0.99), (-17, 17), False
FIXTURES = dict(low=1.0)
# Overrides of shared finishes in this hall.
FINISH = dict(soffit=dict(c=0x9a9996), wall=dict(c=0xa2a3a2), steel_dark=dict(c=0x9c9ea0, m=0.6, r=0.4))
level = lambda L: L['B3']


def runtime(L):
    y, top, E, D = L['B3'], L['B3'] + L['LOW'], L['E'], L['D']
    return dict(
        chunk='lower', surfaces='../bayfront/surfaces.ktx2', floors=[y],
        boxes=[[-E - 0.1, y - 0.1, -D - 0.1, E + 0.1, top + 0.05, D + 0.1]] + [[h[0] - 0.05, top - 0.05, h[1] - 0.05, h[2] + 0.05, L['B2'], h[3] + 0.05] for h in L['lowerHoles']],
        probes=[dict(at=[0, y + 1.8, -40], zone=[-E, y, -D, E, top, -26]),
                dict(at=[1.5, y + 1.8, -16], zone=[-E, y, -26, E, top, -8]),
                dict(at=[0, y + 1.8, 13], zone=[-E, y, -8, E, top, 30]),
                dict(at=[4, y + 1.8, 40], zone=[-E, y, 30, E, top, D])],
        traffic=[lane(4.4, wander=0.25), lane(-4.4, wander=-0.25), lane(0, 1.0, 3.2, span=[-14, 2, 6], strength=0.8)],
        tune=dict(ceiling=1.1, ceilingHue=0.5, gloss=2.0, sheen=0.4, streaks=2.4, streakLength=1.0, glossBlur=0.8, steepGloss=0.9),
        space=dict(box=[-8, y - 0.5, -51, 8, L['B2'] - 0.5, 51], look=dict(BAYFRONT_LOOK, bias=0.12, lift=0.3, shadows=[0.58, 0.78], highlights=[1.0, 1.2], clarity=0.18, glow=0.8)),
        wear=[walk((x, y, -30), (x, y, 30)) for x in (-4.4, 4.4)],
    )


def slats(M, a, b, y0, y1, hi=None):
    """Louvred stainless wall from a to b, facing as `wall` does. `hi(t)` may slope its top."""
    a, b = np.array(a, float), np.array(b, float)
    L = np.linalg.norm(b - a)
    d = (b - a) / L
    u = V(d[0], 0, d[1])
    n = np.cross(u, V(0, 1, 0))
    top = hi or (lambda t: y1)
    P = lambda t, y, o=0.0: V(a[0], y, a[1]) + u * t + n * o
    k = max(1, round(L / 1.5))
    with M.chart(P(0, y0), u, (0, 1, 0), 1.0):
        for i in range(k):
            s, e = L * i / k + 0.006, L * (i + 1) / k - 0.006
            with M.vary():
                M.quad('slats', P(s, y0 + 0.1), P(e, y0 + 0.1), P(e, max(y0 + 0.1, top(e))), P(s, max(y0 + 0.1, top(s))))
    with M.detail():
        M.quad('gap', P(0, y0, -0.02), P(L, y0, -0.02), P(L, top(L), -0.02), P(0, top(0), -0.02), n)
        M.quad('plinth', P(0, y0, -0.005), P(L, y0, -0.005), P(L, y0 + 0.1, -0.005), P(0, y0 + 0.1, -0.005), n)


def under(M, f, H, sides=(-1, 1), end=True):
    """Enclosure beneath one flight, in the space the walk model blocks."""
    rise = f['y1'] - f['y0']
    run, k = rise / 0.6, 0.6
    hw = len(f['lanes']) * 0.85 - 0.03
    s0 = 1.25 / k
    with M.at(f['x'], f['y0'], f['z'], 0 if f['dir'] > 0 else math.pi):
        h = lambda s: min(H, s * k - 1.08)
        for sg in sides:
            # `wall` faces -x when travelling +z
            cut = (H + 1.08) / k
            for p, q in ((s0, cut), (cut, run)):
                if sg < 0:
                    slats(M, (-hw, p), (-hw, q), 0, H, hi=lambda t, p=p: h(p + t))
                else:
                    slats(M, (hw, q), (hw, p), 0, H, hi=lambda t, q=q: h(q - t))
        if end:
            slats(M, (-hw, run), (hw, run), 0, H)


def block(M, p, H):
    """Service core between the two central escalators and the cladding beneath them."""
    x, i, y, z0, z1 = p['x'], p['inner'], p['y'], p['z0'], p['z1']
    top = y + H
    slats(M, (i, z0 + 0.4), (-i, z0 + 0.4), y, top)
    slats(M, (-x, z1), (x, z1), y, top)
    # flanks follow the underside of the flights
    h = lambda z: min(top, y + (z - z0) * 0.6 - 1.08)
    a, c = z0 + 1.25 / 0.6, z0 + (H + 1.08) / 0.6
    for p0, p1 in ((a, c), (c, z1)):
        slats(M, (x, p1), (x, p0), y, top, hi=lambda t, p1=p1: h(p1 - t))
        slats(M, (-x, p0), (-x, p1), y, top, hi=lambda t, p0=p0: h(p0 + t))


def hatch(M, x, y, z, w=0.6):
    with M.detail():
        for s in (-1, 1):
            M.hrect('hatch', x - w / 2, z + s * w / 2 - 0.008, x + w / 2, z + s * w / 2 + 0.008, y + 0.004)
            M.hrect('hatch', x + s * w / 2 - 0.008, z - w / 2, x + s * w / 2 + 0.008, z + w / 2, y + 0.004)


def build(M, G, L):
    y, H, E, HALF, D = L['B3'], L['LOW'], L['E'], L['HALF'], L['D']
    top = y + H
    holes = L['lowerHoles']

    edge = E - 2.0
    floor(M, 'terrazzo', -edge, -D, edge, D, y, [], 1.2)
    for s in (-1, 1):
        a, b = sorted((s * edge, s * E))
        floor(M, 'terrazzo_pale', a, -HALF, b, HALF, y, [], 1.0)
        for c, d in ((-D, -HALF), (HALF, D)):
            floor(M, 'terrazzo', a, c, b, d, y, [], 0.8)

    # perforated panels in a pale grid, bordered by a plain soffit along each platform edge
    band = 4.8
    cut = holes + [(-E, -HALF, -band, HALF), (band, -HALF, E, HALF)]
    tiled(M, 'ceil_perf', -E, -D, E, D, top, cut, (1.2, 1.2), 0.8, back='joint', gap=0.022, bevel=0.0)
    for s in (-1, 1):
        a, b = sorted((s * band, s * (E - 1.8)))
        tiled(M, 'soffit', a, -HALF, b, HALF, top, [], (1.4, 2.4), 0.7)
    free = lambda x, z, m=0.4: not any(h[0] - m < x < h[2] + m and h[1] - m < z < h[3] + m for h in holes)
    core = next(p for p in L['parts'] if p['kind'] == 'block')
    open_ = lambda x, z, m=0.4: free(x, z, m) and not (abs(x) < core['x'] + m and core['z0'] < z < core['z1'] + m) and not (abs(x) < 2.6 and -25.6 < z < -20.5)

    i = 0
    for z in np.arange(-48.6, D - 1, 3.6):
        z = float(z)
        for x in (-4.2, -1.8, 1.8, 4.2):
            if not open_(x, z):
                continue
            downlight(M, x, top, z, 300 if abs(z) > HALF else 240, 0.1, 90, 'low', 0.4, 'lamp_cool', COOL)
            i += 1
            cx, cz = (3.0 if abs(x) > 3 else 0.6) * math.copysign(1, x), z + 1.2
            if open_(cx, cz) and i % 3 != 2:
                services(M, cx, top, cz, i // 3 * 2 + i % 3)
        if abs(z) < HALF - 2 and round((z + 48.6) / 3.6) % 4 == 1:
            s = 1 if round(z) % 2 else -1
            rod_cam(M, s * 5.5, top, z + 1.8, (math.pi if z > 0 else 0) + s * 0.3, 0.3)
    for s in (-1, 1):
        for z in (42.5, 47.5):
            for sx in (-1, 1):
                M.light('AREA', (sx * 5.0, top - 0.6, s * z), 160, 4.5, NEUTRAL, d=(sx * 0.9, -0.4, 0), size2=0.8, along=(0, 0, 1), group='wash')
        M.light('AREA', (0, top - 0.6, s * (D - 3)), 420, 12, NEUTRAL, d=(0, -0.4, s * 0.9), size2=0.8, along=(1, 0, 0), group='wash')
        M.light('AREA', (s * (E - 0.4), y + 2.55, 0), 12 * 2 * HALF, 2 * HALF, (0.95, 0.97, 1.0), d=(-s, 0, 0), size2=0.5, along=(0, 0, 1), group='sign')

    for z in np.arange(-D + 3, D, 6.0):
        for x in (-5.0, 0.0, 5.0):
            if open_(x, float(z), 1.5):
                M.light('AREA', (x, y + 0.08, float(z)), 260 if x else 200, 5.0, NEUTRAL, d=(0, 1, 0), size2=3.5, along=(0, 0, 1), group='fill')

    for s in (-1, 1):
        with M.detail():
            for sx in (-1, 1):
                M.xrect('gap', sx * (E + 0.06), s * HALF, s * (D + 0.1), y - 0.1, top + 0.1, -sx)
            M.zrect('gap', s * (D + 0.06), -E - 0.1, E + 0.1, y - 0.1, top + 0.1, -s)
        for sx in (-1, 1):
            xa, xb = sorted((sx * (E + 0.05), sx * (E - 0.3)))
            za, zb = sorted((s * (D + 0.05), s * (D - 0.3)))
            column(M, xa, za, xb, zb, y, top, 0.87, 0.12, ('x' if sx > 0 else 'X') + ('z' if s > 0 else 'Z'), 'wall', 0.8)
        a, b = sorted((s * HALF, s * D))
        wall(M, 'wall', (-E, b), (-E, a), y, top)
        wall(M, 'wall', (E, a), (E, b), y, top)
        wall(M, 'wall', (s * E, s * D), (-s * E, s * D), y, top)

    # shafts up to B2, inset so they cover the lining of the hall above
    for h in holes:
        d = -1 if h[1] > 20 else 1
        q = (h[0] + 0.01, h[1] + (0.01 if d > 0 else 0), h[2] - 0.01, h[3] - (0.01 if d < 0 else 0))
        shaft(M, G, q, L['B2'], d, L['B2'] - top, False)
        with M.detail():
            for x in (h[0], h[2]):
                M.box('frame', x - 0.02, top - 0.02, h[1], x + 0.02, top + 0.06, h[3], 0.005)
            zb = h[1] if d > 0 else h[3]
            M.box('frame', h[0], top - 0.02, zb - 0.02, h[2], top + 0.06, zb + 0.02, 0.005)
        M.light('AREA', ((h[0] + h[2]) / 2, L['B2'] + 0.5, (h[1] + h[3]) / 2), 500, 6.0, NEUTRAL, size2=1.4, along=(0, 0, 1), group='spill')

    block(M, core, H)
    for f in L['flights']:
        if len(f['lanes']) > 1:
            under(M, f, H)
        for j in range(len(f['lanes'])):
            x = f['x'] + (j - (len(f['lanes']) - 1) / 2) * 1.7
            hatch(M, x, y, f['z'] - f['dir'] * 2.4)
    for b in L['boards']:
        with M.detail():
            M.box('header', b['x'] - b['w'] / 2 - 0.05, b['y'] - b['h'] / 2 - 0.05, b['z'] - b['dir'] * 0.06, b['x'] + b['w'] / 2 + 0.05, b['y'] + b['h'] / 2 + 0.05, b['z'], 0.008)

    for f in L['faces']:
        screens(M, G, L, f, rib='fins', louvre='cells', grille='slot', mat='mat_stone', bars=6, bar='steel_dark')
    furnish(M, G, L)
