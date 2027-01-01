"""Escalator banks and stairs. Built in a frame where +z climbs from the lower landing."""
import math

from geom import V, fillet

FLAT, LW, SW = 1.3, 1.7, 2.6


def eased(run, rise, a, b, k=0.7, n=5):
    """(z, y) path of a flight with rounded transitions."""
    pts = fillet([(0, 0, a), (0, 0, 0), (0, rise, run), (0, rise, b)], k, n)
    return [(p[2], p[1]) for p in pts]


def escalator(M, G, x, run, rise, kind, outer=(-1, 1), under=True):
    Y = lambda s: rise * min(1, max(0, s / run))
    e0, e1 = -FLAT - 0.6, run + FLAT + 0.6
    path = eased(run, rise, e0, e1)
    with M.at(x, 0, 0), G.at(x, 0, 0):
        # comb plates and landing plates
        for s0, s1, y, sg in ((e0, -FLAT + 0.25, 0.0, 1), (e1, run + FLAT - 0.25, rise, -1)):
            with M.detail(0.3, 1.2):
                M.box('plate', -0.5, y, s0, 0.5, y + 0.032, s1, 0.006, 'y')
            with M.detail():
                M.box('yellow', -0.5, y + 0.03, s1 - sg * 0.06, 0.5, y + 0.036, s1, 0, 'y')
                for f in (0.35, 0.7):
                    zz = s0 + (s1 - s0) * f
                    M.hrect('gap', -0.5, zz - 0.004, 0.5, zz + 0.004, y + 0.033)
        with M.detail():
            M.sweep('black', [(-0.5, -0.03), (0.5, -0.03)], [(e0, 0), (0, 0), (run, rise), (e1, rise)])
        for sg in (-1, 1):
            # skirt, sloped inner deck, glass clamp, outer deck
            prof = [(0.505, -0.03), (0.505, 0.2), (0.52, 0.215), (0.6, 0.29), (0.62, 0.3), (0.83, 0.3), (0.85, 0.28)]
            prof = [(sg * a, b) for a, b in prof]
            with M.detail(0.4, 0.7):
                M.sweep('steel', prof, path, flip=sg < 0)
            with M.detail():
                M.sweep('brush', [(sg * 0.505, 0.06), (sg * 0.47, 0.07), (sg * 0.47, 0.1), (sg * 0.505, 0.11)], path[1:-1], flip=sg < 0)
                M.sweep('black', [(sg * 0.635, 0.302), (sg * 0.665, 0.302)], path[1:-1], flip=sg < 0)
            xm = sg * 0.65
            n0, n1 = -FLAT + 0.1, run + FLAT - 0.1
            hp = eased(run, rise, n0, n1, 0.9)
            # glass balustrade in bays
            for (za, ya), (zb, yb) in zip(hp, hp[1:]):
                k = max(1, round((zb - za) / 1.4))
                for i in range(k):
                    t0, t1 = i / k, (i + 1) / k
                    A, B = (za + (zb - za) * t0, ya + (yb - ya) * t0), (za + (zb - za) * t1, ya + (yb - ya) * t1)
                    G.quad('glass', (xm, A[1] + 0.3, A[0]), (xm, B[1] + 0.3, B[0]), (xm, B[1] + 0.96, B[0]), (xm, A[1] + 0.96, A[0]), (1, 0, 0))
                    if k > 1 and i:
                        with M.detail():
                            M.box('glass_edge', xm - 0.006, A[1] + 0.3, A[0] - 0.006, xm + 0.006, A[1] + 0.96, A[0] + 0.006, 0, 'yY')
            # handrail with newel returns
            def newel(z, y, d):
                return [(xm, y + 0.66 - 0.32 * math.cos(t), z + d * 0.34 * math.sin(t)) for t in [math.pi * j / 10 for j in range(11)]]
            rail = [(xm, 0.34, n0 + 0.25)] + newel(n0, 0, -1) + [(xm, y + 0.98, z) for z, y in hp[1:-1]] + newel(n1, rise, 1)[::-1] + [(xm, rise + 0.34, n1 - 0.25)]
            M.tube('rubber', rail, 0.03, 8, flat=1.45, side=(1, 0, 0))
            M.tube('steel', [(xm, y + 0.945, z) for z, y in hp], 0.014, 4)
            for z, y, d in ((n0, 0, -1), (n1, rise, 1)):
                G.face('glass', [(xm, y + 0.66 - 0.3 * math.cos(t), z + d * 0.32 * math.sin(t)) for t in [math.pi * j / 10 for j in range(11)]], want=(1, 0, 0))
                with M.detail():
                    M.box('black', xm - 0.05, y + 0.3, z + 0.15 * -d, xm + 0.05, y + 0.4, z + 0.4 * -d, 0.015)
            # end caps with direction lamps
            for z, y, d, go in ((e0, 0, -1, kind == 'u'), (e1, rise, 1, kind == 'd')):
                with M.detail():
                    M.face('steel', [(sg * 0.505, y, z)] + [(a, y + b, z) for a, b in prof[1:]] + [(sg * 0.85, y, z)], want=(0, 0, d))
                    M.box('black', xm - 0.07, y + 0.1, z, xm + 0.07, y + 0.22, z + d * 0.01)
                    M.zrect('green_lamp' if go else 'red_lamp', z + d * 0.012, xm - 0.05, xm + 0.05, y + 0.13, y + 0.19, d)
            # outer cladding
            if sg in outer:
                xo = sg * 0.85
                M.xrect('steel', xo, e0, 0, 0, 0.28, sg)
                M.xrect('steel', xo, run, e1, rise, rise + 0.28, sg)
                k = max(1, round(run / 1.5))
                u = V(0, rise, run) / math.hypot(rise, run)
                v = V(0, u[2], -u[1])
                with M.chart((xo, 0, 0), u if sg < 0 else -u, v, 0.8):
                    for i in range(k):
                        a, b = run * i / k + 0.005, run * (i + 1) / k - 0.005
                        lo = lambda s: max(0.0, Y(s) - 1.1)
                        with M.vary():
                            M.quad('steel', (xo, lo(a), a), (xo, lo(b), b), (xo, Y(b) + 0.28, b), (xo, Y(a) + 0.28, a), (sg, 0, 0))
                with M.detail():
                    M.quad('gap', (xo - sg * 0.01, 0, 0), (xo - sg * 0.01, rise - 1.1, run), (xo - sg * 0.01, rise + 0.25, run), (xo - sg * 0.01, 0.25, 0), (sg, 0, 0))
        if under:
            s0 = 1.1 / (rise / run)
            u = V(0, rise, run) / math.hypot(rise, run)
            with M.chart((0, -1.1, 0), (1, 0, 0), u, 0.6):
                k = max(1, round((run - s0) / 1.5))
                for i in range(k):
                    a, b = s0 + (run - s0) * i / k, s0 + (run - s0) * (i + 1) / k
                    M.panel('ceil', (-0.85, Y(a) - 1.1, a), (1, 0, 0), u, LW, (b - a) / u[2], 0.01, 0.006, 0.015)
            with M.detail():
                M.quad('gap', (-0.85, Y(s0) - 1.08, s0), (0.85, Y(s0) - 1.08, s0), (0.85, rise - 1.08, run), (-0.85, rise - 1.08, run), (0, -1, 0))


