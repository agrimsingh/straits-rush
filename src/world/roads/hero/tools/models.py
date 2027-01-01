"""Hero street objects of the Fullerton stretch. Front (-Z) faces the road or the viewer."""
import math
from mathutils import Vector
from kit import Mat, Model, arc, bez

GREY = Mat('paint', 0x66737d, 0.05, 0.15)
DARK = Mat('paint', 0x34383c, 0.05, 0.2)
STEEL = Mat('steel', 0xb4b8ba, -0.05, 0.85)
ALU = Mat('steel', 0xa9adb0, 0.05, 0.6)
IRON = Mat('iron', 0x26282a, 0.0, 0.4)
WHITE = Mat('paint', 0xdcdad2, 0.15)
GLOBE = Mat('plastic', 0xf2eee4, -0.2, 0, 1.0)
LAMP = Mat('plastic', 0xf4f0e6, -0.1, 0, 1.2)
SIGN = Mat('atlas', 0xffffff, 0, 0, 0.2)
LIT = Mat('atlas', 0xffffff, 0, 0, 0.55)
WOOD = Mat('wood', 0x9a6440)
SOIL = Mat('soil', 0x5a4230)
GRANITE = Mat('granite', 0x8f8c86)


def slat(M, c, s, m):
    M.box(c, s, m, b=0.006 if max(s) > 0.5 else 0.004, step=2)


def shelter(M):
    """Hipped standing-seam canopy on two central columns, 10.4 x 3.2 m."""
    L, D, y0, y1, rise = 5.2, 1.6, 2.75, 3.15, 0.85
    roof = Mat('steel', 0xb4b2ae, 0.1, 0.2)
    soffit = Mat('paint', 0xb9bcbc, 0.15)
    # fascia ring with lips
    for sz in (-1, 1):
        M.box((0, (y0 + y1) / 2, sz * (D - 0.06)), (2 * L, y1 - y0, 0.12), GREY, 0.015, 1.3)
        if M.hi:
            M.box((0, y1, sz * (D - 0.05)), (2 * L + 0.08, 0.06, 0.2), GREY.tint(1.15), 0.012, 3)
            M.box((0, y0 + 0.02, sz * (D - 0.05)), (2 * L + 0.04, 0.05, 0.17), GREY.tint(0.8), 0.01, 3)
    for sx in (-1, 1):
        M.box((sx * (L - 0.06), (y0 + y1) / 2, 0), (0.12, y1 - y0 - 0.004, 2 * D - 0.2), GREY, 0.015, 1.3)
        M.panel('fascia', (sx * (L + 0.004), (y0 + y1) / 2, 0), 2.6, 0.32, SIGN, (sx, 0, 0))
        if sx > 0: M.panel('fascia', (L - 1.6, (y0 + y1) / 2, -D - 0.004), 2.6, 0.32, SIGN, (0, 0, -1))
        if M.hi:
            M.box((sx * (L - 0.05), y1, 0), (0.2, 0.058, 2 * D - 0.3), GREY.tint(1.15), 0.012, 3)
            M.box((sx * (L - 0.12), y1 + 0.06, -D + 0.02), (0.3, 0.1, 0.1), Mat('plastic', 0xd8641e), 0.02)
    # soffit
    M.grid((-L + 0.1, y0 + 0.08, -D + 0.1), (2 * L - 0.2, 0, 0), (0, 0, 2 * D - 0.2), soffit, (0, -1, 0), 0.9)
    if M.hi:
        for i in range(-6, 7):
            M.box((i * 0.8, y0 + 0.07, 0), (0.03, 0.03, 2 * D - 0.24), soffit.tint(0.7), 0, 9, top=False)
    for i in range(4):
        for sz in (-1, 1):
            x = -3.6 + i * 2.4
            M.box((x, y0 + 0.05, sz * 0.85), (1.3, 0.06, 0.16), LAMP, 0.01, 9, top=False)
    # spine beam and columns
    M.box((0, y0 - 0.02, 0), (8.4, 0.22, 0.3), GREY, 0.015, 1.4)
    for sx in (-1, 1):
        x = sx * 2.8
        M.box((x, 1.35, 0), (0.42, 2.9, 0.34), GREY, 0.02, 0.7, bottom=False)
        M.box((x, 0.0, 0), (0.6, 0.3, 0.52), GRANITE, 0.02, bottom=False)
        M.box((x, y0 - 0.02, 0), (0.2, 0.16, 2 * D - 0.3), GREY, 0.012, 1.5)
        if M.hi:
            for sz in (-1, 1):
                M.box((x, 1.4, sz * 0.172), (0.26, 2.3, 0.02), GREY.tint(0.75), 0.005, 1.2)
                M.tube([(x, 2.2, 0), (x, y0 - 0.08, sz * 0.9)], 0.04, GREY, 6)
            for q in (-1, 1):
                M.tube([(x, 2.25, 0), (x + q * 0.8, y0 - 0.1, 0)], 0.04, GREY, 6)
                for r in (-1, 1):
                    with M.at(x + q * 0.25, 0.15, r * 0.21): M.cyl(0, 0.04, 0.025, STEEL, 6)
    # hipped roof
    e, f, yr, R = L - 0.1, D - 0.1, y1 + 0.03, L - D
    top = yr + rise
    A, B, C, E = Vector((-e, yr, -f)), Vector((e, yr, -f)), Vector((e, yr, f)), Vector((-e, yr, f))
    r0, r1 = Vector((-R, top, 0)), Vector((R, top, 0))
    for pts, n in (([A, B, r1, r0], (0, f, -rise)), ([C, E, r0, r1], (0, f, rise)), ([B, C, r1], (rise, f, 0)), ([E, A, r0], (-rise, f, 0))):
        M.poly(pts, roof, Vector(n).normalized())
    cap = roof.tint(0.8)
    M.tube([r0, r1], 0.07, cap, 6)
    for p, q in ((A, r0), (E, r0), (B, r1), (C, r1)): M.tube([p, q], 0.06, cap, 6)
    if M.hi:
        seam = roof.tint(1.12)
        k = 22
        for i in range(1, k):
            x = -e + 2 * e * i / k
            run = min(f, e - abs(x))
            if run < 0.25: continue
            for sz in (-1, 1):
                a = Vector((x, yr + 0.01, sz * f)); b = Vector((x, yr + 0.01 + rise * run / f, sz * (f - run)))
                M.tube([a, b], 0.022, seam, 3)
        for sx in (-1, 1):
            for i in range(-2, 3):
                z = i * 0.5; run = f - abs(z)
                M.tube([(sx * e, yr + 0.01, z), (sx * (e - run), yr + 0.01 + rise * run / f, z)], 0.022, seam, 3)


