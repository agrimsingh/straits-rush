"""Moored bumboats and floating jetties of the Singapore River.
blender -b --factory-startup -P fleet.py -- OUTDIR [--preview] [name ...]
"""
import sys, os, math, json, gzip, struct, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import numpy as np
from mathutils import Vector
from hullkit import *

args = sys.argv[sys.argv.index('--') + 1:]
OUT = args[0]; os.makedirs(OUT, exist_ok=True)

STRAKE = S(RUBBER, 0x404042, rough=0.7)
TYRE = S(RUBBER, 0x343436)
TEAK = S(WOOD, 0x6a3222, rough=0.4)
TEAK2 = S(WOOD, 0x52281e, rough=0.45)
TEAK3 = S(WOOD, 0x7e4430, rough=0.4)
YEL = S(HULL, 0xffffff, TA, rough=0.5)
RED = S(HULL, 0xb8302a, rough=0.5, par=1)
WHT = S(PAINT, 0xd8d4ca)
ROOF = S(PAINT, 0xc4c2bc, rough=0.6, par=1)
FLOOR = S(PAINT, 0x48484a, rough=0.8, par=2)
STEELM = S(STEEL, 0xa8acb0, rough=0.35, metal=0.6)
IRON = S(STEEL, 0x34373a, rough=0.55, metal=0.4)
ROPE = S(CLOTH, 0x9a8c70, thin=True)
ROPEW = S(RAIL, 0xa8a294, thin=True)
ORANGE = S(PAINT, 0xe0602a, rough=0.55)
JACKET = S(CLOTH, 0xd85a1e, par=1)
LANT = S(LAMP, 0xc8201a, par=1)
SEAT = S(WOOD, 0x7a4630, rough=0.5)


def tyre(m, c, axis, R=0.24, r=0.1):
    if m.lo: return
    m.torus(c, axis, R, r, TYRE, 14, 6, flat=1.15)


def lifering(m, c, axis, R=0.24):
    if m.lo: return
    m.torus(c, axis, R, 0.068, ORANGE, 14, 6)


def coil(m, x, y, z, R=0.28):
    if not m.hi: return
    for i in range(3): m.torus((x, y + 0.03 + i * 0.045, z), (0, 1, 0), R - i * 0.04, 0.03, ROPE.w(thin=False), 10, 3)


def cleat(m, x, y, z, along_z=True):
    if not m.hi: return
    w, d = (0.08, 0.3) if along_z else (0.3, 0.08)
    m.cbox(x, y, z, w * 0.6, 0.08, d * 0.6, IRON); m.cbox(x, y + 0.08, z, w, 0.05, d, IRON, skip='')


def bollard(m, x, y, z, s=IRON, k=1.0):
    m.lathe([(0.17 * k, 0), (0.12 * k, 0.06 * k), (0.11 * k, 0.3 * k), (0.17 * k, 0.34 * k), (0.16 * k, 0.4 * k), (0.0, 0.43 * k)] if m.hi else [(0.13 * k, 0), (0.13 * k, 0.4 * k), (0, 0.42 * k)], x, y, z, s, 10)


def steelrail(m, pts, h, s=STEELM, post=1.6, bars=2, r=0.025):
    P = [Vector(p) for p in pts]
    m.tube([p + UP * h for p in P], r * (1.6 if m.lo else 1.1), s.w(thin=True), 5)
    if m.mid:
        for k in range(1, bars + (0 if m.hi else -1) + 1):
            m.tube([p + UP * (h * k / (bars + 1)) for p in P], r * 0.7, s.w(thin=True), 4)
    for a, b in zip(P, P[1:]):
        n = max(1, round((b - a).length / post))
        for i in range(n + (1 if b is P[-1] else 0)):
            q = a.lerp(b, i / n); m.rod(q, q + UP * h, r * 1.2, s.w(thin=True), 5)


# ------------------------------------------------------------------ hulls
class Hull:
    """half(z) half beam at the sheer, top(z) sheer height. Bow at -hl."""
    def __init__(self, hl, half, top, keel=0.35, rake=0.9, tuck=0.3, bilge=0.25, fwd=(-3.0, -7.0), aft=(5.0, 7.0)):
        self.hl, self.half, self.top, self.keel, self.rake, self.tuck, self.bilge, self.fwd, self.aft = hl, half, top, keel, rake, tuck, bilge, fwd, aft

    def p(self, z, t, s, grow=0.0):
        top = self.top(z); y = lerp(-self.keel, top, t); drop = top - y
        f = sm(*self.fwd, z); a = sm(*self.aft, z)
        w = max(0.03, self.half(z) - drop * drop * self.bilge - f * drop * 0.12) + grow
        return Vector((s * w, y, z + f * drop * self.rake - a * drop * self.tuck + (-grow if z <= -self.hl + 1e-3 else grow if z >= self.hl - 1e-3 else 0)))

    def t(self, z, y): return (y + self.keel) / (self.top(z) + self.keel)

    def at_y(self, z, y, s, grow=0.0): return self.p(z, self.t(z, y), s, grow)

    def side(self, z0, z1, sd, y, inset=0.0, n=8):
        return [(sd * (self.half(z) - inset), y(z), z) for z in (lerp(z0, z1, i / n) for i in range(n + 1))]


