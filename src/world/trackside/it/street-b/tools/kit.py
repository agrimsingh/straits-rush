"""Builds the temporary street-race kit in Blender and writes kit.bin.
blender -b --factory-startup --python kit.py -- OUT_DIR [--preview]
"""
import gzip, json, math, os, struct, sys
import numpy as np
import bpy, bmesh
from mathutils import Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from model import *

args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else ['.']
OUT = args[0]
GALV, DARK, ALU, BLACK, CONC = 0xa9adb0, 0x3a3d41, 0xb4b8bc, 0x26272a, 0x9a978f
KIT = {}


def module(length=0.0, depth=0.5, tile=True):
    def wrap(f):
        KIT[f.__name__] = (f, length, depth, tile)
        return f
    return wrap


def mirror(half):
    """Front half profile [(z, y)] bottom to top -> closed outline."""
    return half + [(-z, y) for z, y in reversed(half)]


# ------------------------------------------------------------------ moulded barriers
def loft(m, stations, **k):
    """stations: [(x, [(z, y), ...])] with equal point counts; closed outlines swept along x."""
    bm = bmesh.new()
    rings = [[bm.verts.new((x, y, z)) for z, y in prof] for x, prof in stations]
    n = len(rings[0])
    for a, b in zip(rings, rings[1:]):
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new((a[i], a[j], b[j], b[i]))
    bm.faces.new(rings[0]); bm.faces.new(rings[-1][::-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.normal_update()
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.normal.y < -0.99 and f.calc_center_median().y < 1e-3], context='FACES_ONLY')
    return m.add(bm, recalc=False, **k)


def water_body(m, L, H, D, panels=3):
    """Rotomoulded water barrier: one shell with moulded recesses, forklift notches and a flared foot."""
    h = L / 2 - 0.03
    z0, z1, z2 = D / 2, D / 2 * 0.68, D / 2 * 0.54
    k = H / 1.0
    ya, yb = 0.52 * k, H - 0.13
    face = lambda y: z1 + (z2 - z1) * (y - 0.44 * k) / (H - 0.07 - 0.44 * k)
    if m.hi:
        def prof(rec=0.0, notch=0.0, inset=0.0, top=0.0):
            r = 0.035 * rec
            half = [(z0, 0.1 * notch), (z0, 0.2 * k), (z0 - 0.025, 0.26 * k), (z1, 0.44 * k),
                    (face(ya), ya), (face(ya + 0.04) - r, ya + 0.04), (face(yb - 0.04) - r, yb - 0.04), (face(yb), yb),
                    (z2, H - 0.07), (z2 - 0.05, H)]
            f = lambda z, y: (z - inset, y - (top if y > H * 0.6 else 0))
            # The face away from the track keeps only the outline.
            back = [half[i] for i in (0, 1, 3, 8, 9)]
            return [f(z, y) for z, y in half] + [(-f(z, y)[0], f(z, y)[1]) for z, y in reversed(back)]
        st = [(-h, prof(inset=0.04, top=0.03)), (-h + 0.05, prof())]
        span = (2 * h - 0.2) / panels
        for i in range(panels):
            x0 = -h + 0.1 + i * span + 0.05; x1 = x0 + span - 0.1
            nt = 1.0 if i != panels // 2 else 0.0
            st += [(x0 - 0.03, prof()), (x0, prof(1, nt)), (x1, prof(1, nt)), (x1 + 0.03, prof())]
        st += [(h - 0.05, prof()), (h, prof(inset=0.04, top=0.03))]
        loft(m, st, kind=PLASTIC, slot=A, sharp=35)
        m.lathe([(0.09, 0), (0.09, 0.03), (0, 0.04)], x=L * 0.2, y=H - 0.005, seg=8, kind=PLASTIC, col=0x2a2a2c)
        for y in (0.15, 0.6):
            m.lathe([(0.08, 0), (0.08, 0.2 * k), (0, 0.2 * k)], x=L / 2, y=y * k, seg=6, kind=PLASTIC, slot=A, ao=0.85)
        # Reflective strip in the middle recess.
        yc = (ya + yb) / 2
        y0, y1 = yc - 0.04, yc + 0.04
        m.quad([(-0.16, y0, face(y0) - 0.025), (0.16, y0, face(y0) - 0.025), (0.16, y1, face(y1) - 0.025), (-0.16, y1, face(y1) - 0.025)], kind=PAINT, col=0xc8c6bc, rough=0.35)
    else:
        m.extrude(mirror([(z0, 0.0), (z0, 0.22 * k), (z1, 0.44 * k), (z2 - 0.02, H)]), -h, h, kind=PLASTIC, slot=A)


