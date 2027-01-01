"""Finishes and fittings of the Bayfront platform hall, after the reference photographs."""
import math

import numpy as np

from geom import (ALU, DARKGLASS, FRIT, FRIT_HI, FROST, GLOW, GRANITE, GRILLE, LOUVRE, PAINT, PERF, PLAIN, RIB, SATIN, SCREEN, SLATS, FINS, CELLS, STEEL, STUDS,
                  TERRAZZO, TREAD, V, VINYL, WASH, fillet, mat, norm)

# ---------------------------------------------------------------- finishes
mat('terrazzo', 0x7f7e7c, TERRAZZO, 0.2, bake=0.7)
mat('terrazzo_pale', 0x939290, TERRAZZO, 0.2, bake=0.75)
mat('granite', 0x7c7a77, GRANITE, 0.25, bake=0.3)
mat('tread_stone', 0x6a6865, GRANITE, 0.4, bake=0.25)
mat('nosing', 0x3e3d3b, GRANITE, 0.6)
mat('plinth', 0x1c1c1e, PLAIN, 0.3)
mat('gap', 0x3a3b3c, PLAIN, 0.8)
mat('wall', 0xb0b1b0, ALU, 0.3, 0.5, bake=0.7)
mat('ceil', 0x9a9a9a, ALU, 0.16, 1.0, bake=0.65)
mat('ceil_perf', 0x969594, PERF, 0.18, 1.0, bake=0.65)
mat('soffit', 0xa8a7a4, PAINT, 0.6, bake=0.6)
mat('reflector', 0xc4d6f0, WASH, 0.7, bake=0.7, lit=0.6, gamma=1.6)
mat('rib', 0xaaa9a6, RIB, 0.5, bake=0.6)
mat('steel', 0xb8babc, STEEL, 0.26, 1.0, bake=0.6)
mat('steel_dark', 0x8d9093, STEEL, 0.32, 1.0, bake=0.3)
mat('chrome', 0xd6d8da, PLAIN, 0.12, 1.0, bake=0.5)
mat('frame', 0xa4a7a8, STEEL, 0.35, 0.6, bake=0.35)
mat('psd', 0x2a2e34, PAINT, 0.4, 0.2)
mat('header', 0x141821, PAINT, 0.45)
mat('rubber', 0x151515, PLAIN, 0.35)
mat('black', 0x141414, PLAIN, 0.6)
mat('brush', 0x1d1d1d, PLAIN, 0.9)
mat('plate', 0xa9acae, TREAD, 0.35, 0.9, bake=0.4)
mat('frit', 0x9ea6a3, FRIT, 0.15, bake=0.4)
mat('frit_hi', 0x8e9995, FRIT_HI, 0.1, bake=0.35)
mat('frost', 0xaeb8b3, FROST, 0.25, e=0.15, bake=0.4)
mat('glass_edge', 0x6f9484, PLAIN, 0.2)
mat('grille', 0x55575a, GRILLE, 0.5, 0.3)
mat('mat_black', 0x2a2b2e, VINYL, 0.22)
mat('mat_red', 0x9c4038, VINYL, 0.35)
mat('mat_green', 0x3d6448, VINYL, 0.35)
mat('mat_foot', 0x3a3a3a, VINYL, 0.4)
mat('yellow', 0xc9a227, VINYL, 0.5)
mat('studs', 0xa8a8a6, STUDS, 0.35, 0.7, bake=0.35)
mat('lamp', 0xfff3e4, GLOW, 0.5, e=8.0)
mat('strip', 0xfff6ec, GLOW, 0.5, e=2.2)
mat('cove', 0xeef3ff, GLOW, 0.5, e=2.6)
mat('green_lamp', 0x30e080, GLOW, 0.5, e=4.0)
mat('red_lamp', 0xff3020, GLOW, 0.5, e=4.0)
mat('white', 0xc8c8c4, PAINT, 0.45)
mat('grey', 0xa4a6a6, PAINT, 0.5)
mat('seat', 0x2a2c2f, PLAIN, 0.3, 0.3)
mat('concrete', 0x6d6a66, PLAIN, 0.9)
mat('dots', 0xa0a2a4, PLAIN, 0.5)
mat('estop_y', 0xcfa21e, PAINT, 0.5)
mat('estop_r', 0x9e2a22, PAINT, 0.4)
mat('label_g', 0x2e7a4a, PAINT, 0.5)
mat('darkglass', 0x1c2226, DARKGLASS, 0.1)
mat('glass', 0x2a3a3c, PLAIN, 0.05, e=0.12 * 8)
mat('screen', 0xa4aaa8, SCREEN, 0.05, e=0.08 * 8, bake=0.2)
mat('board', 0x1d2c4a, PAINT, 0.4, e=0.5, bake=0.1)
mat('board_lit', 0xe6e2d8, GLOW, 0.5, e=0.9)
mat('board_amber', 0xe8a040, GLOW, 0.5, e=1.2)
mat('glass_green', 0x34504a, PLAIN, 0.05, e=0.16 * 8)
mat('louvre', 0xfff6ec, LOUVRE, 0.5, e=1.5)
mat('slat', 0xb0b2b4, SATIN, 0.3, 1.0, bake=0.55)
mat('satin', 0xc0c2c4, SATIN, 0.36, 1.0, bake=0.6)
mat('vault', 0xb4b4b2, SATIN, 0.3, 0.5, bake=0.7, lit=0.95)
mat('ceil_hi', 0xa4a4a2, ALU, 0.18, 1.0, bake=0.65, lit=1.3)
mat('lining', 0x9a9b9b, PAINT, 0.6, bake=0.6, lit=1.3)
# B3
mat('slats', 0xb4b6b8, SLATS, 0.3, 1.0, bake=0.5)
mat('fins', 0x9c9b96, FINS, 0.4, bake=0.6, lit=0.7)
mat('cells', 0xfff6ec, CELLS, 0.5, e=1.2)
mat('joint', 0x8c8c8a, PAINT, 0.5, bake=0.6, e=0.03)
mat('slot', 0x7c7e80, GRILLE, 0.5, 0.3, bake=0.3)
mat('mat_stone', 0x26272a, VINYL, 0.5)
mat('lamp_cool', 0xf2f6ff, GLOW, 0.5, e=8.0)
mat('hatch', 0x55565a, PAINT, 0.5)