# ------------------------------------------------------------------ bumboat
def bumboat(m):
    """River cruise bumboat. The shader paints the livery from uv: hull sides (z, height scaled to 0.66 at the sheer), band (z, height above the sheer)."""
    HL = 7.0
    def half(z):
        if z < -2.8: u = min(1, (-2.8 - z) / (HL - 2.8)); return 2.0 - 1.0 * u ** 1.8
        if z > 5.0: u = (z - 5.0) / (HL - 5.0); return 2.0 - 0.25 * u * u
        return 2.0
    top = lambda z: 0.66 + 0.17 * sm(-1, -7, z) + 0.11 * sm(2.5, 7, z)
    H = Hull(HL, half, top, keel=0.3, rake=1.0, bilge=0.22, fwd=(-3.5, -7.0))
    zs = ([-7, -6.6, -6.1, -5.6, -5.1, -4.6, -4.1, -3.5, -2.8, -1.5, 0, 1.5, 2.8, 4, 5, 5.7, 6.4, 7] if m.hi
          else [-7, -6.3, -5.6, -4.9, -4.0, -2.8, 0, 3, 5.2, 6.2, 7] if m.mid else [-7, -5.6, -4.2, -2.8, 3, 7])
    ts = [0, 0.3, 0.5, 0.7, 0.85, 1] if m.hi else [0, 0.4, 0.7, 1] if m.mid else [0, 1]
    Z = lambda u: zs[round(u * (len(zs) - 1))]; T = lambda v: ts[round(v * (len(ts) - 1))]
    hv = lambda z, t: 0.66 * lerp(-0.3, top(z), t) / top(z)
    skin = S(HULL, 0xffffff, TB, rough=0.5, par=6)
    for sd in (-1, 1):
        m.grid(len(zs) - 1, len(ts) - 1, lambda u, v: H.p(Z(u), T(v), sd), skin, out=(sd, 0, 0), uv=lambda u, v: (Z(u), hv(Z(u), T(v))))
    for z, par in ((-HL, 7), (HL, 8)):
        f = lambda u, v, z=z: H.p(z, T(v), -1).lerp(H.p(z, T(v), 1), u)
        m.grid(m.n(4, 2, 1), len(ts) - 1, f, skin.w(par=par), out=(0, 0, 1 if z > 0 else -1), uv=lambda u, v, z=z: (f(u, v).x, hv(z, T(v))))
    # Rubbing strake.
    prof = [(-0.04, -0.09), (0.06, -0.08), (0.11, -0.03), (0.11, 0.03), (0.06, 0.08), (-0.04, 0.09)] if m.hi else [(-0.03, -0.08), (0.1, -0.04), (0.1, 0.04), (-0.03, 0.08)]
    rim = [(half(z) - 0.02, top(z) - 0.03, z) for z in zs] + [(-(half(z) - 0.02), top(z) - 0.03, z) for z in reversed(zs)]
    if m.mid: m.sweep(rim, prof, STRAKE, closed=True, smooth=m.hi)

    # Bulwark.
    B0, B1, B2, INS = -6.05, -5.15, 6.72, 0.24
    rise = lambda z: clamp((z - B0) / (B1 - B0))
    bh = lambda z: (0.39 - 0.1 * sm(3.5, 6.7, z)) * rise(z)
    ch = lambda z: bh(z) + (0.12 - 0.02 * sm(3.5, 6.7, z)) * rise(z)
    cap = lambda z: top(z) + ch(z)
    inner = lambda z: half(z) - INS
    wz = [B0, B1] + [z for z in zs if B1 < z < B2] + [B2]
    WZ = lambda u: wz[round(u * (len(wz) - 1))]
    def strip(sd, y0, y1, s, off=0.0, inward=False, rel=False):
        f = lambda u, v: (sd * (inner(WZ(u)) + off), top(WZ(u)) + lerp(y0(WZ(u)), y1(WZ(u)), v), WZ(u))
        m.grid(len(wz) - 1, 1, f, s, out=(-sd if inward else sd, 0, 0), uv=lambda u, v: (WZ(u), lerp(y0(WZ(u)), y1(WZ(u)), v) + (0 if rel else top(WZ(u)))))
    def ledge(y, w, a, b, s, out=UP):
        L = [a] + [z for z in zs if a < z < b] + [b]
        g = lambda u: L[round(u * (len(L) - 1))]
        m.grid(len(L) - 1, m.n(3, 1, 1), lambda u, v: (lerp(-1, 1, v) * w(g(u)), y(g(u)), g(u)), s, out=out, uv=lambda u, v: (g(u), lerp(-1, 1, v) * 2))
    C0, C1, NB = -5.0, 3.9, 7; bay = (C1 - C0) / NB; W0 = C0 + bay
    CW, FL, AFT, SILL, TR, HEAD, EAVE, DW = 1.74, 0.42, 0.72, 1.22, 1.9, 2.22, 2.3, 0.44
    cw = lambda z: min(CW, inner(z) + 0.02)
    ledge(lambda z: max(0.8, top(z) + 0.01), lambda z: half(z) - 0.06 if z < B0 else inner(z), -HL, C0, FLOOR)
    ledge(lambda z: AFT, inner, C1, B2, FLOOR)
    ledge(lambda z: top(z), lambda z: half(z), B2 - 0.05, HL, FLOOR)
    for sd in (-1, 1):
        m.grid(len(zs) - 1, 1, lambda u, v: (sd * (half(Z(u)) - lerp(0.0, INS + 0.04, v)), top(Z(u)), Z(u)), FLOOR, out=UP)
        strip(sd, lambda z: -0.02, bh, YEL.w(par=4 if sd < 0 else 5), rel=True)
        strip(sd, bh, ch, RED)
        strip(sd, lambda z: -0.3, lambda z: ch(z) + 0.04, TEAK2, -0.06, True)
        if m.mid: m.sweep(H.side(B0 + 0.2, B2, sd, lambda z: cap(z) + 0.02, INS + 0.02, m.n(16, 8)), [(-0.05, -0.03), (0.05, -0.03), (0.05, 0.025), (-0.05, 0.025)], TEAK)
    w = inner(B2)
    m.box(-w, top(B2) - 0.02, B2 - 0.05, w, top(B2) + bh(B2), B2, YEL, skip='bf'); m.box(-w, top(B2) + bh(B2), B2 - 0.05, w, cap(B2), B2, RED, skip='bf')
    m.face(((-w, AFT, B2 - 0.05), (w, AFT, B2 - 0.05), (w, cap(B2), B2 - 0.05), (-w, cap(B2), B2 - 0.05)), TEAK2, out=(0, 0, -1))
    if m.mid: m.box(-w - 0.03, cap(B2) - 0.01, B2 - 0.07, w + 0.03, cap(B2) + 0.045, B2 + 0.03, TEAK)

    # Tyre fenders on V lashings, elbow vents on the ledge and two large tyres on the bow.
    if m.mid:
        for sd in (-1, 1):
            for i in range(6):
                z = -3.9 + i * 1.95 + (0.12 if sd < 0 else 0); x = sd * (half(z) + 0.14); y = top(z) - 0.27
                tyre(m, (x, y, z), (sd, 0, 0), 0.2, 0.085)
                for d in ((-0.28, 0.28) if m.hi else (0.15,)):
                    m.rod((x, y + 0.25, z + d * 0.3), (x - sd * 0.14, top(z) + 0.08, z + d), 0.016 if m.hi else 0.022, ROPEW, 3)
            for z in (-1.0, 2.9):
                x, y = sd * (half(z) - 0.12), top(z)
                m.tube([(x, y, z), (x, y + 0.13, z), (x - sd * 0.04, y + 0.17, z), (x - sd * 0.13, y + 0.17, z)], 0.055, YEL.w(kind=PAINT), 6)
            c = Vector((sd * 0.86, 0.56, H.at_y(-HL, 0.56, 1).z - 0.14))
            tyre(m, c, (sd * 0.2, 0, -1), 0.24, 0.1)
            m.rod(c + UP * 0.3, (c.x, top(-HL) + 0.06, -HL - 0.05), 0.02, ROPEW, 3)
            tyre(m, (sd * (half(6.9) - 0.05), top(6.9) - 0.05, 6.95), (0, 1, 0), 0.21, 0.09)

    # Cabin sides.
    def lantern(x, y, z, hang):
        if m.lo: return
        if m.hi:
            m.blob((x, y, z), 0.085, 0.08, 0.085, LANT, 8, 4)
            m.rod((x, y + 0.07, z), (x, hang, z), 0.008, IRON.w(thin=True), 3)
        else: m.blob((x, y, z), 0.09, 0.085, 0.09, LANT, 6, 3)
    ly = (TR + HEAD) / 2
    posts = [W0 + i * bay for i in range(7)]
    run = [C0, -4.4, W0, -3.0, C1] if m.hi else [C0, W0, -3.0, C1] if m.mid else [C0, -3.0, C1]
    def along(sd, y, t, h, s, z0=W0, off=0.0):
        L = [z0] + [z for z in run if z > z0 + 0.05]
        for a, b in zip(L, L[1:]): m.beam((sd * (cw(a) + off), y, a), (sd * (cw(b) + off), y, b), t, s, h)
    for sd in (-1, 1):
        P = lambda z, y, o=0.0: (sd * (cw(z) + o), y, z)
        along(sd, (1.1 + SILL) / 2, 0.09, SILL - 1.1, TEAK)
        if m.hi: along(sd, SILL - 0.015, 0.14, 0.035, TEAK3)
        along(sd, TR, 0.08, 0.06, TEAK)
        along(sd, (HEAD + EAVE) / 2, 0.1, EAVE - HEAD, TEAK2, C0)
        for i, z in enumerate(posts):
            x, t = sd * cw(z), 0.07 if i in (0, 6) else 0.045
            m.box(x - 0.05, SILL, z - t, x + 0.05, HEAD, z + t, m.jit(TEAK, 0.06), bev=0.012, skip='bt')
        for i in range(6):
            z = posts[i] + bay / 2
            lantern(sd * (cw(z) + 0.03), ly, z, HEAD)
            if m.hi:
                a, b = posts[i] + 0.05, posts[i + 1] - 0.05
                m.beam(P(a, TR - 0.045, -0.03), P(b, TR - 0.045, -0.03), 0.025, TEAK2, 0.03)
                for e in (a, b): m.beam(P(e, SILL, -0.03), P(e, TR, -0.03), 0.025, TEAK2.w(thin=True), 0.025)
        # Helm bay rail sloping down to the foredeck.
        rt = 1.62; za, zb = B0 + 0.25, C0 + 0.05
        m.beam(P(zb, rt), P(W0, rt), 0.07, TEAK, 0.05); m.beam(P(za, cap(za) + 0.02), P(zb, rt), 0.07, TEAK, 0.05)
        if m.mid:
            n = m.n(8, 4)
            for i in range(n):
                z = lerp(zb + 0.06, W0 - 0.1, i / (n - 1)); m.beam(P(z, cap(z)), P(z, rt), 0.032 if m.hi else 0.05, TEAK.w(thin=True))
            for z in (-5.5, -5.25):
                m.beam(P(z, cap(z)), P(z, lerp(cap(za), rt, (z - za) / (zb - za))), 0.032, TEAK.w(thin=True))
        lifering(m, P(-4.45, 1.42, 0.11), (sd, 0, -0.15), 0.26)

    # Bulkheads with a central doorway.
    for z, o in ((C0, -1), (C1, 1)):
        w, fl, sl = cw(z), (0.8 if o < 0 else AFT), 1.36
        m.box(-w, FL, z - 0.03, w, fl, z + 0.03, TEAK2, skip='btlr')
        for sd in (-1, 1):
            x0, x1 = sd * DW, sd * w; xm = (x0 + x1) / 2
            m.box(x0, fl, z - 0.03, x1 - sd * 0.06, sl, z + 0.03, TEAK2, skip='btlr')
            if m.mid:
                m.box(x0 + sd * 0.12, fl + 0.1, z + o * 0.03, x1 - sd * 0.12, sl - 0.1, z + o * 0.05, TEAK, skip='bt' if m.lod else '')
                m.box(x0, sl - 0.02, z - 0.07, x1, sl + 0.03, z + 0.07, TEAK3, skip='')
            m.box(x0, TR - 0.03, z - 0.045, x1, TR + 0.03, z + 0.045, TEAK, skip='lr')
            m.box(x0, HEAD, z - 0.05, x1, EAVE, z + 0.05, TEAK2, skip='tlr')
            m.box(x0 - 0.05, fl, z - 0.06, x0 + 0.05, EAVE, z + 0.06, TEAK, skip='bt')
            if o < 0: m.box(x1 - sd * 0.14, fl, z - 0.06, x1 - sd * 0.03, EAVE, z + 0.06, TEAK, skip='bt')
            a, b = x0 + sd * 0.05, x1 - sd * 0.05
            if m.mid:
                if o > 0:
                    m.box(xm - 0.025, sl, z - 0.025, xm + 0.025, TR, z + 0.025, TEAK3, skip='bt')
                    m.face(((xm - 0.1, TR - 0.32, z + 0.03), (xm + 0.1, TR - 0.32, z + 0.03), (xm + 0.1, TR - 0.12, z + 0.03), (xm - 0.1, TR - 0.12, z + 0.03)), WHT.w(thin=True), out=(0, 0, 1))
                else:
                    # Casement propped open.
                    y0, dz, dy = TR - 0.04, -0.36, -0.3
                    m.beam((a, y0 + dy, z + dz), (b, y0 + dy, z + dz), 0.04, TEAK)
                    for x in (a + sd * 0.02, b - sd * 0.02): m.beam((x, y0, z), (x, y0 + dy, z + dz), 0.04, TEAK)
                # Door leaf swung outward.
                hx = sd * (DW + 0.02); D = lambda u, y: (hx + sd * 0.18 * u, y, z + o * (0.06 + 0.98 * u))
                m.beam(D(0.46, fl + 0.03), D(0.46, EAVE - 0.04), 0.04, TEAK, 0.06, up=(0, 0, 1))
                m.beam(D(0, EAVE - 0.07), D(0.46, EAVE - 0.07), 0.04, TEAK, 0.07)
                m.beam(D(0, 1.36), D(0.46, 1.36), 0.04, TEAK, 0.08)
                m.beam(D(0.03, (fl + 1.36) / 2), D(0.46, (fl + 1.36) / 2), 0.025, TEAK2, 1.36 - fl - 0.08)
                if m.hi: lantern(xm + sd * 0.15, ly, z + o * 0.14, HEAD)

    # Floor, ceiling and benches.
    ledge(lambda z: FL, lambda z: cw(z) - 0.05, C0, C1, S(DECK, 0x6e5240))
    if m.mid:
        for i in range(1, 7):
            z = C0 + (i + 0.55) * bay
            for sd in (-1, 1):
                a, b = sorted((sd * 0.42, sd * 1.6))
                if m.hi:
                    m.box(a, FL + 0.41, z - 0.2, b, FL + 0.45, z + 0.2, SEAT)
                    for y in (0.6, 0.72, 0.84): m.box(a, FL + y, z + 0.22, b, FL + y + 0.09, z + 0.25, m.jit(SEAT), skip='bt')
                    for x in (a + 0.1, b - 0.1): m.box(x - 0.025, FL, z - 0.15, x + 0.025, FL + 0.41, z + 0.18, TEAK2, skip='bt')
                else: m.box(a, FL + 0.6, z + 0.22, b, FL + 0.93, z + 0.25, SEAT, skip='btlr')
        for i in range(1, 7, 1 if m.hi else 2):
            z = C0 + i * bay; m.box(-cw(z), EAVE - 0.07, z - 0.03, cw(z), EAVE, z + 0.03, TEAK2, skip='tlr')
        m.box(0.55, FL, C0 + 0.05, 1.3, 1.3, C0 + 0.4, TEAK); m.box(-1.3, FL, C0 + 0.05, -0.6, 1.15, C0 + 0.4, TEAK)
        m.box(0.72, FL, C0 + 0.65, 1.14, FL + 0.5, C0 + 1.05, TEAK2); m.box(0.72, FL + 0.6, C0 + 1.05, 1.14, FL + 0.9, C0 + 1.09, TEAK2)
        if m.hi: m.torus((0.93, 1.25, C0 + 0.5), (0, 0, 1), 0.17, 0.02, TEAK3, 12, 4)
        # Life jackets stowed overhead.
        for i in (3,):
            z = C0 + (i + 0.5) * bay
            for sd in (-1, 1):
                for k in ((-0.3, 0, 0.3) if m.hi else (0,)):
                    m.cbox(sd * 1.15, EAVE - 0.2, z + k, 0.5, 0.12, 0.26 if m.hi else 0.85, m.jit(JACKET, 0.1), bev=0.03, skip='t')

    # Roof with raised hoods over both doorways.
    R0, R1, NW, ROOFY, HOOD = C0 - 0.18, C1 + 0.52, 0.56, 2.46, 2.57
    rw = lambda z: cw(z) + 0.12
    ry = lambda x: ROOFY - 0.018 * x * x
    rz = [R0, -4.5, -3.8, -3.0, 0, R1] if m.hi else [R0, -4.2, -3.0, R1] if m.mid else [R0, -3.2, R1]
    RZ = lambda u: rz[round(u * (len(rz) - 1))]
    ceil = S(WOOD, 0x9a7054, rough=0.6)
    m.grid(len(rz) - 1, m.n(6, 4, 2), lambda u, v: (lerp(-1, 1, v) * rw(RZ(u)), ry(lerp(-1, 1, v) * rw(RZ(u))), RZ(u)), ROOF, out=UP, uv=lambda u, v: (RZ(u), lerp(-1.8, 1.8, v)))
    m.grid(len(rz) - 1, m.n(3, 1, 1), lambda u, v: (lerp(-1, 1, v) * rw(RZ(u)), EAVE, RZ(u)), ceil, out=(0, -1, 0), uv=lambda u, v: (RZ(u), lerp(-1.8, 1.8, v)))
    for sd in (-1, 1):
        e = lambda u, y: (sd * rw(RZ(u)), y(sd * rw(RZ(u))), RZ(u))
        m.grid(len(rz) - 1, 1, lambda u, v: e(u, lambda x: lerp(EAVE, ry(x) - 0.045, v)), TEAK2, out=(sd, 0, 0))
        m.grid(len(rz) - 1, 1, lambda u, v: e(u, lambda x: lerp(ry(x) - 0.045, ry(x), v)), ROOF.w(par=0), out=(sd, 0, 0))
    for z, o in ((R0, -1), (R1, 1)):
        m.grid(4, 1, lambda u, v: (lerp(-1, 1, u) * rw(z), lerp(EAVE, ry(lerp(-1, 1, u) * rw(z)), v), z), TEAK2, out=(0, 0, o))
    for z0, z1 in ((C0 - 0.5, C0 + 1.4), (C1 - 1.3, C1 + 0.04)):
        m.box(-NW, ROOFY - 0.03, z0, NW, HOOD - 0.045, z1, TEAK2, skip='bt')
        m.box(-NW - 0.03, HOOD - 0.045, z0 - 0.03, NW + 0.03, HOOD, z1 + 0.03, ROOF.w(par=0), skip='b')
        if z0 < C0: m.face(((-NW, EAVE, z0), (NW, EAVE, z0), (NW, ROOFY, z0), (-NW, ROOFY, z0)), TEAK2, out=(0, 0, -1)); m.face(((-NW, EAVE, z0), (NW, EAVE, z0), (NW, EAVE, R0), (-NW, EAVE, R0)), TEAK2, out=(0, -1, 0))
        if z0 < C0:
            for sd in (-1, 1): m.face(((sd * NW, EAVE, z0), (sd * NW, EAVE, R0), (sd * NW, ROOFY, R0), (sd * NW, ROOFY, z0)), TEAK2, out=(sd, 0, 0))
    mz, mt = -2.3, 2.92
    m.rod((0, ROOFY, mz), (0, mt - 0.06, mz), 0.07, TEAK2, 8, r1=0.05)
    m.cbox(0, mt - 0.2, mz, 0.56, 0.05, 0.05, TEAK2, skip='')
    if m.mid:
        m.cbox(0, mt - 0.06, mz, 0.07, 0.07, 0.07, S(LAMP, 0xe8e0d0, par=0.8), skip='')
        for sd in (-1, 1):
            L = [R0 + 0.5, -3.6, -2.8, R1 - 0.4]
            pts = [(sd * (rw(z) - 0.1), ry(rw(z)) + 0.09, z) for z in L]
            m.tube(pts, 0.02, STEELM.w(thin=True), 4)
            if m.hi:
                for k in range(7):
                    z = lerp(L[0] + 0.05, L[-1] - 0.05, k / 6); x = sd * (rw(z) - 0.1); m.rod((x, ry(x) - 0.01, z), (x, ry(rw(z)) + 0.09, z), 0.015, STEELM.w(thin=True), 3)

    # Aft deck.
    rail, low, zb = 1.72, 1.34, 6.6
    X = lambda z: inner(z) - 0.03
    def fence(a, b):
        A = lambda y: (a[0], y, a[1]); B = lambda y: (b[0], y, b[1])
        m.beam(A(rail), B(rail), 0.08, TEAK, 0.05)
        if m.lo: m.beam(A(1.4), B(1.4), 0.04, TEAK, 0.12); return
        m.beam(A(low), B(low), 0.05, TEAK, 0.04)
        L = math.hypot(b[0] - a[0], b[1] - a[1]); n = max(1, round(L / (0.17 if m.hi else 0.34)))
        for i in range(n):
            u = (i + 0.5) / n; x, z = lerp(a[0], b[0], u), lerp(a[1], b[1], u); t = 0.016 if m.hi else 0.025
            m.box(x - t, 1.08, z - t, x + t, rail, z + t, TEAK.w(thin=True), skip='bt')
    def post(x, z):
        m.box(x - 0.045, 1.05, z - 0.045, x + 0.045, rail + 0.1, z + 0.045, TEAK, skip='bt')
        if m.mid: m.box(x - 0.06, rail + 0.1, z - 0.06, x + 0.06, rail + 0.17, z + 0.06, TEAK2, skip='')
    for sd in (-1, 1):
        z0 = 4.75 if sd < 0 else C1 + 0.1
        fence((sd * X(z0), z0), (sd * X(zb), zb))
        for z in (z0, 5.65, zb): post(sd * X(z), z)
        if m.mid:
            b0 = z0 - 0.02
            if m.hi:
                for i in range(5): x = 1.14 + i * 0.095; m.box(sd * x, AFT + 0.385, b0, sd * (x + 0.075), AFT + 0.42, zb - 0.12, SEAT)
            else: m.box(sd * 1.14, AFT + 0.38, b0, sd * 1.6, AFT + 0.42, zb - 0.12, SEAT)
            for z in (b0 + 0.1, zb - 0.22): m.box(sd * 1.18, AFT, z - 0.025, sd * 1.58, AFT + 0.385, z + 0.025, TEAK2, skip='bt')
            # Bow rail.
            p0, p1 = (sd * 0.72, 1.7, -6.6), (sd * 1.02, 1.7, -6.05)
            m.rod(p0, p1, 0.024, STEELM.w(thin=True), 5)
            for p in (p0, p1): m.rod((p[0], 0.8, p[2]), p, 0.024, STEELM.w(thin=True), 5)
    fence((-X(zb), zb), (X(zb), zb))
    post(-X(C1 + 0.1), C1 + 0.1)
    for sd in (-1, 1): lifering(m, (sd * 1.05, 1.45, zb + 0.11), (0, 0, 1), 0.26)
    if m.mid:
        m.box(-0.62, 0.8, -6.3, -0.12, 0.85, -5.75, S(PAINT, 0x55565a))
        coil(m, 0.4, 0.8, -6.35, 0.2); cleat(m, 0.95, 0.8, -5.8)