def seat(M):
    """Back-to-back slatted bench under the shelter, 3.6 m."""
    L = 3.6
    for x in (-1.5, 0, 1.5):
        M.box((x, 0.2, 0), (0.08, 0.5, 0.5), DARK, 0.01, bottom=False)
        M.box((x, 0.4, 0), (0.08, 0.06, 1.0), DARK, 0.008)
        M.box((x, 0.7, 0), (0.06, 0.6, 0.08), DARK, 0.008)
    for sz in (-1, 1):
        if M.hi:
            for i in range(4): slat(M, (0, 0.45, sz * (0.14 + i * 0.11)), (L, 0.04, 0.09), WOOD.tint(0.9 + 0.07 * (i % 3)))
            for i in range(3):
                with M.at(0, 0.64 + i * 0.13, sz * (0.1 - i * 0.02), rx=-sz * 0.15): slat(M, (0, 0, 0), (L, 0.1, 0.035), WOOD.tint(1.0 - 0.06 * i))
            for x in (-1.75, -0.6, 0.6, 1.75):
                M.tube([(x, 0.46, sz * 0.5), (x, 0.62, sz * 0.5), (x, 0.66, sz * 0.44), (x, 0.66, sz * 0.12)], 0.018, STEEL, 6)
        else:
            M.box((0, 0.45, sz * 0.3), (L, 0.05, 0.44), WOOD); M.box((0, 0.77, sz * 0.08), (L, 0.36, 0.05), WOOD)