def stair(M, G, x, run, rise, under=True):
    n = round(rise / 0.16)
    ds, dy = run / n, rise / n
    hw = SW / 2
    Y = lambda s: rise * min(1, max(0, s / run))
    with M.at(x, 0, 0), G.at(x, 0, 0):
        # treads and risers each share a chart, unrolled along the flight
        u = V(0, rise, run) / math.hypot(rise, run)
        for i in range(n):
            z, y = i * ds, (i + 1) * dy
            with M.chart((0, y, z), (1, 0, 0), (0, 0, -1), 1.0):
                M.quad('tread_stone', (-hw, y, z + 0.012), (hw, y, z + 0.012), (hw, y, z + ds), (-hw, y, z + ds), (0, 1, 0))
                M.quad('tread_stone', (-hw, y - 0.012, z), (hw, y - 0.012, z), (hw, y, z + 0.012), (-hw, y, z + 0.012), (0, 1, -1))
            with M.chart((0, y, z), (-1, 0, 0), (0, 1, 0), 0.8):
                M.zrect('tread_stone', z, -hw, hw, y - dy, y - 0.012, -1)
            with M.detail():
                M.hrect('nosing', -hw + 0.12, z + 0.03, hw - 0.12, z + 0.08, y + 0.003)
        with M.detail():
            for z, y in ((-0.35, 0), (run + 0.05, rise)):
                M.hrect('yellow', -hw + 0.15, z, hw - 0.15, z + 0.3, y + 0.006)
        for sg in (-1, 1):
            xo = sg * (hw - 0.05)
            # kerb, frosted panels, flat steel posts
            with M.detail(0.5, 0.8):
                M.sweep('steel', [(xo - 0.05, -0.2), (xo - 0.05, 0.25), (xo + 0.05, 0.25), (xo + 0.05, -0.45)], [(0, 0), (run, rise)])
            k = max(1, round(run / 1.2))
            for i in range(k):
                a, b = run * i / k + 0.03, run * (i + 1) / k - 0.03
                with M.detail(0.3, 0.6):
                    for f in (-1, 1):
                        with M.vary():
                            M.quad('frost', (xo + f * 0.008, Y(a) + 0.25, a), (xo + f * 0.008, Y(b) + 0.25, b), (xo + f * 0.008, Y(b) + 1.1, b), (xo + f * 0.008, Y(a) + 1.1, a), (f, 0, 0))
            with M.detail():
                for i in range(k + 1):
                    s = run * i / k
                    M.box('steel', xo - 0.025, Y(s) + 0.2, s - 0.035, xo + 0.025, Y(s) + 1.1, s + 0.035, 0.006, 'y')
                M.sweep('glass_edge', [(xo - 0.01, 1.1), (xo + 0.01, 1.1)], [(0, 0), (run, rise)])
            xr = xo - sg * 0.1
            M.tube('chrome', fillet([(xr, 0.95, -0.3), (xr, 0.95, 0), (xr, rise + 0.95, run), (xr, rise + 0.95, run + 0.3)], 0.2), 0.022, 8, caps=True)
            for i in range(0, k + 1, 1):
                s = run * i / k
                M.tube('chrome', [(xo, Y(s) + 0.88, s), (xr, Y(s) + 0.88, s), (xr, Y(s) + 0.95, s)], 0.01, 4)
        # twin centre rails on flat posts
        for sg in (-1, 1):
            xr = sg * 0.07
            M.tube('chrome', fillet([(xr, 0.75, -0.35), (xr, 0.95, -0.35), (xr, 0.95, 0), (xr, rise + 0.95, run), (xr, rise + 0.95, run + 0.35), (xr, rise + 0.75, run + 0.35)], 0.1), 0.024, 8, caps=True)
        with M.detail():
            for i in range(7):
                s = 0.15 + (run - 0.3) * i / 6
                M.box('steel', -0.015, Y(s) - 0.1, s - 0.05, 0.015, Y(s) + 0.9, s + 0.05, 0.005)
                M.box('steel', -0.08, Y(s) + 0.88, s - 0.02, 0.08, Y(s) + 0.94, s + 0.02)
        if under:
            s0 = 0.45 / (rise / run)
            with M.chart((0, -0.45, 0), (1, 0, 0), u, 0.6):
                k = 8
                for i in range(k):
                    a, b = s0 + (run - s0) * i / k, s0 + (run - s0) * (i + 1) / k
                    M.panel('ceil', (-hw, Y(a) - 0.45, a), (1, 0, 0), u, SW, (b - a) / u[2], 0.01, 0.006, 0.015)
            with M.detail():
                M.quad('gap', (-hw, Y(s0) - 0.43, s0), (hw, Y(s0) - 0.43, s0), (hw, rise - 0.43, run), (-hw, rise - 0.43, run), (0, -1, 0))
        else:
            with M.detail():
                M.quad('ceil', (-hw, 0, 0.7), (hw, 0, 0.7), (hw, rise - 0.45, run), (-hw, rise - 0.45, run), (0, -1, 0))