# ------------------------------------------------------------------ jetties
JD, JW, JL = 0.6, 1.6, 4.0   # deck height, half width, half length


def pontoon(m, L=JL, W=JW):
    """Floating concrete pontoon with a timber deck. Runs along z."""
    conc = S(CONC, 0x8e8a82)
    m.box(-W + 0.1, -0.3, -L + 0.05, W - 0.1, JD - 0.12, L - 0.05, conc, div=1.3)
    m.box(-W, JD - 0.14, -L, W, JD, L, S(DECK, 0x7a6654, par=1), div=1.0, along=0)
    for sd in (-1, 1):
        m.box(sd * W, JD - 0.3, -L + 0.05, sd * (W + 0.12), JD - 0.04, L - 0.05, S(WOOD, 0x4a3c32, rough=0.8), skip='', bev=0.02)
        m.box(sd * (W - 0.18), JD, -L + 0.1, sd * (W - 0.04), JD + 0.1, L - 0.1, S(PAINT, 0xb8962e, rough=0.7), bev=0.015)
        if m.mid:
            for z in (-L * 0.6, 0, L * 0.6): tyre(m, (sd * (W + 0.24), JD - 0.3, z), (sd, 0, 0), 0.24, 0.1)
            bollard(m, sd * (W - 0.4), JD, -L + 0.6, k=0.8); bollard(m, sd * (W - 0.4), JD, L - 0.6, k=0.8)
    for o in (-1, 1): m.box(-W, JD - 0.3, o * L, W, JD - 0.04, o * (L + 0.1), S(WOOD, 0x4a3c32, rough=0.8), skip='')