@module(2.0, 0.56)
def water(m): water_body(m, 2.0, 1.0, 0.56)


@module(2.0, 0.5)
def waterlow(m): water_body(m, 2.0, 0.8, 0.5)


def block_body(m, x0, x1, H=1.2, D=0.6, slot=A, grooves=True):
    z = D / 2
    if m.hi:
        prof = [(z - 0.04, 0), (z, 0.05)]
        if grooves:
            for g in (0.36, 0.62, 0.88):
                g *= H / 1.2
                prof += [(z, g - 0.05), (z - 0.04, g), (z, g + 0.05)]
        prof += [(z, H - 0.1), (z - 0.03, H - 0.03), (z - 0.1, H)]
        m.extrude(mirror(prof), x0, x1, bev=0.05, seg=1, kind=PLASTIC, slot=slot, sharp=50)
    else:
        m.extrude(mirror([(z, 0), (z, H - 0.08), (z - 0.08, H)]), x0, x1, kind=PLASTIC, slot=slot)


@module(1.5, 0.6)
def block(m):
    block_body(m, -0.74, 0.74)
    if m.hi:
        for x in (-0.4, 0.4):
            m.cbox(x, 1.19, 0, 0.22, 0.025, 0.08, bev=0.01, kind=RUBBER, col=BLACK)
        # Ratchet strap over the joint.
        m.box(0.70, 0.0, 0.27, 0.78, 1.12, 0.315, kind=CLOTH, col=0x2c2c2e)
        m.box(0.70, 1.17, -0.3, 0.78, 1.215, 0.3, kind=CLOTH, col=0x2c2c2e)


@module(3.0, 0.6)
def blockad(m):
    """Pair of energy blocks carrying one printed wrap."""
    for x in (-1.5, 0.0):
        block_body(m, x + 0.01, x + 1.49, grooves=False)
    m.box(-1.44, 0.16, 0.29, 1.44, 1.08, 0.312, kind=PAINT, col=DARK)
    m.panel(-1.42, 0.17, 1.42, 1.07, 0.316)
    if m.hi:
        for x in (-1.2, -0.4, 0.4, 1.2):
            m.cbox(x, 1.19, 0, 0.22, 0.025, 0.08, kind=RUBBER, col=BLACK)


@module(0, 0.6, False)
def blockend(m):
    """Rounded nose closing a run of blocks; extends toward +x."""
    m.lathe([(0.27, 0), (0.3, 0.05), (0.3, 1.1), (0.27, 1.17), (0.2, 1.2), (0, 1.2)] if m.hi else [(0.3, 0), (0.3, 1.15), (0, 1.2)],
            seg=m.n(8, 4), a0=0, a1=math.pi, kind=PLASTIC, slot=B)


# ------------------------------------------------------------------ tyres
def tyre(m, x, y, z, top=False, slot=A, col=0xffffff, kind=PAINT, arc=math.pi * 0.62, seg=None):
    R, H = 0.325, 0.205
    seg = seg or 5
    if m.hi:
        prof = [(R - 0.06, 0.0), (R - 0.005, 0.045), (R - 0.005, H - 0.045), (R - 0.06, H)]
        if top: prof += [(0.2, H - 0.01), (0.185, H - 0.05)]
    else:
        prof = [(R - 0.05, 0.0), (R, H * 0.5), (R - 0.05, H)]
        if top: prof += [(0.19, H)]
    full = top
    m.lathe(prof, x, y, z, seg=8 if full else seg, a0=0 if full else -arc, a1=math.tau if full else arc, kind=kind, slot=slot, col=col, rough=0.78, sharp=75)
    if top:
        m.lathe([(0.19, H - 0.04), (0.2, -0.25)], x, y, z, seg=8, kind=RUBBER, col=0x1a1a1a, ao=0.5)
        m.lathe([(0.21, -0.2), (0, -0.2)], x, y, z, seg=m.n(8, 5), kind=RUBBER, col=0x151515, ao=0.4)