def boards(M):
    """Two framed timetable cases on stainless posts."""
    for x in (-1.35, 0, 1.35):
        with M.at(x, 0, 0):
            M.cyl(-0.1, 2.25, 0.045, STEEL, 10)
            if M.hi: M.lathe([(0.11, -0.05), (0.11, 0.03), (0.06, 0.06)], STEEL, 10)
    for x, r in ((-0.675, 'times'), (0.675, 'map')):
        M.box((x, 1.55, 0), (1.2, 1.2, 0.08), ALU, 0.012)
        for sz in (-1, 1):
            M.panel(r, (x, 1.55, sz * 0.043), 1.08, 1.08, SIGN, (0, 0, sz))
            if M.hi:
                for q in (-1, 1):
                    M.box((x, 1.55 + q * 0.565, sz * 0.05), (1.2, 0.06, 0.03), STEEL, 0.006, 9)
                    M.box((x + q * 0.57, 1.55, sz * 0.05), (0.06, 1.08, 0.03), STEEL, 0.006, 9)
    M.box((0, 2.22, 0), (2.9, 0.08, 0.2), ALU, 0.015, 3)


def totem(M):
    """Freestanding back-lit advertising case."""
    body = Mat('paint', 0x3a3d40, 0.0, 0.3)
    M.box((0, 0.05, 0), (1.5, 0.4, 0.42), body.tint(0.8), 0.02, bottom=False)
    M.box((0, 1.3, 0), (1.56, 2.1, 0.36), body, 0.03, 0.8)
    M.box((0, 2.42, 0), (1.66, 0.16, 0.46), body.tint(1.2), 0.03)
    M.box((0, 2.53, 0), (1.4, 0.08, 0.3), body, 0.02)
    for sz in (-1, 1):
        M.panel(f'poster{int(sz > 0)}', (0, 1.36, sz * 0.184), 1.2, 1.75, LIT, (0, 0, sz))
        if M.hi:
            for q in (-1, 1):
                M.box((q * 0.66, 1.36, sz * 0.2), (0.12, 1.99, 0.06), body.tint(1.25), 0.015, 9)
                M.box((0, 1.36 + q * 0.935, sz * 0.2), (1.2, 0.12, 0.06), body.tint(1.25), 0.015, 9)
    if M.hi:
        for sx in (-1, 1):
            for i in range(6): M.box((sx * 0.785, 0.4 + i * 0.05, 0), (0.02, 0.025, 0.2), DARK.tint(0.5), 0)


def chevron(M):
    g = Mat('paint', 0x9a9ea2, 0.05, 0.2)
    if M.hi: M.lathe([(0.13, -0.1), (0.13, 0.02), (0.085, 0.04)], g, 12)
    M.lathe([(0.085, -0.1 if not M.hi else 0.03), (0.085, 0.3), (0.085, 0.62)], g, 12)
    M.lathe([(0.087, 0.62), (0.087, 0.86)], Mat('atlas', 0xffffff, 0, 0, 0.05), 12, rect='chevron')
    M.lathe([(0.087, 0.86), (0.085, 0.9), (0.07, 0.95), (0.04, 0.98), (0, 0.99)], g, 12, crease=60)


def globe_post(M):
    """Cast-iron heritage post with five opal globes."""
    if M.hi:
        M.lathe([(0.24, -0.2), (0.24, 0.1), (0.2, 0.14), (0.2, 0.2), (0.17, 0.24)], IRON, 8, crease=30)
        M.lathe([(0.16, 0.24), (0.15, 0.5), (0.13, 0.95)], IRON, 16, flute=8)
        M.lathe([(0.13, 0.95), (0.15, 0.98), (0.15, 1.03), (0.1, 1.08), (0.11, 1.14), (0.075, 1.22)], IRON, 12)
        M.lathe([(0.07, 1.2), (0.062, 2.2), (0.055, 3.2)], IRON, 10)
        for y in (1.7, 2.9): M.lathe([(0.06, y), (0.085, y + 0.03), (0.085, y + 0.07), (0.055, y + 0.1)], IRON, 10)
        M.lathe([(0.055, 3.15), (0.12, 3.22), (0.13, 3.3), (0.08, 3.38), (0.05, 3.5), (0.05, 3.72)], IRON, 10)
    else:
        M.lathe([(0.22, -0.2), (0.13, 1.0), (0.07, 1.2), (0.055, 3.75)], IRON, 8)
    def head(x, y, z, r):
        with M.at(x, y, z):
            M.lathe([(0.03, 0), (0.05, 0.06), (0.11, 0.12), (0.1, 0.15)] if M.hi else [(0.04, 0), (0.1, 0.14)], IRON, 8)
            M.ball((0, 0.13 + r * 0.95, 0), r, GLOBE, 12, 1.12)
    head(0, 3.7, 0, 0.21)
    for i in range(4):
        a = i * math.pi / 2 + math.pi / 4; c, s = math.cos(a), math.sin(a)
        P = lambda d, y: (c * d, y, s * d)
        M.tube(bez(P(0.05, 3.25), P(0.42, 3.05), P(0.42, 3.42), 6 if M.hi else 2), 0.028, IRON, 6)
        if M.hi:
            M.tube(bez(P(0.06, 2.95), P(0.3, 2.95), P(0.3, 3.17), 4), 0.016, IRON, 4)
            M.tube([P(0.3 + 0.07 * math.cos(t), 3.05 + 0.07 * math.sin(t)) for t in [k * 1.1 for k in range(6)]], 0.012, IRON, 4)
        head(c * 0.42, 3.4, s * 0.42, 0.15)