def jetty(m):
    pontoon(m)
    # Open berth: rail on the landward (+x) side with a gap, a bench and a life ring post.
    for a, b in ((-3.8, -1.0), (1.0, 3.8)): steelrail(m, [(JW - 0.3, JD, a), (JW - 0.3, JD, b)], 1.0, post=1.4)
    if m.mid:
        m.cbox(0.7, JD + 0.42, -2.4, 0.45, 0.06, 1.8, S(DECK, 0x6a4a34), skip='')
        for z in (-3.1, -1.7): m.cbox(0.7, JD, z, 0.4, 0.42, 0.06, IRON)
        m.cbox(0.9, JD, 2.4, 0.1, 1.5, 0.1, S(PAINT, 0xb8962e)); lifering(m, (0.8, JD + 1.1, 2.4), (1, 0, 0))
        m.lathe([(0.22, 0), (0.25, 0.8), (0.27, 0.82), (0.2, 0.95), (0, 0.97)], 0.8, JD, 3.3, S(PAINT, 0x3a5a48), 10)
        coil(m, -1.0, JD, 2.6)


def gangway(m):
    """Aluminium gangway 8 m long rising 2.4 m toward +z from its foot at the origin."""
    L, H, W = 8.0, 2.4, 0.8
    al = S(STEEL, 0xa4a8aa, rough=0.5, metal=0.5)
    at = lambda x, t, y=0: (x, H * t + y, L * t)
    m.quad(at(-W, 0), at(W, 0), at(W, 1), at(-W, 1), S(DECK, 0x6e6a64, par=1), out=UP, div=1.0, two=True)
    for sd in (-1, 1):
        m.beam(at(sd * W, 0, -0.1), at(sd * W, 1, -0.1), 0.08, al, 0.35)
        m.rod(at(sd * W, 0, 1.05), at(sd * W, 1, 1.05), 0.03, al.w(thin=True), 5)
        if m.mid:
            m.rod(at(sd * W, 0, 0.55), at(sd * W, 1, 0.55), 0.02, al.w(thin=True), 4)
            n = m.n(8, 4)
            for i in range(n + 1): m.rod(at(sd * W, i / n), at(sd * W, i / n, 1.05), 0.025, al.w(thin=True), 4)
            if m.hi:
                for i in range(n): m.rod(at(sd * W, i / n, 0.05), at(sd * W, (i + 1) / n, 1.0), 0.018, al.w(thin=True), 3)
    if m.hi:
        for i in range(20): t = (i + 0.5) / 20; m.beam(at(-W, t, 0.02), at(W, t, 0.02), 0.05, al, 0.03)
    m.box(-1.1, H - 0.4, L, 1.1, H, L + 1.6, S(CONC, 0x8e8a82), skip='')