def stack(m, x, z, n=5, **k):
    if not m.hi:
        arc = k.get('arc', math.pi * 0.62)
        prof = []
        for i in range(n): prof += [(0.28, i * 0.2), (0.325, i * 0.2 + 0.12)]
        prof += [(0.28, n * 0.2), (0, n * 0.2 - 0.05)]
        m.lathe(prof, x, 0, z, seg=3, a0=-arc, a1=arc, kind=k.get('kind', PAINT), slot=k.get('slot', A), col=k.get('col', 0xffffff), rough=0.78, sharp=75)
        return
    for i in range(n):
        jx, jz = m.rng.uniform(-0.012, 0.012), m.rng.uniform(-0.012, 0.012)
        tyre(m, x + jx, i * 0.2, z + jz, top=i == n - 1, **k)


@module(2.6, 0.65)
def tyres(m):
    for i in range(4):
        stack(m, -0.975 + i * 0.65, 0, 5, arc=math.pi * 0.7)
    # Dark core so gaps between stacks don't show daylight.
    m.box(-1.3, 0, -0.2, 1.3, 0.9, -0.1, kind=RUBBER, col=0x181818, ao=0.5)


@module(2.6, 0.7)
def belt(m):
    """Tyre stacks faced with bolted conveyor belting."""
    for i in range(4):
        x = -0.975 + i * 0.65
        tyre(m, x, 0.8, -0.02, top=True, slot=0, col=0x303032, kind=RUBBER)
    m.box(-1.3, 0, -0.3, 1.3, 0.85, 0.2, kind=RUBBER, col=0x1a1a1a, ao=0.6)
    f = lambda u, v: (-1.3 + 2.6 * u, 0.08 + 0.84 * v, 0.33 + 0.012 * math.cos(u * math.tau * 4 + math.pi))
    m.grid(m.n(16, 1), m.n(2, 1), f, kind=PRINT, slot=S0, rough=0.7)
    m.box(-1.3, 0.08, 0.3, 1.3, 0.92, 0.315, kind=RUBBER, col=0x222222)
    if m.hi:
        for i in range(4):
            for y in (0.2, 0.8):
                m.cbox(-0.975 + i * 0.65, y, 0.345, 0.07, 0.07, 0.02, kind=METAL, col=0x77797b)


@module(0, 0.65, False)
def stack1(m):
    stack(m, 0, 0, 4, arc=math.pi)


# ------------------------------------------------------------------ crowd barriers
def rrect(x0, y0, x1, y1, r, n=3):
    pts = []
    for cx, cy, a in ((x1 - r, y0 + r, -90), (x1 - r, y1 - r, 0), (x0 + r, y1 - r, 90), (x0 + r, y0 + r, 180)):
        for i in range(n + 1):
            t = math.radians(a + 90 * i / n)
            pts.append((cx + r * math.cos(t), cy + r * math.sin(t), 0))
    return pts


def crowd_frame(m, L=2.4, H=1.1, bars=True):
    h = L / 2 - 0.04
    g = dict(kind=METAL, col=GALV)
    if m.hi:
        m.tube(rrect(-h, 0.2, h, H, 0.1, 2), 0.022, 5, closed=True, **g)
        for x in (-h + 0.3, h - 0.3):
            m.rod((x, 0.2, 0), (x, 0.1, 0), 0.02, 6, **g)
            m.tube([(x, 0.0, -0.3), (x, 0.1, -0.22), (x, 0.1, 0.22), (x, 0.0, 0.3)], 0.02, 4, **g)
        for y in (0.4, 0.9):
            m.tube([(h, y, 0), (h + 0.07, y, 0), (h + 0.07, y - 0.05, 0)], 0.01, 4, **g)
        if bars:
            n = 13
            for i in range(1, n):
                x = -h + 2 * h * i / n
                m.rod((x, 0.2, 0), (x, H, 0), 0.014, 3, kind=METAL, col=GALV, sharp=130)
    else:
        for a, b in (((-h, H, 0), (h, H, 0)), ((-h, 0.2, 0), (h, 0.2, 0)), ((-h, 0.0, 0), (-h, H, 0)), ((h, 0.0, 0), (h, H, 0))):
            m.bar(a, b, 0.045, col=GALV)
        if bars:
            for i in range(1, 8):
                x = -h + 2 * h * i / 8
                m.bar((x, 0.2, 0), (x, H, 0), 0.03, col=GALV)


@module(2.4, 0.7)
def crowd(m): crowd_frame(m)