def picket(M):
    """Low white picket-edged bed, 3.2 x 2.4 m."""
    X, Z = 1.6, 1.2
    M.box((0, 0.0, 0), (2 * X - 0.1, 0.5, 2 * Z - 0.1), SOIL, 0, 1.2, bottom=False)
    for (cx, cz, ln, ry) in ((0, -Z, 2 * X, 0), (0, Z, 2 * X, math.pi), (-X, 0, 2 * Z, math.pi / 2), (X, 0, 2 * Z, -math.pi / 2)):
        with M.at(cx, 0, cz, ry=ry):
            if M.hi:
                n = int(ln / 0.13)
                for i in range(n):
                    x = -ln / 2 + (i + 0.5) * ln / n; w = 0.045
                    m = WHITE.tint(M.rng.uniform(0.85, 1.0))
                    M.prism([(-0.015, -0.1), (0.015, -0.1), (0.015, 0.42), (-0.015, 0.42)], x - w, x + w, m, step=9)
                    M.poly([(x - w, 0.42, -0.015), (x + w, 0.42, -0.015), (x, 0.48, 0)], m, (0, 0.2, -1))
                    M.poly([(x - w, 0.42, 0.015), (x + w, 0.42, 0.015), (x, 0.48, 0)], m, (0, 0.2, 1))
                for y in (0.12, 0.34): M.box((0, y, 0.03), (ln, 0.05, 0.03), WHITE.tint(0.8), 0, 9)
            else: M.box((0, 0.18, 0), (ln, 0.56, 0.05), WHITE)
    for i, (x, z) in enumerate(((-0.75, -0.45), (0.75, -0.45), (-0.75, 0.45), (0.75, 0.45))):
        M.shrub((x, 0.25, z), (0.85, 0.5, 0.65), 56, 0x557d2e if i % 3 else 0x6b7a2c, 0.2)


def pot(M):
    clay = Mat('clay', 0xb5653f)
    if M.hi: M.lathe([(0.17, -0.05), (0.18, 0.02), (0.21, 0.2), (0.25, 0.42), (0.28, 0.43), (0.285, 0.52), (0.25, 0.53), (0.24, 0.47)], clay, 16)
    else: M.lathe([(0.17, -0.05), (0.27, 0.52), (0.24, 0.48)], clay, 12)
    M.lathe([(0.25, 0.48), (0, 0.48)], SOIL, 12)
    M.shrub((0, 0.47, 0), (0.3, 0.5, 0.3), 90, 0x4d7a2a, 0.15, flower=0xd8445a)


def urn(M):
    st = Mat('concrete', 0xcfc3a4, -0.1)
    if M.hi: M.lathe([(0.24, -0.05), (0.25, 0.08), (0.22, 0.12), (0.27, 0.4), (0.33, 0.62), (0.36, 0.64), (0.37, 0.72), (0.38, 0.76), (0.37, 0.82), (0.32, 0.83), (0.31, 0.76)], st, 18)
    else: M.lathe([(0.24, -0.05), (0.37, 0.8), (0.31, 0.76)], st, 12)
    M.lathe([(0.32, 0.77), (0, 0.77)], SOIL, 12)
    M.shrub((0, 0.76, 0), (0.42, 0.62, 0.42), 120, 0x46702a, 0.17)


def chain(M):
    """One post and the chain swag to the next post 2.4 m along +X."""
    M.lathe([(0.08, -0.1), (0.08, 0.05), (0.045, 0.1), (0.035, 0.85), (0.05, 0.88), (0.03, 0.92)] if M.hi else [(0.05, -0.1), (0.035, 0.92)], IRON, 8)
    M.ball((0, 0.97, 0), 0.055, IRON, 8)
    n = 10 if M.hi else 4
    M.tube([(2.4 * i / n, 0.85 - 1.3 * (i / n) * (1 - i / n), 0) for i in range(n + 1)], 0.014 if M.hi else 0.025, IRON, 4)