def pile(m):
    """Guide pile with a pale cap and a collar."""
    m.lathe([(0.22, -0.5), (0.22, 2.2)], 0, 0, 0, S(RUST, 0x3c4044, rough=0.6), 12)
    m.lathe([(0.23, 2.2), (0.23, 2.6), (0.16, 2.7), (0, 2.72)], 0, 0, 0, S(PAINT, 0xc8b890), 12)
    if m.mid: m.lathe([(0.24, 0.35), (0.36, 0.35), (0.36, 0.65), (0.24, 0.65)], 0, 0, 0, IRON, 10)


KIT = {
    'bumboat': (bumboat, 7.0, 2.0), 'jetty': (jetty, JL, JW), 'gangway': (gangway, 8.0, 0.8), 'pile': (pile, 0.4, 0.4),
}


# Scale (across, up, along) per module.
GROW = {}


def main():
    head = {'modules': {}}; blobs = []; off = 0; baked = {}
    def push(a):
        nonlocal off
        b = a.tobytes(); b += b'\0' * (-len(b) % 4); blobs.append(b); o = off; off += len(b); return o
    only = [a for a in args[1:] if not a.startswith('--')]
    for name, (f, hl, hw) in KIT.items():
        if only and name not in only: continue
        G = np.array(GROW.get(name, (1, 1, 1)), np.float32)
        e = {'hl': round(hl * float(G[2]), 2), 'hw': round(hw * float(G[0]), 2), 'lods': []}
        for lod in (0, 1, 2):
            m = Model(name, lod); f(m)
            ao = np.array(m.bake((28, 16, 12)[lod]), np.float32)
            pos = np.array([tuple(p) for p in m.pos], np.float32) * G; nrm = np.array([tuple(n) for n in m.nrm], np.float32) / G
            nrm /= np.maximum(np.linalg.norm(nrm, axis=1, keepdims=True), 1e-6)
            uv = np.array(m.uv, np.float32); assert len(pos) < 65536, name
            col = np.array([(*s.col, 0) for s in m.surf], np.float32); col[:, 3] = ao
            c8 = np.round(np.clip(col, 0, 1) * 255).astype(np.uint8)
            m8 = np.array([(s.kind, round(s.rough * 255), round(s.metal * 255), s.slot) for s in m.surf], np.uint8)
            p8 = np.array([round(s.par * 20) for s in m.surf], np.uint8)
            n8 = np.zeros((len(pos), 4), np.int8); n8[:, :3] = np.round(nrm * 127)
            idx = np.array(m.idx, np.uint16)
            e['lods'].append({'v': len(pos), 'i': len(idx), 'pos': push(pos), 'nrm': push(n8), 'uv': push(uv), 'col': push(c8), 'mat': push(m8), 'par': push(p8), 'idx': push(idx)})
            if lod == 0:
                e['top'] = round(float(pos[:, 1].max()), 2); baked[name] = (pos, nrm, col, m8, idx)
        head['modules'][name] = e
        print(f'{name:10}', *[l['i'] // 3 for l in e['lods']], flush=True)
    js = json.dumps(head).encode(); js += b' ' * (-len(js) % 4)
    data = b'RFLT' + struct.pack('<I', len(js)) + js + gzip.compress(b''.join(blobs), 9)
    open(os.path.join(OUT, 'fleet.bin'), 'wb').write(data); print('fleet.bin', len(data), 'raw', off)
    if '--preview' in args: preview(baked)


def preview(baked):
    for o in list(bpy.data.objects): bpy.data.objects.remove(o)
    mt = bpy.data.materials.new('m'); mt.use_nodes = True; nt = mt.node_tree
    bs = nt.nodes['Principled BSDF']; bs.inputs['Roughness'].default_value = 0.6
    vc = nt.nodes.new('ShaderNodeVertexColor'); vc.layer_name = 'c'; nt.links.new(vc.outputs[0], bs.inputs['Base Color'])
    sc = bpy.context.scene
    tint = {0: (1, 1, 1), 1: (0.85, 0.62, 0.2), 2: (0.15, 0.4, 0.3), 3: (0.3, 0.4, 0.55)}
    obs = {}
    for n, (pos, nrm, col, m8, idx) in baked.items():
        me = bpy.data.meshes.new(n)
        me.from_pydata([(p[0], -p[2], p[1]) for p in pos.tolist()], [], idx.reshape(-1, 3).tolist())
        me.materials.append(mt)
        ca = me.color_attributes.new('c', 'FLOAT_COLOR', 'POINT')
        t = np.array([tint[int(k)] for k in m8[:, 3]])
        c = np.ones((len(pos), 4), np.float32); c[:, :3] = (col[:, :3] * t) ** 2.2 * (0.3 + 0.7 * col[:, 3:4])
        ca.data.foreach_set('color', c.ravel())
        for p in me.polygons: p.use_smooth = True
        me.normals_split_custom_set_from_vertices([(a, -c_, b) for a, b, c_ in nrm.tolist()])
        ob = bpy.data.objects.new(n, me); sc.collection.objects.link(ob); obs[n] = ob; ob.hide_render = True
    bpy.ops.mesh.primitive_plane_add(size=200)
    wm = bpy.data.materials.new('w'); wm.use_nodes = True; wm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.05, 0.06, 0.04, 1)
    bpy.context.object.data.materials.append(wm)
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); sun.data.energy = 3.5; sun.rotation_euler = (0.8, 0.2, 0.9); sc.collection.objects.link(sun)
    sc.world = bpy.data.worlds.new('w'); sc.world.use_nodes = True; bg = sc.world.node_tree.nodes['Background']; bg.inputs[0].default_value = (0.6, 0.7, 0.9, 1); bg.inputs[1].default_value = 1.0
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam; cam.data.lens = 35
    sc.render.engine = 'CYCLES'; sc.cycles.samples = 12; sc.cycles.device = 'CPU'
    sc.render.resolution_x, sc.render.resolution_y = 800, 450
    for n, ob in obs.items():
        ob.hide_render = False; k = max(0.6, KIT[n][1] / 7)
        for tag, c in (('a', (11, 9, 4)), ('b', (-9, -11, 5))):
            cam.location = Vector(c) * k
            cam.rotation_euler = (Vector((0, 0, 1.3 * k)) - cam.location).to_track_quat('-Z', 'Y').to_euler()
            sc.render.filepath = os.path.join(OUT, f'prev-{n}-{tag}.png'); bpy.ops.render.render(write_still=True)
        ob.hide_render = True


main()