def cloth(m, x0, y0, x1, y1, z, amp=0.015, slot=S0, nu=8, nv=3, ties=5, back=0x8c8c88):
    ph = m.rng.uniform(0, 6)
    def f(u, v, o=0.0):
        e = math.sin(u * math.pi) * math.sin(v * math.pi)
        w = amp * (0.6 * e + 0.5 * math.sin(u * ties * math.tau + ph) * (1 - abs(2 * v - 1) * 0.3) * math.sin(u * math.pi))
        sag = amp * 0.8 * math.sin(u * math.pi * ties) ** 2 * v
        return (x0 + (x1 - x0) * u, y0 + (y1 - y0) * v - sag, z + w + o)
    a, b = m.n(nu, 1), m.n(nv, 1)
    if not m.hi: f = lambda u, v, o=0.0: (x0 + (x1 - x0) * u, y0 + (y1 - y0) * v, z + o)
    m.grid(a, b, f, kind=CLOTH, slot=slot)
    m.grid(a, b, lambda u, v: f(u, v, -0.006), back=True, kind=CLOTH, col=back)


@module(2.4, 0.7)
def crowdban(m):
    crowd_frame(m, bars=False)
    cloth(m, -1.08, 0.25, 1.08, 1.05, 0.035, 0.014)
    if m.hi:
        for i in range(6):
            x = -1.05 + i * 0.42
            for y in (0.26, 1.05):
                m.cbox(x, y - 0.03, 0.02, 0.015, 0.08, 0.05, kind=RUBBER, col=0x151515)


# ------------------------------------------------------------------ framed boards
def framed(m, w, h, y0, slot=S0, frame=0x8e9296, t=0.05, back=0x6e7174):
    x0, x1, y1 = -w / 2, w / 2, y0 + h
    k = dict(kind=METAL, col=frame, metal=0.6)
    m.box(x0 - t, y0 - t, -0.04, x1 + t, y0, 0.035, bev=0.008, bottom=True, **k)
    m.box(x0 - t, y1, -0.04, x1 + t, y1 + t, 0.035, bev=0.008, bottom=True, **k)
    m.box(x0 - t, y0, -0.04, x0, y1, 0.035, bev=0.008, **k)
    m.box(x1, y0, -0.04, x1 + t, y1, 0.035, bev=0.008, **k)
    m.panel(x0, y0, x1, y1, 0.0, slot=slot)
    m.grid(1, 1, lambda u, v: (x0 + w * u, y0 + h * v, -0.02), back=True, kind=PAINT, col=back)
    if m.hi:
        for i in range(1, 3):
            x = x0 + w * i / 3
            m.box(x - 0.02, y0, -0.05, x + 0.02, y1, -0.02, **k)


def ballast(m, x, z, w=0.5, d=0.6, h=0.22):
    m.cbox(x, 0, z, w, h, d, bev=0.03, kind=CONCRETE, col=CONC)


@module(3.2, 0.6)
def board(m):
    """Free-standing hoarding on ballasted feet."""
    framed(m, 3.0, 0.96, 0.2)
    for x in (-1.1, 1.1):
        m.cbox(x, 0.1, -0.09, 0.06, 1.1, 0.06, kind=METAL, col=GALV)
        ballast(m, x, -0.15, 0.4, 0.6, 0.16)
        if m.hi: m.rod((x, 0.8, -0.1), (x, 0.15, -0.42), 0.02, 4, kind=METAL, col=GALV)


@module(4.0, 1.0)
def boardhi(m):
    """Raised hoarding on a braced steel frame."""
    framed(m, 3.75, 1.2, 1.35, t=0.06)
    for x in (-1.4, 1.4):
        m.cbox(x, 0.2, -0.1, 0.08, 2.4, 0.08, kind=METAL, col=GALV)
        ballast(m, x, -0.3, 0.5, 0.9, 0.3)
        m.rod((x, 1.9, -0.12), (x, 0.3, -0.7), 0.025, m.n(5, 3), kind=METAL, col=GALV)
    if m.hi:
        m.rod((-1.4, 0.5, -0.12), (1.4, 1.3, -0.12), 0.018, 4, kind=METAL, col=GALV)
        m.rod((1.4, 0.5, -0.12), (-1.4, 1.3, -0.12), 0.018, 4, kind=METAL, col=GALV)


@module(0, 0.6, False)
def chevron(m):
    framed(m, 3.2, 1.28, 1.35, frame=0x55585c, t=0.05)
    for x in (-1.1, 1.1):
        m.rod((x, 0.1, -0.09), (x, 2.6, -0.09), 0.04, m.n(8, 4), kind=METAL, col=GALV)
        ballast(m, x, -0.09, 0.45, 0.55, 0.25)
        if m.hi:
            for y in (1.5, 2.2): m.cbox(x, y, -0.07, 0.14, 0.06, 0.14, kind=METAL, col=DARK)