WARM = (1.0, 0.95, 0.89)
NEUTRAL = (1.0, 0.97, 0.94)
COOL = (0.93, 0.96, 1.0)


# ---------------------------------------------------------------- ceiling services
def downlight(M, x, y, z, power=260, r=0.1, spread=110, group='main', size=0.25, lamp='lamp', color=WARM):
    with M.detail():
        M.lathe('chrome', (x, y, z), [(r, -0.004), (r * 1.3, -0.012), (r * 1.4, 0.0)], 12)
        M.disc(lamp, (x, y - 0.006, z), r, seg=12)
    M.light('AREA', (x, y - 0.05, z), power, size, color, spread=spread, group=group)


def diffuser(M, x, y, z, r=0.32):
    with M.detail():
        M.disc('black', (x, y - 0.004, z), r * 0.95, seg=16)
        for k in (1.0, 0.75, 0.5, 0.28):
            M.lathe('white', (x, y, z), [(r * (k - 0.12), -0.03), (r * k, -0.012), (r * k, 0.0)], 16)
        M.disc('white', (x, y - 0.03, z), r * 0.16, seg=10)


def speaker(M, x, y, z):
    M.lathe('white', (x, y, z), [(0.1, -0.012), (0.13, -0.006), (0.13, 0)], 12)
    M.disc('grille', (x, y - 0.012, z), 0.1)


def detector(M, x, y, z):
    M.lathe('white', (x, y, z), [(0, -0.05), (0.04, -0.05), (0.06, -0.03), (0.07, 0)], 8)


def sprinkler(M, x, y, z):
    M.lathe('chrome', (x, y, z), [(0, -0.012), (0.035, -0.01), (0.04, 0)], 8)


def dome_cam(M, x, y, z, drop=0.0):
    if drop:
        M.tube('white', [(x, y, z), (x, y - drop, z)], 0.02, 6)
    y -= drop
    M.lathe('white', (x, y, z), [(0.08, -0.08), (0.09, -0.06), (0.09, 0)], 10)
    M.lathe('darkglass', (x, y, z), [(0, -0.15), (0.05, -0.135), (0.075, -0.1), (0.08, -0.08)], 10)