def enclosure(M, hw, run, rise, ceil=3.6):
    """Enclosure of horizontal stainless slats under a bank, in the space the walk model already blocks."""
    k = rise / run
    s0, s1 = 1.1 / k, (ceil + 1.1) / k
    xo, zf = hw - 0.06, run - 0.04
    with M.detail():
        M.box('plinth', -xo, 0, s0, xo, 0.12, zf, 0, 'y')
        for sg in (-1, 1):
            M.face('gap', [(sg * xo, 0, s0), (sg * xo, 0, zf), (sg * xo, ceil, zf), (sg * xo, ceil, s1)], want=(sg, 0, 0))
        M.zrect('gap', zf, -xo, xo, 0, ceil, 1)
        # slats: a tilted face over a dark reveal
        pitch = 0.12
        for i in range(int((ceil - 0.12) / pitch)):
            y0, y1 = 0.12 + i * pitch + 0.015, 0.12 + (i + 1) * pitch
            for sg in (-1, 1):
                a, b = min(zf, (y0 + 1.1) / k), min(zf, (y1 + 1.1) / k)
                n = max(1, round((zf - a) / 1.7))
                for j in range(n):
                    e = zf - (zf - a) * j / n - 0.01
                    lo, hi = max(a, zf - (zf - a) * (j + 1) / n), max(b, zf - (zf - a) * (j + 1) / n)
                    if e - hi > 0.02:
                        M.quad('slat', (sg * (xo + 0.03), y0, lo), (sg * (xo + 0.03), y0, e), (sg * (xo + 0.005), y1, e), (sg * (xo + 0.005), y1, hi), (sg, 0.2, 0))
            for j in range(4):
                l, r = -xo + j * xo / 2 + 0.01, -xo + (j + 1) * xo / 2 - 0.01
                M.quad('slat', (l, y0, zf + 0.03), (r, y0, zf + 0.03), (r, y1, zf + 0.005), (l, y1, zf + 0.005), (0, 0.2, 1))
        for x in (-1.7, 1.7):
            M.box('header', x - 1.25, 2.35, zf, x + 1.25, 3.5, run + 0.03, 0.01, 'z')
        for sg in (-1, 1):
            M.box('header', sg * xo, 2.35, run - 3.6, sg * (hw + 0.03), 3.5, run - 1.1, 0.01)