@module(0, 0.5, False)
def dist(m):
    framed(m, 0.9, 0.9, 1.25, frame=0x55585c, t=0.035)
    m.rod((0, 0.1, -0.08), (0, 2.15, -0.08), 0.035, m.n(8, 4), kind=METAL, col=GALV)
    ballast(m, 0, -0.08, 0.45, 0.45, 0.22)


# ------------------------------------------------------------------ flags and masts
@module(0, 0.6, False)
def flag(m):
    """Feather flag on a water-filled base."""
    H, W, y0 = 4.3, 0.95, 1.6
    def f(u, v, o=0.0):
        # Rectangular blade with a rounded top corner on the pole side.
        t = max(0.0, (v - 0.86) / 0.14)
        left = (1 - math.sqrt(max(0, 1 - t * t))) * W * 0.55
        x = left + (W - left) * u
        return (x, y0 + (H - y0) * v, o + 0.05 * math.sin(v * 8 + u * 2) * u)
    nu, nv = m.n(3, 1), m.n(12, 4)
    m.grid(nu, nv, f, kind=CLOTH, slot=S0)
    m.grid(nu, nv, lambda u, v: f(u, v, -0.005), back=True, kind=CLOTH, slot=S0)
    m.tube([(0, 0.1, 0)] + [f(0, v / 10) for v in range(0, 11, m.n(1, 3))], 0.016, m.n(5, 3), kind=PAINT, col=0x222222)
    m.lathe([(0.3, 0), (0.3, 0.08), (0.22, 0.14), (0.05, 0.16), (0.03, 0.3), (0, 0.3)], seg=m.n(10, 6), kind=PLASTIC, col=0x2c2d30)


@module(0, 0.7, False)
def mast(m):
    """Banner mast on a precast foot, with the banner hung between two arms."""
    m.lathe([(0.07, 0.3), (0.045, 6.2), (0, 6.25)], seg=m.n(8, 4), kind=METAL, col=GALV)
    m.cbox(0, 0, 0, 0.7, 0.4, 0.7, bev=0.05, kind=CONCRETE, col=CONC)
    for y in (3.1, 5.95): m.rod((0, y, 0), (1.15, y, 0), 0.02, m.n(5, 3), kind=METAL, col=GALV)
    f = lambda u, v, o=0.0: (0.12 + u, 3.13 + v * 2.79, o + (0.04 * math.sin(v * 9 + u * 2.5) * math.sin(v * math.pi) if m.hi else 0))
    m.grid(m.n(3, 1), m.n(10, 1), f, kind=CLOTH, slot=S0)
    m.grid(m.n(3, 1), m.n(10, 1), lambda u, v: f(u, v, -0.005), back=True, kind=CLOTH, slot=S0)


# ------------------------------------------------------------------ debris fence
@module(4.0, 0.3)
def fence(m):
    h, top, y0 = 2.0, 3.3, 1.0
    g = dict(kind=METAL, col=0x9a9ea2)
    m.tube([(-h, -0.1, -0.06), (-h, top, -0.06), (-h, top + 0.45, 0.4)], 0.05, m.n(6, 4), **g)
    for y, z in ((y0 + 0.1, 0), (top, 0), (top + 0.45, 0.46)):
        m.rod((-h, y, z), (h, y, z), 0.022, m.n(4, 3), **g)
    step = m.n(0.3, 0.55)
    y = y0 + 0.1 + step
    while y < top - 0.05:
        m.bar((-h, y, 0), (h, y, 0), m.n(0.018, 0.024), col=0x8a8e92); y += step
    x = -h + 0.5
    while x < h - 0.05:
        m.bar((x, y0 + 0.1, 0), (x, top, 0), m.n(0.016, 0.022), col=0x8a8e92); x += m.n(0.5, 1.0)


# ------------------------------------------------------------------ small clutter
@module(0, 0.4, False)
def cone(m):
    m.cbox(0, 0, 0, 0.38, 0.04, 0.38, bev=0.015, kind=RUBBER, col=0x222222)
    r = lambda y: 0.14 - 0.11 * (y / 0.7)
    for a, b, c in ((0.04, 0.36, 0xc8501e), (0.36, 0.5, 0xd8d8d4), (0.5, 0.7, 0xc8501e)):
        m.lathe([(r(a), a), (r(b), b)] + ([(0, b)] if b == 0.7 else []), seg=m.n(10, 6), kind=PLASTIC, col=c)