def rod_cam(M, x, y, z, rot, drop=0.4):
    """Bullet camera on a drop rod, as seen over the Bayfront platforms."""
    with M.detail(), M.at(x, y, z, rot):
        M.lathe('grey', (0, 0, 0), [(0.02, -0.02), (0.06, -0.01), (0.06, 0)], 8)
        M.tube('grey', [(0, 0, 0), (0, -drop, 0)], 0.018, 6)
        M.box('grey', -0.02, -drop - 0.05, -0.02, 0.02, -drop + 0.01, 0.02)
        c, s = math.cos(0.35), math.sin(0.35)
        with M.at(0, -drop - 0.1, 0.02, R=np.array([[1, 0, 0], [0, c, -s], [0, s, c]])):
            M.box('white', -0.05, -0.05, -0.16, 0.05, 0.05, 0.14, 0.012)
            M.box('white', -0.06, 0.05, -0.17, 0.06, 0.062, 0.2)
            M.disc('darkglass', (0, 0, 0.143), 0.035, (0, 0, 1), 10)


def services(M, x, y, z, i):
    k = i % 8
    if k in (0, 4):
        diffuser(M, x, y, z)
    elif k in (1, 6):
        speaker(M, x, y, z)
    elif k == 2:
        detector(M, x, y, z)
    elif k == 3:
        dome_cam(M, x, y, z)
    elif k == 5:
        rod_cam(M, x, y, z, (i * 2.4) % 6.28, 0.35)
    else:
        sprinkler(M, x, y, z)


# ---------------------------------------------------------------- columns
def column(M, x0, z0, x1, z1, y0, y1, course=1.1, plinth=0.15, faces='xXzZ', m='granite', density=1.3):
    """Granite-clad column with open joints, chamfered corners and a black plinth."""
    c = 0.02
    if plinth:
        with M.detail(0.1):
            M.box('plinth', x0 + 0.005, y0, z0 + 0.005, x1 - 0.005, y0 + plinth, z1 - 0.005, 0.01, 'y')
    a = y0 + plinth
    h = y1 - a
    sides = {
        'Z': ((x0 + c, a, z1), (1, 0, 0), x1 - x0 - 2 * c),
        'z': ((x1 - c, a, z0), (-1, 0, 0), x1 - x0 - 2 * c),
        'X': ((x1, a, z1 - c), (0, 0, -1), z1 - z0 - 2 * c),
        'x': ((x0, a, z0 + c), (0, 0, 1), z1 - z0 - 2 * c),
    }
    for k in faces:
        o, u, w = sides[k]
        M.panels(m, o, u, (0, 1, 0), w, h, 1.4, course, gap=0.006, b=0.005, depth=0.015, density=density)
    with M.detail():
        for cx, sx in ((x0, 1), (x1, -1)):
            for cz, sz in ((z0, 1), (z1, -1)):
                n0, n1 = V(-sx, 0, 0), V(0, 0, -sz)
                p, q = V(cx, a, cz + sz * c), V(cx + sx * c, a, cz)
                up = V(0, h, 0)
                M.face(m, [p, q, q + up, p + up], [norm(n0 * 2 + n1), norm(n1 * 2 + n0), norm(n1 * 2 + n0), norm(n0 * 2 + n1)], want=n0 + n1)


# ---------------------------------------------------------------- rails and furniture
def balustrade(M, G, a, b, y, h=1.1):
    """Frameless glass balustrade in a steel shoe with a capped handrail."""
    (ax, az), (bx, bz) = a, b
    L = math.hypot(bx - ax, bz - az)
    if L < 0.05:
        return
    rot = math.atan2(-(bz - az), bx - ax)
    n = max(1, round(L / 1.5))
    with M.at(ax, y, az, rot), G.at(ax, y, az, rot):
        with M.detail(0.5, 0.6):
            M.box('steel', -0.04, 0, -0.045, L + 0.04, 0.13, 0.045, 0.012, 'y')
            M.box('black', 0, 0.13, -0.014, L, 0.136, 0.014, 0, 'y')
        for i in range(n):
            p, q = i * L / n + 0.008, (i + 1) * L / n - 0.008
            G.zrect('glass', 0, p, q, 0.13, h - 0.03, 1)
            with M.detail():
                M.box('glass_edge', p, 0.13, -0.008, p + 0.012, h - 0.03, 0.008, 0, 'yY')
        with M.detail():
            M.box('steel', -0.03, h - 0.04, -0.025, L + 0.03, h, 0.025, 0.006)
        M.tube('chrome', [(-0.03, h + 0.01, 0), (L + 0.03, h + 0.01, 0)], 0.028, 8, caps=True)