def post_end(M):
    M.lathe([(0.08, -0.1), (0.08, 0.05), (0.045, 0.1), (0.035, 0.85), (0.05, 0.88), (0.03, 0.92)] if M.hi else [(0.05, -0.1), (0.035, 0.92)], IRON, 8)
    M.ball((0, 0.97, 0), 0.055, IRON, 8)


def bench(M):
    """White slatted heritage bench on cast frames."""
    L = 1.8
    for x in (-0.82, 0.82):
        M.tube(bez((x, -0.05, -0.3), (x, 0.2, -0.2), (x, 0.66, -0.28), 5 if M.hi else 1), 0.03, IRON, 6)
        M.tube(bez((x, -0.05, 0.32), (x, 0.4, 0.12), (x, 0.92, 0.34), 6 if M.hi else 2), 0.03, IRON, 6)
        M.tube([(x, 0.41, -0.27), (x, 0.4, 0.2)], 0.028, IRON, 6)
        M.tube(bez((x, 0.64, -0.34), (x, 0.7, 0), (x, 0.66, 0.25), 4 if M.hi else 1), 0.03, IRON, 6)
        if M.hi:
            M.tube(arc((x, 0.53, -0.12), 0.1, 0, 5.5, 10, 'zy'), 0.012, IRON, 4)
            M.tube(arc((x, 0.3, 0.0), 0.08, 0, 5.5, 8, 'zy'), 0.012, IRON, 4)
            M.tube([(x, 0.2, -0.24), (x, 0.22, 0.24)], 0.018, IRON, 4)
    if M.hi:
        for i in range(5): slat(M, (0, 0.45 - 0.006 * i, -0.24 + i * 0.1), (L, 0.035, 0.08), WHITE)
        for i in range(4):
            with M.at(0, 0.56 + i * 0.11, 0.2 + i * 0.035, rx=0.3): slat(M, (0, 0, 0), (L, 0.085, 0.03), WHITE)
        with M.at(0, 0.98, 0.335, rx=0.3): M.box((0, 0, 0), (L + 0.06, 0.06, 0.05), WHITE, 0.012, 3)
    else:
        M.box((0, 0.44, -0.04), (L, 0.05, 0.5), WHITE)
        with M.at(0, 0.74, 0.26, rx=0.3): M.box((0, 0, 0), (L, 0.45, 0.04), WHITE)


def bench_stone(M):
    """Timber seat on granite plinths for the promenade."""
    L = 2.2
    for x in (-0.75, 0.75):
        M.box((x, 0.12, 0), (0.3, 0.5, 0.56), GRANITE, 0.025, 0.5, bottom=False)
    if M.hi:
        for i in range(6): slat(M, (0, 0.42, -0.275 + i * 0.11), (L, 0.08, 0.095), WOOD.tint(0.85 + 0.08 * ((i * 7) % 4)))
        for x in (-0.75, 0.75):
            M.tube([(x, 0.4, 0.3), (x, 0.85, 0.42)], 0.025, STEEL, 6)
        for i in range(3):
            with M.at(0, 0.62 + i * 0.12, 0.33 + i * 0.032, rx=0.26): slat(M, (0, 0, 0), (L - 0.2, 0.1, 0.04), WOOD.tint(0.95 + 0.05 * i))
    else:
        M.box((0, 0.42, 0), (L, 0.08, 0.64), WOOD)
        with M.at(0, 0.74, 0.36, rx=0.26): M.box((0, 0, 0), (L - 0.2, 0.34, 0.05), WOOD)