@module(0, 0.4, False)
def sandbag(m):
    m.lathe([(0.12, 0), (0.2, 0.04), (0.2, 0.09), (0.12, 0.14), (0, 0.15)], seg=m.n(8, 5), sx=1.6, sz=0.9, kind=CLOTH, col=0xa89c80)


@module(0, 0.8, False)
def cabinet(m):
    """Event power distribution box on a stand."""
    m.cbox(0, 0.5, 0, 0.6, 0.8, 0.35, bev=0.02, bottom=True, kind=PLASTIC, col=0xc9c9c4)
    for x in (-0.25, 0.25): m.cbox(x, 0, 0, 0.04, 0.5, 0.3, kind=METAL, col=GALV)
    if m.hi:
        for i in range(4):
            m.cbox(-0.2 + i * 0.13, 0.62, 0.18, 0.08, 0.1, 0.04, kind=PLASTIC, col=0xa82a24 if i % 2 else 0x2a4c9a)
        m.tube([(0, 0.5, 0), (0.1, 0.1, 0.1), (0.5, 0.02, 0.2), (1.5, 0.02, 0.1)], 0.02, 4, kind=RUBBER, col=0x1a1a1a)


# ------------------------------------------------------------------ structures
@module(4.0, 2.6)
def bleacher(m):
    """Three-row scaffold bleacher. Front edge at z=0, rows run back toward -z."""
    g = dict(kind=METAL, col=GALV)
    h = 2.0
    for r in range(3):
        y, z = 0.9 + r * 0.45, -r * 0.8
        m.box(-h, y - 0.05, z - 0.8, h, y, z, bottom=True, kind=METAL, col=0x8d9094, metal=0.4, rough=0.6)
        if r < 2: m.box(-h, y, z - 0.82, h, y + 0.45, z - 0.8, kind=PAINT, col=0x55585c)
        for i in range(m.n(8, 1)):
            w = 4.0 / m.n(8, 1); x = -h + w * (i + 0.5)
            m.cbox(x, y + 0.38, z - 0.6, w - (0.06 if m.hi else 0), 0.06, 0.32, bev=0.015, kind=PLASTIC, slot=A)
            if m.hi: m.cbox(x, y + 0.42, z - 0.76, w - 0.08, 0.22, 0.04, kind=PLASTIC, slot=A)
        m.box(-h, y + 0.3, z - 0.65, h, y + 0.38, z - 0.55, **g)
    # Skirt carrying a board, front rail and back rail.
    m.box(-h, 0.0, -0.03, h, 0.9, 0.0, kind=CLOTH, col=0x2c3036)
    m.panel(-1.34, 0.02, 1.34, 0.88, 0.006, slot=S0)
    m.rod((-h, 1.9, 0), (h, 1.9, 0), 0.025, m.n(5, 3), **g)
    m.rod((-h, 1.45, 0), (h, 1.45, 0), 0.02, m.n(4, 3), **g)
    m.rod((-h, 2.9, -2.4), (h, 2.9, -2.4), 0.025, m.n(5, 3), **g)
    m.box(-h, 1.8, -2.43, h, 2.85, -2.41, kind=CLOTH, col=0x2c3036)
    for x in (-h, 0.0):
        m.rod((x, 0, 0), (x, 1.9, 0), 0.025, m.n(5, 3), **g)
        m.rod((x, 0, -2.4), (x, 2.9, -2.4), 0.025, m.n(5, 3), **g)
        if m.hi: m.rod((x, 0.1, -2.4), (x, 0.85, 0), 0.02, 4, **g)


def truss(m, a, b, w=0.4):
    """Square box truss from a to b."""
    a, b = Vector(a), Vector(b); t = (b - a); L = t.length; t.normalize()
    u = t.cross(Vector((0, 0, 1))).normalized() * w / 2; v = t.cross(u).normalized() * w / 2
    g = dict(kind=METAL, col=ALU, metal=0.7, rough=0.4)
    cs = [u + v, u - v, -u - v, -u + v]
    for c in cs: m.rod(a + c, b + c, 0.028, m.n(5, 3), **g)
    n = max(1, round(L / m.n(0.5, 1.0)))
    for i in range(n):
        p, q = a + t * (L * i / n), a + t * (L * (i + 1) / n)
        for j in range(4 if m.hi else 2):
            c0, c1 = cs[j * (1 if m.hi else 2)], cs[(j * (1 if m.hi else 2) + 1) % 4]
            if i % 2: c0, c1 = c1, c0
            m.rod(p + c0, q + c1, 0.012, 3, sharp=130, **g)