def bank(M, G, p):
    rise = p['y1'] - p['y0']
    run = rise / 0.6
    ws = [SW if k == 's' else LW for k in p['lanes']]
    rot = 0 if p['dir'] > 0 else math.pi
    x = -sum(ws) / 2
    # Banks rising from B3 sit inside a shaft; only their upper parts are seen from B2.
    under = p['id'] == 's1'
    closed = p['id'] == 'u1'
    with M.at(p['x'], p['y0'], p['z'], rot), G.at(p['x'], p['y0'], p['z'], rot):
        if closed:
            enclosure(M, sum(ws) / 2, run, rise)
        for i, (k, w) in enumerate(zip(p['lanes'], ws)):
            # keep lane order in station x
            c = (x + w / 2) * p['dir']
            if k == 's':
                stair(M, G, c, run, rise, under)
            else:
                outer = [s for s, j in ((-p['dir'], i - 1), (p['dir'], i + 1)) if j < 0 or j >= len(ws) or p['lanes'][j] == 's']
                escalator(M, G, c, run, rise, k, outer, under)
                if not under and not closed:
                    with M.detail():
                        M.quad('ceil', (c - 0.85, 0, 1.83), (c + 0.85, 0, 1.83), (c + 0.85, rise - 1.1, run), (c - 0.85, rise - 1.1, run), (0, -1, 0))
            with M.detail():
                for z, y in ((-FLAT - 1.2, 0), (run + FLAT + 0.7, rise)):
                    if k != 's':
                        M.hrect('studs', c - 0.5, z, c + 0.5, z + 0.5, y + 0.006)
            x += w