def attenuator(M):
    """Stacked-fin crash cushion; the nose points to -Z."""
    w = Mat('paint', 0xc9cbcc, 0.15, 0.2)
    core = Mat('paint', 0x6d7074, 0.1, 0.3)
    M.prism([(-1.5, -0.15), (1.3, -0.15), (1.3, 0.5), (-0.6, 0.5), (-1.0, 0.22), (-1.5, 0.14)], -0.45, 0.45, w)
    M.box((0, 0.95, 0.35), (0.6, 1.0, 1.5), core, 0.03)
    for i in range(5):
        y = 0.55 + i * 0.23; z0 = -1.05 + i * 0.1; hw = 0.62 - i * 0.015
        ring = [(-hw + 0.2, z0), (hw - 0.2, z0), (hw, z0 + 0.25), (hw, 1.25), (-hw, 1.25), (-hw, z0 + 0.25)]
        def lvl(k, yy, inset): return [Vector((x * (1 - inset), yy, z * (1 - inset * 0.6))) for x, z in ring]
        a, b, c = lvl(0, y - 0.05, 0), lvl(0, y + 0.03, 0), lvl(0, y + 0.09, 0.18)
        ctr = Vector((0, y, 0.2))
        for j in range(6):
            k = (j + 1) % 6
            n = ((a[j] + a[k]) / 2 - ctr); n.y = 0; n.normalize()
            M.poly([a[j], a[k], b[k], b[j]], w.tint(0.85), n)
            M.poly([b[j], b[k], c[k], c[j]], w, (n * 0.5 + Vector((0, 1, 0))).normalized())
        M.poly(c, w, (0, 1, 0)); M.poly(a, core, (0, -1, 0))
    M.prism([(-0.55, 1.5), (1.2, 1.5), (1.2, 1.85), (-0.1, 1.85), (-0.4, 1.72)], -0.36, 0.36, w)
    if M.hi:
        for sx in (-1, 1):
            for i in range(4):
                with M.at(sx * 0.31, 0.66 + i * 0.23, 0.4): M.box((0, 0, 0), (0.04, 0.1, 0.9), DARK, 0)


def planter_pink(M):
    """Painted concrete trough with bougainvillea, 2.6 x 1.2 m."""
    p = Mat('concrete', 0xd9a9a6, -0.1)
    X, Z, H = 1.3, 0.6, 0.8
    M.box((0, 0.0, 0), (2 * X - 0.12, 0.3, 2 * Z - 0.12), p.tint(0.7), 0.01, bottom=False)
    for sz in (-1, 1): M.box((0, (H + 0.12) / 2, sz * (Z - 0.06)), (2 * X, H - 0.12, 0.12), p, 0.02, 0.7)
    for sx in (-1, 1): M.box((sx * (X - 0.06), (H + 0.12) / 2, 0), (0.118, H - 0.124, 2 * Z - 0.22), p, 0.015, 0.7)
    M.grid((-X + 0.1, H - 0.08, -Z + 0.1), (2 * X - 0.2, 0, 0), (0, 0, 2 * Z - 0.2), SOIL, (0, 1, 0), 1)
    for x in (-0.75, 0, 0.75): M.shrub((x, H - 0.1, 0), (0.62, 0.7, 0.6), 130, 0x4a6e2c, 0.18, flower=0xc85aa8)


def slotted(M, x0, x1, y0, y1, depth, holes, m, n=6):
    """Slab along X pierced by stadium-shaped holes [(cx, cy, rx, ry), ...], one per equal cell."""
    w = (x1 - x0) / len(holes)
    for i, (cx, cy, rx, ry) in enumerate(holes):
        a, b = x0 + i * w, x0 + (i + 1) * w
        inner, outer = [], []
        for side in (1, -1):
            ox = cx + side * (rx - ry)
            for k in range(n + 1):
                t = -math.pi / 2 + math.pi * k / n + (0 if side > 0 else math.pi)
                dx, dy = math.cos(t), math.sin(t)
                inner.append((ox + dx * ry, cy + dy * ry, dx, dy))
                # project from the cap centre, stretched so the outline covers the cell corners
                ex, ey = dx * ((b - ox) if side > 0 else (ox - a)), dy * (y1 - y0)
                q = min(((b if side > 0 else a) - ox) / ex if abs(ex) > 1e-6 else 1e9, ((y1 if dy > 0 else y0) - cy) / ey if abs(ey) > 1e-6 else 1e9)
                outer.append((ox + ex * q, cy + ey * q))
        N = len(inner)
        for j in range(N):
            q = (j + 1) % N
            (ix, iy, nx, ny), (jx, jy, _, _) = inner[j], inner[q]
            for sz in (-1, 1):
                z = sz * depth
                M.poly([(*outer[j], z), (*outer[q], z), (jx, jy, z), (ix, iy, z)], m, (0, 0, sz))
            nrm = Vector((-(nx + inner[q][2]), -(ny + inner[q][3]), 0)).normalized()
            M.poly([(ix, iy, -depth), (jx, jy, -depth), (jx, jy, depth), (ix, iy, depth)], m.tint(0.8), nrm)
    for x, sx in ((x0, -1), (x1, 1)):
        M.poly([(x, y0, -depth), (x, y0, depth), (x, y1, depth), (x, y1, -depth)], m, (sx, 0, 0))