def guard_rail(M, x, y, z0, z1):
    M.tube('chrome', fillet([(x, y, z0), (x, y + 1.0, z0), (x, y + 1.0, z1), (x, y, z1)], 0.1), 0.024, 8)
    M.tube('chrome', [(x, y + 0.55, z0), (x, y + 0.55, z1)], 0.016, 6)
    for z in (z0, z1):
        M.lathe('steel', (x, y, z), [(0.07, 0), (0.07, 0.012), (0.03, 0.02), (0.024, 0.04)], 10)


def guide(M, a, b, y, w=0.36, bars=4, m='steel'):
    """Four raised stainless bars, broken into 0.3 m lengths."""
    (ax, az), (bx, bz) = a, b
    L = math.hypot(bx - ax, bz - az)
    rot = math.atan2(-(bz - az), bx - ax)
    n = max(1, round(L / 0.3))
    with M.at(ax, y, az, rot), M.detail():
        for k in range(bars):
            o = (k - (bars - 1) / 2) * w / bars
            for i in range(n):
                p, q = i * L / n + 0.02, (i + 1) * L / n - 0.02
                M.extrude(m, [(0, 0, o - 0.016), (0, 0.006, o - 0.011), (0, 0.006, o + 0.011), (0, 0, o + 0.016)], (p, 0, 0), (q, 0, 0), smooth=True)


def bench(M, x, y, z, rot):
    """Backless bench: dark seats on a steel frame with splayed legs and looped armrests."""
    with M.at(x, y, z, rot), M.detail(0.2, 1.5):
        for i in (-1, 0, 1):
            c = i * 0.62
            M.box('seat', c - 0.28, 0.42, -0.23, c + 0.28, 0.46, 0.23, 0.012)
            M.box('steel', c - 0.3, 0.37, -0.25, c + 0.3, 0.425, 0.25, 0.008)
        for e in (-0.93, -0.31, 0.31, 0.93):
            M.tube('chrome', fillet([(e, 0.42, -0.19), (e, 0.64, -0.17), (e, 0.64, 0.15), (e, 0.42, 0.17)], 0.07), 0.018, 8)
            for s in (-1, 1):
                M.extrude('steel_dark', [(-0.025, 0.38, s * 0.12), (0.025, 0.38, s * 0.12), (0.025, 0.38, s * 0.17), (-0.025, 0.38, s * 0.17)],
                          (e, 0, 0), (e, -0.38, s * 0.08), closed=True)
            M.box('steel_dark', e - 0.03, 0, -0.27, e + 0.03, 0.025, 0.27, 0.006, 'y')


def stand(M, x, y, z, rot, n=3, head=True):
    """Brushed steel light boxes on dark posts. The lit faces stay procedural at z = +-0.044."""
    pitch, half = 0.95, n * 0.95 / 2
    with M.at(x, y, z, rot), M.detail(0.3):
        for i in range(n + 1):
            c = -half + i * pitch
            M.box('psd', c - 0.035, 0, -0.045, c + 0.035, 2.3, 0.045, 0.008, 'y')
            M.box('steel_dark', c - 0.07, 0, -0.09, c + 0.07, 0.015, 0.09, 0.005, 'y')
        for i in range(n):
            c = -half + (i + 0.5) * pitch
            M.box('steel', c - 0.44, 0.74, -0.04, c + 0.44, 2.26, 0.04, 0.01)
            for s in (-1, 1):
                zz = s * 0.05
                for (a0, b0, a1, b1) in ((-0.44, 0.74, 0.44, 0.79), (-0.44, 2.21, 0.44, 2.26), (-0.44, 0.79, -0.39, 2.21), (0.39, 0.79, 0.44, 2.21)):
                    M.box('steel', c + a0, b0, s * 0.035, c + a1, b1, zz, 0.005, 'z' if s > 0 else 'Z')
            M.light('AREA', (c, 1.5, 0.1), 12, 0.7, (1, 1, 1), d=(0, 0, 1), size2=1.3, group='sign')
            M.light('AREA', (c, 1.5, -0.1), 12, 0.7, (1, 1, 1), d=(0, 0, -1), size2=1.3, group='sign')
        if head:
            M.box('header', -half, 2.3, -0.04, half, 2.65, 0.04, 0.008)