@module(4.0, 0.5)
def trussspan(m):
    truss(m, (-2, 0, 0), (2, 0, 0))


@module(0, 1.4, False)
def trussleg(m):
    truss(m, (0, 0.5, 0), (0, 7.6, 0), 0.45)
    m.cbox(0, 0, 0, 1.3, 0.5, 1.3, bev=0.05, kind=CONCRETE, col=CONC)
    m.cbox(0, 0.5, 0, 0.7, 0.03, 0.7, kind=METAL, col=DARK)
    # Padded sleeve.
    m.cbox(0, 0.53, 0, 0.62, 1.6, 0.62, bev=0.08, seg=2, kind=PLASTIC, slot=A)


@module(0, 0.3, False)
def gantryboard(m):
    """Framed banner for a gantry, 12 x 1.45 m, printed on both faces."""
    framed(m, 12.0, 1.45, 0.0, t=0.07, frame=0x4a4d52)
    m.panel(-6, 0, 6, 1.45, -0.06, slot=S0, back=True)
    for x in (-5, -2.5, 0, 2.5, 5):
        m.cbox(x, 1.5, -0.02, 0.06, 0.3, 0.06, kind=METAL, col=GALV)


# ------------------------------------------------------------------ export
def main():
    os.makedirs(OUT, exist_ok=True)
    head = {'modules': {}, 'rects': json.load(open(os.path.join(OUT, 'atlas.json')))}
    blobs, off = [], 0
    baked = {}

    def push(a):
        nonlocal off
        b = a.tobytes(); b += b'\0' * (-len(b) % 4)
        blobs.append(b); o = off; off += len(b); return o

    only = [a for a in args[1:] if not a.startswith('--')]
    for name, (f, L, D, tile) in KIT.items():
        if only and name not in only: continue
        entry = {'len': L, 'depth': D, 'lods': []}
        for lod in (0, 1):
            m = Model(name, L, lod, D, tile); f(m)
            g = m.bake(rays=32 if lod == 0 else 16, ground=name not in ('trussspan', 'gantryboard', 'wallboard'))
            baked[(name, lod)] = g
            pos = np.array(g['pos'], np.float32); nrm = np.array(g['nrm'], np.float32)
            uv = np.array(g['uv'], np.float32); col = np.array(g['col'], np.float32); mat = np.array(g['mat'], np.float32)
            idx = np.array(g['idx'], np.uint16 if len(pos) < 65536 else np.uint32)
            assert len(pos) < 65536, name
            n8 = np.zeros((len(pos), 4), np.int8); n8[:, :3] = np.round(nrm * 127)
            c8 = np.round(np.clip(col, 0, 1) * 255).astype(np.uint8)
            m8 = np.stack([mat[:, 0], np.round(mat[:, 1] * 255), np.round(mat[:, 2] * 255), mat[:, 3]], 1).astype(np.uint8)
            entry['lods'].append({'v': len(pos), 'i': len(idx), 'pos': push(pos), 'nrm': push(n8), 'uv': push(uv), 'col': push(c8), 'mat': push(m8), 'idx': push(idx)})
            if lod == 0: entry['min'] = pos.min(0).round(3).tolist(); entry['max'] = pos.max(0).round(3).tolist()
        head['modules'][name] = entry
        print(f'{name:12} {entry["lods"][0]["i"] // 3:6} {entry["lods"][1]["i"] // 3:6}')
    js = json.dumps(head).encode(); js += b' ' * (-len(js) % 4)
    data = b'SKIT' + struct.pack('<I', len(js)) + js + gzip.compress(b''.join(blobs), 9)
    open(os.path.join(OUT, 'kit.bin'), 'wb').write(data)
    print('kit.bin', len(data), 'raw', off)
    if '--preview' in args: preview(baked)