def barrier(M, color):
    """Water-filled plastic barrier with two oval openings, 1.9 m along X."""
    m = Mat('plastic', color, 0.05)
    M.prism([(-0.26, -0.08), (0.26, -0.08), (0.26, 0.14), (0.14, 0.32), (-0.14, 0.32), (-0.26, 0.14)], -0.92, 0.92, m.tint(0.92), step=0.9)
    M.prism([(-0.14, 0.62), (0.14, 0.62), (0.12, 0.78), (0.09, 0.84), (-0.09, 0.84), (-0.12, 0.78)], -0.92, 0.92, m, step=0.9)
    slotted(M, -0.92, 0.92, 0.32, 0.62, 0.14, [(-0.46, 0.47, 0.3, 0.09), (0.46, 0.47, 0.3, 0.09)], m, 6 if M.hi else 2)
    if M.hi:
        for x in (-0.55, 0.55):
            for sz in (-1, 1):
                M.box((x, 0.07, sz * 0.262), (0.32, 0.1, 0.01), Mat('plastic', 0x1c1c1c, 0.3), 0)
                M.panel('reflect', (x, 0.7, sz * 0.141), 0.4, 0.06, Mat('atlas', 0xffffff), (0, 0, sz))
        with M.at(0, 0.84, 0): M.cyl(0, 0.04, 0.06, DARK, 10)
        with M.at(0.96, 0, 0): M.cyl(0.1, 0.7, 0.06, m, 8)


def stripes(M, W, H, m, pitch=0.34, slope=1.0):
    """Diagonal black bands on a W x H face in the local XY plane, facing -Z, bottom at y = 0."""
    def clip(poly, f):
        out = []
        for i, p in enumerate(poly):
            q = poly[(i + 1) % len(poly)]; a, b = f(p), f(q)
            if a >= 0: out.append(p)
            if (a >= 0) != (b >= 0):
                t = a / (a - b); out.append((p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t))
        return out
    k = -W / 2 - H - pitch
    while k < W / 2 + H:
        poly = [(k, 0), (k + pitch / 2, 0), (k + pitch / 2 + slope * H, H), (k + slope * H, H)]
        poly = clip(clip(poly, lambda p: p[0] + W / 2), lambda p: W / 2 - p[0])
        if len(poly) >= 3: M.poly([(x, y, -0.006) for x, y in poly], m, (0, 0, -1))
        k += pitch


def cushion(M):
    """Hazard-striped crash cushion at the head of the median railing; the nose points to -Z."""
    yel, blk = Mat('plastic', 0xe0a81c, 0.1), Mat('plastic', 0x1e1d1b, 0.15)
    X, Z, H = 0.5, 0.6, 1.1
    M.box((0, (H - 0.1) / 2, 0), (2 * X, H + 0.1, 2 * Z), yel, 0.05, 0.6, bottom=False)
    for (x, z, ry, w, sl) in ((0, -Z, 0, 2 * X, 1), (0, Z, math.pi, 2 * X, -1), (X, 0, -math.pi / 2, 2 * Z, 1), (-X, 0, math.pi / 2, 2 * Z, -1)):
        with M.at(x, 0.06, z, ry=ry): stripes(M, w - 0.1, H - 0.12, blk, 0.32, sl)
    M.box((0, H + 0.01, 0), (2 * X - 0.12, 0.04, 2 * Z - 0.12), Mat('paint', 0x8a6a2a, 0.2), 0.01)
    if M.hi:
        M.box((0, 0.0, 0), (2 * X + 0.06, 0.14, 2 * Z + 0.06), blk, 0.015, bottom=False)


MODELS = {
    'shelter': shelter, 'seat': seat, 'boards': boards, 'totem': totem, 'chevron': chevron,
    'globe': globe_post, 'picket': picket, 'pot': pot, 'urn': urn, 'chain': chain, 'post': post_end,
    'bench': bench, 'benchStone': bench_stone, 'attenuator': attenuator, 'cushion': cushion, 'trough': planter_pink,
    'barrierRed': lambda M: barrier(M, 0xc8352c), 'barrierWhite': lambda M: barrier(M, 0xdcdcd6),
}