def preview(baked):
    """Renders the modules in rows for a look at form and occlusion."""
    for o in list(bpy.data.objects): bpy.data.objects.remove(o)
    rects = json.load(open(os.path.join(OUT, 'atlas.json')))
    pick = {'blockad': 'b0', 'belt': 'belt0', 'crowdban': 'c1', 'board': 'b1', 'wallboard': 'b2', 'boardhi': 'b5', 'chevron': 'chevL', 'dist': 'd50',
            'signal': 'signal', 'flag': 'f0', 'mast': 'f3', 'marshal': 'marshal', 'bleacher': 'b4', 'gantryboard': 'g0', 'tent': 'b7'}
    im = bpy.data.images.load(os.path.join(OUT, 'atlas-preview.png'))
    mats = {}
    for tex in (False, True):
        mt = bpy.data.materials.new('m%d' % tex); mt.use_nodes = True; nt = mt.node_tree
        bs = nt.nodes['Principled BSDF']; bs.inputs['Roughness'].default_value = 0.6
        vc = nt.nodes.new('ShaderNodeVertexColor'); vc.layer_name = 'c'
        if tex:
            ti = nt.nodes.new('ShaderNodeTexImage'); ti.image = im
            mx = nt.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'MULTIPLY'; mx.inputs[0].default_value = 1
            nt.links.new(ti.outputs[0], mx.inputs[6]); nt.links.new(vc.outputs[0], mx.inputs[7]); nt.links.new(mx.outputs[2], bs.inputs['Base Color'])
        else: nt.links.new(vc.outputs[0], bs.inputs['Base Color'])
        mats[tex] = mt
    names = [n for n, l in baked if l == 0]
    x = 0.0; row = 0
    for n in names:
        g = baked[(n, 0)]; pos = np.array(g['pos'])
        w = pos[:, 0].max() - pos[:, 0].min()
        if x + w > 34: x = 0; row += 1
        cx = x - pos[:, 0].min(); x += w + 0.8
        me = bpy.data.meshes.new(n)
        me.from_pydata([(p[0] + cx, -p[2] + row * 9, p[1] + row * 0) for p in g['pos']], [], np.array(g['idx']).reshape(-1, 3).tolist())
        me.materials.append(mats[False]); me.materials.append(mats[True])
        ca = me.color_attributes.new('c', 'FLOAT_COLOR', 'POINT'); uvl = me.uv_layers.new()
        r = rects[pick.get(n, 'b3')]
        for i, (c, mt) in enumerate(zip(g['col'], g['mat'])):
            col = np.array(c[:3])
            if mt[3] == 1: col = col * np.array((0.7, 0.16, 0.14))
            if mt[3] == 2: col = col * np.array((0.85, 0.5, 0.1))
            ca.data[i].color = (*(col ** 2.2 * (0.25 + 0.75 * c[3])), 1)
        for p in me.polygons:
            p.use_smooth = True
            if g['mat'][p.vertices[0]][3] >= 4:
                p.material_index = 1
                for li in p.loop_indices:
                    u, v = g['uv'][me.loops[li].vertex_index]; uvl.data[li].uv = (r[0] + (r[2] - r[0]) * u, r[1] + (r[3] - r[1]) * v)
        me.normals_split_custom_set_from_vertices([(a, -c, b) for a, b, c in g['nrm']])
        ob = bpy.data.objects.new(n, me); bpy.context.scene.collection.objects.link(ob)
    sc = bpy.context.scene
    bpy.ops.mesh.primitive_plane_add(size=200)
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); sun.data.energy = 3.5; sun.rotation_euler = (0.9, 0.2, 0.6); sc.collection.objects.link(sun)
    sc.world = bpy.data.worlds.new('w'); sc.world.use_nodes = True; sc.world.node_tree.nodes['Background'].inputs[0].default_value = (0.6, 0.7, 0.9, 1); sc.world.node_tree.nodes['Background'].inputs[1].default_value = 0.8
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam; cam.data.lens = 40
    sc.render.engine = 'CYCLES'; sc.cycles.samples = 16; sc.cycles.device = 'CPU'
    sc.render.resolution_x, sc.render.resolution_y = 1400, 600
    for rr in range(row + 1):
        for half in (0, 1):
            tx = 8.5 + half * 17
            cam.location = (tx + 5, rr * 9 - 8.0 if rr else -13, 2.6 if rr == 0 else 4)
            if rr: cam.location = (tx + 3, rr * 9 - 8.5, 4.5)
            d = Vector((tx, rr * 9, 1.0 if rr == 0 else 2.2)) - cam.location
            cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
            cam.data.lens = 26 if rr == 0 else 18
            sc.render.filepath = os.path.join(OUT, f'prev{rr}{half}.png'); bpy.ops.render.render(write_still=True)


main()
