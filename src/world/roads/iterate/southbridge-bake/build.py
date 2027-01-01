"""Hero models for the street furniture of South Bridge Road and Robinson Road, built in Blender with
baked occlusion and lamplight.

  blender -b --factory-startup -P build.py -- <out.bin>

Model space is right-handed: x runs with the traffic, y up, z to the right of the traffic. On the left
of the road z points toward the carriageway; on the right it points away from it. Each model is built
at near and far detail. The output is one gzip-compressed pack in the format cecil-bake/pack.ts reads.
"""
import bpy, bmesh, gzip, json, math, os, random, struct, sys
from mathutils import Vector, Matrix, noise
from mathutils.bvhtree import BVHTree

OUT = sys.argv[sys.argv.index('--') + 1]

# kind: 0 plain, 1 weathered, 2 glass, 3 lamp, 4 sign, 5 lit sign, 6 ground, 7 foliage core, 8 leaf card, 11 slabs
MATS = {
    'clad': ('aluminium', 0xd0d2d2, 0.42, 0.1, 0),
    'clad2': ('painted-metal', 0xa8abad, 0.45, 0.1, 1),
    'soffit': ('paint', 0xd4d2cc, 0.6, 0.0, 0),
    'soffit2': ('painted-metal', 0x9a9c9c, 0.55, 0.0, 0),
    'roof': ('roof', 0x6c6e70, 0.7, 0.0, 1),
    'poly': ('paint', 0x8e9698, 0.3, 0.0, 0),
    'glass': ('spandrel', 0x2a3036, 0.12, 0.2, 2),
    'lens': ('spandrel', 0x1a1c1e, 0.15, 0.2, 2),
    'lamp': ('paint', 0xffdcae, 0.4, 0.0, 3),
    'lampc': ('paint', 0xeef2ff, 0.4, 0.0, 3),
    'go': ('paint', 0x30e090, 0.3, 0.0, 3),
    'stopr': ('paint', 0xe02818, 0.3, 0.0, 3),
    'amber': ('paint', 0xc86400, 0.3, 0.0, 3),
    'dimr': ('paint', 0x3a0c0a, 0.3, 0.0, 0),
    'dima': ('paint', 0x3a2a0a, 0.3, 0.0, 0),
    'dimg': ('paint', 0x0c2a1c, 0.3, 0.0, 0),
    'glowr': ('paint', 0x7a1c10, 0.4, 0.0, 3),
    'glowy': ('paint', 0x7a5a1c, 0.4, 0.0, 3),
    'glowp': ('paint', 0x6a2a40, 0.4, 0.0, 3),
    'steel': ('steel-brushed', 0xa9adb0, 0.35, 0.45, 0),
    'alu': ('aluminium', 0xb4b7ba, 0.42, 0.2, 0),
    'galv': ('painted-metal', 0x8a8e92, 0.45, 0.1, 1),
    'frame': ('painted-metal', 0x7c8084, 0.45, 0.15, 0),
    'dark': ('steel-dark', 0x2e3034, 0.5, 0.2, 0),
    'iron': ('painted-metal', 0x34363a, 0.5, 0.15, 0),
    'bronze': ('bronze', 0x5a4a38, 0.5, 0.3, 0),
    'black': ('paint', 0x1c1d1f, 0.5, 0.0, 0),
    'rubber': ('tyre-rubber', 0x1e1e1e, 0.9, 0.0, 0),
    'white': ('paint', 0xd8d8d2, 0.5, 0.0, 0),
    'yellow': ('paint', 0xd9a520, 0.5, 0.0, 0),
    'orange': ('paint', 0xd8561c, 0.5, 0.0, 0),
    'grey': ('painted-metal', 0x7d8185, 0.5, 0.1, 1),
    'cab': ('painted-metal', 0x9a9d9c, 0.55, 0.1, 1),
    'cab2': ('painted-metal', 0x8c9296, 0.55, 0.1, 1),
    'louvre': ('louvre', 0x55585a, 0.6, 0.0, 1),
    'perf': ('perforated', 0x8a8e90, 0.5, 0.2, 1),
    'totem': ('painted-metal', 0x44545e, 0.45, 0.1, 0),
    'green': ('paint', 0x2f5a3c, 0.5, 0.0, 1),
    'green2': ('paint', 0x3a6a48, 0.5, 0.0, 1),
    'blue': ('painted-metal', 0x24508e, 0.45, 0.0, 1),
    'teal': ('painted-metal', 0x2a7a6a, 0.45, 0.0, 1),
    'binb': ('painted-metal', 0x2b5c42, 0.45, 0.0, 1),
    'red': ('paint', 0xb02a22, 0.4, 0.0, 0),
    'cloth': ('fabric', 0xa8241e, 0.8, 0.0, 0),
    'cloth2': ('fabric', 0x7e1816, 0.8, 0.0, 0),
    'gold': ('bronze', 0xc8a040, 0.4, 0.4, 0),
    'concrete': ('concrete', 0x9a968e, 0.85, 0.0, 1),
    'wall': ('concrete', 0x8e8e8c, 0.85, 0.0, 1),
    'kerb': ('kerb', 0x8e8a82, 0.8, 0.0, 1),
    'stone': ('granite-grain', 0x6a6a6c, 0.7, 0.0, 1),
    'stone2': ('granite-honed', 0x55565a, 0.6, 0.0, 1),
    'soil': ('soil', 0x4e3c2e, 0.95, 0.0, 6),
    'brick': ('paving', 0x8e5a48, 0.85, 0.0, 6),
    'slab': ('granite-grain', 0x7c7c7c, 0.65, 0.0, 11),
    'tactile': ('tile', 0xb59a48, 0.7, 0.0, 6),
    'leaf': ('foliage', 0x2c3a1e, 0.9, 0.0, 7),
    'wood': ('timber-grain', 0x7a6248, 0.8, 0.0, 0),
    'pot': ('paint', 0x2c2c2e, 0.5, 0.0, 0),
    'clay': ('terracotta', 0x9a5a3c, 0.8, 0.0, 1),
    'glaze': ('paint', 0x3a5a7a, 0.3, 0.0, 0),
    'char': ('painted-metal', 0x3c3f44, 0.45, 0.15, 0),
    'char2': ('painted-metal', 0x55585e, 0.45, 0.15, 0),
    'opal': ('paint', 0xd8dcdc, 0.4, 0.0, 0),
    'strip': ('paint', 0x8a8a88, 0.4, 0.0, 3),
    'stripw': ('paint', 0x8a7458, 0.4, 0.0, 3),
    'marble': ('paint', 0xd8d4cc, 0.3, 0.0, 0),
    'rattan': ('timber-grain', 0xa8845a, 0.8, 0.0, 0),
    'silk': ('fabric', 0xb41e1a, 0.7, 0.0, 0),
    'silk2': ('fabric', 0x8c1412, 0.7, 0.0, 0),
    'silk3': ('fabric', 0xd03a2c, 0.7, 0.0, 0),
    'pink': ('fabric', 0xd8608a, 0.7, 0.0, 0),
    'pink2': ('fabric', 0xe8a0b4, 0.7, 0.0, 0),
    'cream': ('fabric', 0xe8d8b0, 0.7, 0.0, 0),
    'jade': ('fabric', 0x4a8a50, 0.7, 0.0, 0),
    'gilt': ('paint', 0xd8a838, 0.4, 0.3, 0),
    'ballast': ('concrete', 0x8c8e92, 0.85, 0.0, 1),
    'gloww': ('paint', 0x6a5a40, 0.4, 0.0, 3),
    'bulb': ('paint', 0xc89a50, 0.4, 0.0, 3),
    'sign': ('paint', 0xffffff, 0.45, 0.0, 4),
    'lit': ('paint', 0xffffff, 0.3, 0.0, 5),
    'card': ('foliage', 0xfff4e6, 0.8, 0.0, 8),
    'cardg': ('foliage', 0xfff2b0, 0.8, 0.0, 8),
    'cardd': ('foliage', 0xd2e0c8, 0.8, 0.0, 8),
    'cardf': ('foliage', 0xe4ffd0, 0.8, 0.0, 8),
    'cardw': ('foliage', 0xf4ffc8, 0.8, 0.0, 8),
}
MID = {k: i for i, k in enumerate(MATS)}
AW, AH = 2048, 1024
CELLS = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'cells.json')))


class M:
    def __init__(s, far=False, seed=7):
        s.v, s.f, s.m, s.sm, s.uv, s.tone = [], [], [], [], [], []
        s.far = far
        s.mat = 'clad'
        s.r = random.Random(seed)
        s.T = Matrix.Identity(4)
        s.k = 1.0
        s.lamps = []  # (pos, strength, reach, down)
        s.cards = {}  # face -> per-corner (normal, occlusion)
        s.fills = []  # per-face minimum light
        s.fl = 0.0
        s.occ = []  # occluders that are not exported

    def use(s, m, k=1.0, fl=None):
        s.mat = m; s.k = k
        if fl is not None: s.fl = fl
        return s

    def _face(s, idx, smooth=False, uv=None):
        s.f.append(tuple(idx)); s.m.append(MID[s.mat]); s.sm.append(smooth); s.uv.append(uv); s.tone.append(s.k); s.fills.append(s.fl)

    def poly(s, pts, out=None, smooth=False, uv=None):
        P = [s.T @ Vector(p) for p in pts]
        if out is not None:
            n = (P[1] - P[0]).cross(P[2] - P[0])
            if n.length < 1e-9 and len(P) > 3: n = (P[2] - P[0]).cross(P[3] - P[0])
            if n.dot(s.T.to_3x3() @ Vector(out)) < 0:
                P.reverse()
                if uv: uv = uv[::-1]
        i = len(s.v)
        s.v += P
        s._face(range(i, i + len(P)), smooth, uv)

    def grid(s, a, b, c, d, out, step=1.0, cap=16):
        a, b, c, d = map(Vector, (a, b, c, d))
        if s.far: step = max(step * 4, 4)
        nu = max(1, min(cap, round((b - a).length / step))); nv = max(1, min(8, round((d - a).length / step)))
        at = lambda u, v: a.lerp(b, u).lerp(d.lerp(c, u), v)
        for i in range(nu):
            for j in range(nv):
                u0, u1, v0, v1 = i / nu, (i + 1) / nu, j / nv, (j + 1) / nv
                s.poly([at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1)], out)

    def sheet(s, nu, nv, fn, out=(0, 1, 0)):
        """Smooth shared-vertex surface from fn(i/nu, j/nv)."""
        i0 = len(s.v)
        G = [[Vector(fn(i / nu, j / nv)) for j in range(nv + 1)] for i in range(nu + 1)]
        for row in G: s.v += [s.T @ p for p in row]
        n = (G[1][0] - G[0][0]).cross(G[0][1] - G[0][0])
        flip = n.dot(Vector(out)) < 0
        for i in range(nu):
            for j in range(nv):
                a = i0 + i * (nv + 1) + j; q = [a, a + nv + 1, a + nv + 2, a + 1]
                s._face(q[::-1] if flip else q, True)

    def box(s, x0, y0, z0, x1, y1, z1, skip='', bev=0.0, step=1.5):
        x0, x1 = min(x0, x1), max(x0, x1); y0, y1 = min(y0, y1), max(y0, y1); z0, z1 = min(z0, z1), max(z0, z1)
        if bev > 0 and not s.far:
            return s.bevel(x0, y0, z0, x1, y1, z1, bev, skip)
        F = {'b': ([(x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1)], (0, -1, 0)),
             't': ([(x0, y1, z0), (x1, y1, z0), (x1, y1, z1), (x0, y1, z1)], (0, 1, 0)),
             'f': ([(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0)], (0, 0, -1)),
             'k': ([(x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)], (0, 0, 1)),
             'l': ([(x0, y0, z0), (x0, y0, z1), (x0, y1, z1), (x0, y1, z0)], (-1, 0, 0)),
             'r': ([(x1, y0, z0), (x1, y0, z1), (x1, y1, z1), (x1, y1, z0)], (1, 0, 0))}
        for k, (q, n) in F.items():
            if k not in skip: s.grid(*q, n, step)

    def bevel(s, x0, y0, z0, x1, y1, z1, b, skip):
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1)
        c = Vector(((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)); h = Vector((x1 - x0, y1 - y0, z1 - z0))
        for v in bm.verts: v.co = Vector((v.co.x * h.x, v.co.y * h.y, v.co.z * h.z))
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=min(b, min(h) * 0.3), segments=1, affect='EDGES')
        bm.normal_update()
        names = {'b': (0, -1, 0), 't': (0, 1, 0), 'f': (0, 0, -1), 'k': (0, 0, 1), 'l': (-1, 0, 0), 'r': (1, 0, 0)}
        for f in bm.faces:
            if any(f.normal.dot(Vector(names[k])) > 0.99 for k in skip): continue
            s.poly([v.co + c for v in f.verts], f.normal)
        bm.free()

    def tube(s, a, b, r, r2=None, n=8, cap=False):
        a, b = Vector(a), Vector(b); r2 = r if r2 is None else r2
        if s.far: n = min(n, 4)
        d = (b - a).normalized()
        u = d.cross(Vector((0, 1, 0)) if abs(d.y) < 0.9 else Vector((1, 0, 0))).normalized(); w = d.cross(u)
        ring = [(u * math.cos(2 * math.pi * i / n + 0.4) + w * math.sin(2 * math.pi * i / n + 0.4)) for i in range(n)]
        i0 = len(s.v)
        s.v += [s.T @ (a + q * r) for q in ring] + [s.T @ (b + q * r2) for q in ring]
        for i in range(n):
            j = (i + 1) % n
            s._face((i0 + i, i0 + j, i0 + n + j, i0 + n + i), True)
        if cap and not s.far:
            s.poly([b + q * r2 for q in ring], d)

    def lathe(s, x, y, z, prof, n=10):
        if s.far: n = min(n, 6)
        i0 = len(s.v)
        for r, h in prof:
            s.v += [s.T @ Vector((x + r * math.cos(2 * math.pi * i / n), y + h, z + r * math.sin(2 * math.pi * i / n))) for i in range(n)]
        for k in range(len(prof) - 1):
            for i in range(n):
                j = (i + 1) % n; a = i0 + k * n
                s._face((a + i, a + n + i, a + n + j, a + j), True)

    def prism(s, prof, x0, x1, caps=True, step=1.5, closed=True):
        """Extrude a (z, y) outline along x."""
        area = sum(prof[i][0] * prof[(i + 1) % len(prof)][1] - prof[(i + 1) % len(prof)][0] * prof[i][1] for i in range(len(prof)))
        sg = 1 if area > 0 else -1
        for i in range(len(prof) if closed else len(prof) - 1):
            (za, ya), (zb, yb) = prof[i], prof[(i + 1) % len(prof)]
            s.grid((x0, ya, za), (x1, ya, za), (x1, yb, zb), (x0, yb, zb), (0, -(zb - za) * sg, (yb - ya) * sg), step)
        if caps and closed:
            s.poly([(x0, y, z) for z, y in prof], (-1, 0, 0)); s.poly([(x1, y, z) for z, y in prof], (1, 0, 0))

    def beam(s, a, b, w, h, side=None):
        a, b = Vector(a), Vector(b); d = (b - a).normalized()
        u = Vector(side) if side else d.cross(Vector((0, 1, 0)) if abs(d.y) < 0.9 else Vector((1, 0, 0)))
        u = (u - d * u.dot(d)).normalized(); w2 = d.cross(u)
        C = [u * w / 2 + w2 * h / 2, -u * w / 2 + w2 * h / 2, -u * w / 2 - w2 * h / 2, u * w / 2 - w2 * h / 2]
        for i in range(4):
            p, q = C[i], C[(i + 1) % 4]
            s.poly([a + p, b + p, b + q, a + q], (p + q) / 2)

    def sign(s, cell, c, right, w, h, lit=False):
        """Flat sign centred at c; `right` is the reader's right."""
        c, r, up = Vector(c), Vector(right).normalized(), Vector((0, 1, 0))
        x0, y0, x1, y1 = CELLS[cell]
        u0, u1, v0, v1 = (x0 + 3) / AW, (x1 - 3) / AW, 1 - (y1 - 3) / AH, 1 - (y0 + 3) / AH
        s.use('lit' if lit else 'sign')
        n = r.cross(up)
        s.poly([c - r * w / 2 - up * h / 2, c + r * w / 2 - up * h / 2, c + r * w / 2 + up * h / 2, c - r * w / 2 + up * h / 2], n,
               uv=[(u0, v0), (u1, v0), (u1, v1), (u0, v1)])

    def disc(s, cell, c, right, R, n=20, lit=False):
        c, r, up = Vector(c), Vector(right).normalized(), Vector((0, 1, 0))
        x0, y0, x1, y1 = CELLS[cell]
        cu, cv, ru, rv = (x0 + x1) / 2 / AW, 1 - (y0 + y1) / 2 / AH, (x1 - x0) / 2 / AW * 0.97, (y1 - y0) / 2 / AH * 0.97
        A = [2 * math.pi * i / n for i in range(n)]
        s.use('lit' if lit else 'sign')
        s.poly([c + (r * math.cos(a) + up * math.sin(a)) * R for a in A], r.cross(up), uv=[(cu + ru * math.cos(a), cv + rv * math.sin(a)) for a in A])

    def card(s, i, c, right, up, w, h, nrm, ao, base=False):
        """Leaf card of cell i. nrm(p) and ao(p) give the shading normal and occlusion at each corner."""
        c, right, up = Vector(c), Vector(right) * w / 2, Vector(up) * h
        o = c if base else c - up / 2
        P = [o - right, o + right, o + right + up, o - right + up]
        u0, v1 = (i % 4) / 4, 1 - (i // 4) / 4
        uv = [(u0, v1 - 0.25), (u0 + 0.25, v1 - 0.25), (u0 + 0.25, v1), (u0, v1)]
        if s.r.random() < 0.5: uv = [uv[1], uv[0], uv[3], uv[2]]
        k = len(s.v); s.v += [s.T @ p for p in P]
        s.cards[len(s.f)] = [(s.T.to_3x3() @ nrm(p).normalized(), ao(p)) for p in P]
        s._face(range(k, k + 4), False, uv)

    def lamp(s, p, k=1.0, reach=4.0, down=1.0):
        s.lamps.append((s.T @ Vector(p), k, reach, down))

    def at(s, x, y, z, yaw=0.0):
        s.T = Matrix.Translation((x, y, z)) @ Matrix.Rotation(yaw, 4, 'Y')

    def home(s):
        s.T = Matrix.Identity(4)


UPV = Vector((0, 1, 0))
# Reader's right for a face looking toward each direction.
TO_DRIVER, AWAY, TO_PZ, TO_NZ = (0, 0, 1), (0, 0, -1), (1, 0, 0), (-1, 0, 0)
ASPECT = [1.0, 1.0, 1.0, 1.0, 0.99, 1.0, 1.14, 1.13, 1.6, 1.6, 1.22, 1.11, 1.08, 1.03, 2.29, 1.04]
clamp = lambda v, a=0.0, b=1.0: max(a, min(b, v))


def uvr(cell):
    x0, y0, x1, y1 = CELLS[cell]
    return (x0 + 3) / AW, 1 - (y1 - 3) / AH, (x1 - 3) / AW, 1 - (y0 + 3) / AH


def wrap(m, cell, x, z, r, y0, y1, a0=0.0, a1=2 * math.pi, n=12, lit=False, reps=1):
    """Picture wrapped around a cylinder."""
    u0, v0, u1, v1 = uvr(cell)
    if m.far: n = max(4, n // 2)
    m.use('lit' if lit else 'sign')
    P = lambda a, y: (x + math.cos(a) * r, y, z + math.sin(a) * r)
    for i in range(n):
        A, B = a0 + (a1 - a0) * i / n, a0 + (a1 - a0) * (i + 1) / n
        k = (i * reps / n) % 1.0
        ua, ub = u1 + (u0 - u1) * k, u1 + (u0 - u1) * (k + reps / n)
        m.poly([P(A, y0), P(B, y0), P(B, y1), P(A, y1)], (math.cos((A + B) / 2), 0, math.sin((A + B) / 2)), uv=[(ua, v0), (ub, v0), (ub, v1), (ua, v1)])


def floor(m, mat, x0, x1, z0, z1, y, fl, step=0.75):
    m.use(mat, 1.0, fl)
    nu = max(1, round((x1 - x0) / (step * (4 if m.far else 1)))); nv = max(1, round((z1 - z0) / (step * (3 if m.far else 1))))
    for i in range(nu):
        for j in range(nv):
            a, b, c, d = x0 + (x1 - x0) * i / nu, x0 + (x1 - x0) * (i + 1) / nu, z0 + (z1 - z0) * j / nv, z0 + (z1 - z0) * (j + 1) / nv
            q = [(a, y, c), (b, y, c), (b, y, d), (a, y, d)]
            m.poly(q, (0, 1, 0), uv=[(p[0], p[2]) for p in q])
    m.fl = 0.0


def foot(m, x, z, w=0.1, mat='dark'):
    """Base plate with four anchor bolts."""
    if m.far: return
    m.use(mat).box(x - w, -0.05, z - w, x + w, 0.025, z + w, 'b')
    m.use('steel')
    for dx in (-0.72, 0.72):
        for dz in (-0.72, 0.72): m.tube((x + dx * w, 0.025, z + dz * w), (x + dx * w, 0.05, z + dz * w), 0.012, n=4, cap=True)


def post(m, x, z, h, r=0.06, mat='frame', y0=-0.2):
    m.use(mat).tube((x, y0, z), (x, h, z), r, n=10)
    if not m.far:
        m.use(mat, 0.85).lathe(x, 0, z, [(r * 1.9, -0.05), (r * 1.9, 0.02), (r * 1.3, 0.03), (r * 1.15, 0.12), (r, 0.13)], 10)


def sqpost(m, x, z, h, w=0.05, mat='frame', y0=-0.2):
    m.use(mat).box(x - w, y0, z - w, x + w, h, z + w, 'bt', bev=0.01)
    foot(m, x, z, w + 0.06)


def bench(m, x0, x1, z, face, y=0.45, d=0.4):
    """Perforated steel bench on two pedestals; `face` is the side sitters look toward."""
    m.use('steel').box(x0, y - 0.05, z - d / 2, x1, y, z + d / 2, bev=0.015)
    if not m.far:
        m.use('perf').poly([(x0 + 0.05, y + 0.003, z - d / 2 + 0.05), (x1 - 0.05, y + 0.003, z - d / 2 + 0.05), (x1 - 0.05, y + 0.003, z + d / 2 - 0.05), (x0 + 0.05, y + 0.003, z + d / 2 - 0.05)], (0, 1, 0))
        m.use('dark').box(x0 + 0.1, y - 0.11, z - 0.03, x1 - 0.1, y - 0.05, z + 0.03, 't')
    for x in (x0 + 0.3, x1 - 0.3):
        m.use('dark').box(x - 0.035, -0.1, z - 0.05, x + 0.035, y - 0.05, z + 0.05, 'bt')
        if not m.far: m.box(x - 0.03, y - 0.09, z - d / 2 + 0.03, x + 0.03, y - 0.05, z + d / 2 - 0.03, 't')
        foot(m, x, z, 0.1)


def case(m, cell, x, z, y0, w, h, face, two=False, legs=True, mat='frame'):
    """Lit information case on the plane z, facing `face` (+1 or -1)."""
    t = 0.06
    m.use(mat).box(x - w / 2 - 0.05, y0 - 0.05, z - t, x + w / 2 + 0.05, y0 + h + 0.05, z + t, bev=0.012)
    if not m.far: m.use('dark').box(x - w / 2 - 0.01, y0 - 0.01, z - t - 0.004, x + w / 2 + 0.01, y0 + h + 0.01, z + t + 0.004, 'tblr')
    for f in ((face, -face) if two else (face,)):
        m.sign(cell, (x, y0 + h / 2, z + f * (t + 0.01)), TO_PZ if f > 0 else TO_NZ, w, h, lit=True)
    if legs:
        m.use(mat)
        for dx in ((-w * 0.35, w * 0.35) if w > 0.9 else (0,)):
            m.tube((x + dx, -0.1, z), (x + dx, y0, z), 0.04, n=8)
            if not m.far: m.lathe(x + dx, 0, z, [(0.1, 0), (0.1, 0.02), (0.04, 0.05)], 8)
    m.lamp((x, y0 + 0.3, z + face * 0.6), 0.35, 2.2, 0.3)


def endcase(m, cell, x, z, y0, w, h, back=None, mat='dark', plinth=True):
    """Two-sided lit case across the street, one face toward drivers."""
    t = 0.09
    m.use(mat).box(x - t, y0 - 0.08, z - w / 2 - 0.07, x + t, y0 + h + 0.08, z + w / 2 + 0.07, bev=0.02)
    if not m.far: m.use('steel').box(x - t - 0.01, y0 + h + 0.06, z - w / 2 - 0.08, x + t + 0.01, y0 + h + 0.12, z + w / 2 + 0.08, bev=0.01)
    m.sign(cell, (x - t - 0.008, y0 + h / 2, z), TO_DRIVER, w, h, lit=True)
    m.sign(back or cell, (x + t + 0.008, y0 + h / 2, z), AWAY, w, h, lit=True)
    if plinth:
        m.use(mat).box(x - 0.06, -0.1, z - w * 0.3, x + 0.06, y0, z + w * 0.3, 'bt')
    m.lamp((x - 0.7, y0 + 0.4, z), 0.4, 2.4, 0.3)


def rail(m, x0, x1, z, h=0.95, gap=1.8, mid=True, mat='steel', r=0.028):
    m.use(mat).tube((x0, h, z), (x1, h, z), r, n=8)
    if mid and not m.far: m.tube((x0, h * 0.55, z), (x1, h * 0.55, z), r * 0.75, n=6)
    n = max(1, round((x1 - x0) / gap))
    for i in range(n + 1):
        x = x0 + (x1 - x0) * i / n
        m.tube((x, -0.1, z), (x, h, z), r, n=8)
        if not m.far:
            m.lathe(x, 0, z, [(0.08, 0), (0.08, 0.015), (r, 0.03)], 8)
            m.lathe(x, h - 0.03, z, [(r * 1.1, 0), (r * 1.1, 0.04), (0, 0.065)], 8)


def bollard(m, x=0.0, z=0.0, r=0.085):
    """Round grey bollard with a wrapped chevron band."""
    m.use('dark').lathe(x, 0, z, [(r + 0.045, -0.15), (r + 0.045, 0.04), (r, 0.05)], 10)
    m.use('galv').lathe(x, 0, z, [(r, 0.04), (r, 1.01), (r * 0.85, 1.05), (r * 0.4, 1.07), (0, 1.075)], 12)
    wrap(m, 'band', x, z, r + 0.006, 0.62, 0.92, reps=2)


def granite(m):
    """Tapered granite bollard of the Cross Street corner, with a pale collar."""
    m.use('stone').lathe(0, 0, 0, [(0.2, -0.2), (0.2, 0.06), (0.18, 0.08), (0.15, 0.78), (0.13, 0.84), (0.07, 0.87), (0, 0.88)], 14)
    m.use('white', 0.8).lathe(0, 0, 0, [(0.162, 0.62), (0.158, 0.7)], 14)
    if not m.far: m.use('stone2').lathe(0, 0, 0, [(0.24, -0.1), (0.24, 0.03), (0.2, 0.04)], 14)


def bandpost(m):
    """Black and yellow banded bollard at the mouth of Pagoda Street."""
    m.use('black').lathe(0, 0, 0, [(0.1, -0.2), (0.1, 0.95), (0.08, 1.0), (0, 1.01)], 12)
    for y in (0.3, 0.55, 0.8): m.use('yellow').tube((0, y, 0), (0, y + 0.12, 0), 0.104, n=12)
    if not m.far: m.use('dark').lathe(0, 0, 0, [(0.14, -0.05), (0.14, 0.03), (0.1, 0.04)], 12)


def cone(m, x=0.0, z=0.0):
    m.use('black').box(x - 0.18, -0.05, z - 0.18, x + 0.18, 0.04, z + 0.18, 'b')
    R = lambda y: 0.14 - 0.11 * (y - 0.04) / 0.68
    m.use('orange').lathe(x, 0, z, [(R(0.04), 0.04), (R(0.72), 0.72), (0, 0.72)], 10)
    m.use('white').lathe(x, 0, z, [(R(0.38) + 0.004, 0.38), (R(0.52) + 0.004, 0.52)], 10)


def cones(m):
    for i in range(4): cone(m, i * 2.2, 0)


def roundbin(m, body='binb', x=0.0, z=0.0):
    """Hooded litter bin with flutes, a dark liner and an ashtray."""
    n = 16
    m.use('dark').lathe(x, 0, z, [(0.25, -0.1), (0.26, 0.07), (0.27, 0.08)], n)
    m.use(body).lathe(x, 0, z, [(0.265, 0.07), (0.28, 0.6)], n)
    if not m.far:
        for i in range(12):
            a = i / 12 * 2 * math.pi; c, s = math.cos(a), math.sin(a)
            m.use(body, 1.15).beam((x + c * 0.268, 0.14, z + s * 0.268), (x + c * 0.279, 0.54, z + s * 0.279), 0.04, 0.02, (-s, 0, c))
    m.use(body, 0.85).lathe(x, 0, z, [(0.28, 0.58), (0.3, 0.6), (0.3, 0.65), (0.23, 0.66)], n)
    m.use('black', 0.6).lathe(x, 0, z, [(0.23, 0.64), (0.23, 0.88)], 12)
    m.use(body)
    for a in (0, math.pi):
        k = 5 if not m.far else 3
        for i in range(k):
            A, B = a - 0.8 + 1.6 * i / k, a - 0.8 + 1.6 * (i + 1) / k
            P = lambda t, y: (x + math.cos(t) * 0.295, y, z + math.sin(t) * 0.295)
            m.poly([P(A, 0.64), P(B, 0.64), P(B, 0.88), P(A, 0.88)], (math.cos((A + B) / 2), 0, math.sin((A + B) / 2)))
    m.use(body, 0.8).lathe(x, 0, z, [(0.22, 0.86), (0.305, 0.86)], n)
    m.use(body, 1.08).lathe(x, 0, z, [(0.305, 0.86), (0.31, 0.9), (0.285, 0.95), (0.245, 1.0), (0.2, 1.045), (0.13, 1.07)] if not m.far else [(0.305, 0.86), (0.28, 0.96), (0, 1.07)], n)
    if not m.far:
        m.use('steel').lathe(x, 0, z, [(0.13, 1.07), (0.12, 1.085), (0.1, 1.085)], 12)
        m.use('black').lathe(x, 0, z, [(0.1, 1.08), (0, 1.075)], 12)
        for a in (math.pi / 2, -math.pi / 2, math.pi): wrap(m, 'label', x, z, 0.298, 0.32, 0.49, a - 0.3, a + 0.3, 4)


def wheelie(m, body='green', x=0.0, z=0.0):
    """240 litre wheelie bin; its front faces -x."""
    def ring(y, a, b): return [(x - a, y, z - b), (x + a, y, z - b), (x + a, y, z + b), (x - a, y, z + b)]
    lo, hi = ring(0.08, 0.24, 0.22), ring(0.92, 0.33, 0.28)
    m.use(body)
    for i in range(4):
        j = (i + 1) % 4
        o = Vector(((lo[i][0] + lo[j][0]) / 2 - x, 0, (lo[i][2] + lo[j][2]) / 2 - z))
        m.poly([lo[i], lo[j], hi[j], hi[i]], o)
    m.use(body, 1.1).box(x - 0.36, 0.9, z - 0.3, x + 0.35, 0.98, z + 0.3, bev=0.015)
    m.use(body, 0.85).prism([(z - 0.31, 0.98), (z + 0.31, 0.98), (z + 0.31, 1.02), (z + 0.2, 1.07), (z - 0.2, 1.07), (z - 0.31, 1.02)], x - 0.38, x + 0.36)
    if not m.far:
        m.use(body, 0.8)
        for dz in (-0.15, 0, 0.15): m.box(x - 0.3, 1.065, z + dz - 0.02, x + 0.28, 1.085, z + dz + 0.02, 'b')
        m.box(x + 0.36, 0.9, z - 0.28, x + 0.42, 0.95, z + 0.28)
        for dz in (-0.2, 0.2): m.beam((x - 0.3, 0.55, z + dz), (x - 0.335, 0.9, z + dz), 0.04, 0.03, (0, 0, 1))
        m.use('black').tube((x + 0.2, 0.1, z - 0.25), (x + 0.2, 0.1, z + 0.25), 0.02, n=5)
    m.use('rubber')
    for s in (-1, 1):
        m.tube((x + 0.2, 0.1, z + s * 0.2), (x + 0.2, 0.1, z + s * 0.27), 0.1, n=10, cap=True)
    if not m.far:
        u0, v0, u1, v1 = uvr('binno')
        X = lambda y: x - (0.24 + 0.09 * (y - 0.08) / 0.84) - 0.006
        m.use('sign').poly([(X(0.6), 0.6, z - 0.12), (X(0.6), 0.6, z + 0.12), (X(0.8), 0.8, z + 0.12), (X(0.8), 0.8, z - 0.12)], (-1, 0, 0), uv=[(u0, v0), (u1, v0), (u1, v1), (u0, v1)])


def wheelies(m):
    wheelie(m, 'green'); wheelie(m, 'green2', 0.75, 0.05)


def hydrant(m):
    """Red pillar hydrant with three capped outlets."""
    m.use('red').lathe(0, 0, 0, [(0.17, -0.2), (0.17, 0.06), (0.13, 0.09), (0.12, 0.55), (0.15, 0.57), (0.15, 0.62), (0.12, 0.64), (0.12, 0.74), (0.09, 0.82), (0.04, 0.85), (0.03, 0.92), (0, 0.92)], 14)
    if not m.far: m.use('yellow').tube((0, 0.66, 0), (0, 0.72, 0), 0.124, n=14)
    for a, r in ((math.pi, 0.075), (math.pi / 2, 0.055), (-math.pi / 2, 0.055)):
        d = Vector((math.cos(a), 0, math.sin(a))); c = Vector((0, 0.45, 0))
        m.use('red').tube(c + d * 0.08, c + d * 0.22, r, n=10)
        m.use('steel' if a == math.pi else 'red', 0.9).tube(c + d * 0.22, c + d * 0.27, r * 1.2, n=10, cap=True)
        if not m.far: m.use('steel').tube(c + d * 0.27, c + d * 0.3, 0.02, n=5, cap=True)


def cabinet(m, w=1.0, h=1.3, d=0.5, mat='cab'):
    """Control cabinet on a concrete plinth, doors toward -z."""
    m.use('concrete').box(-w / 2 - 0.08, -0.3, -d / 2 - 0.08, w / 2 + 0.08, 0.15, d / 2 + 0.08, 'b', bev=0.02)
    m.use(mat).box(-w / 2, 0.15, -d / 2, w / 2, 0.15 + h, d / 2, 'b', bev=0.02)
    m.use('grey').box(-w / 2 - 0.04, 0.15 + h, -d / 2 - 0.05, w / 2 + 0.04, 0.21 + h, d / 2 + 0.04, bev=0.012)
    m.sign('cab', (0, 0.15 + h / 2, -d / 2 - 0.006), TO_NZ, w - 0.06, h - 0.06)
    if m.far: return
    for s in (-1, 1):
        m.use('louvre').poly([(s * (w / 2 + 0.005), 0.4, -0.15), (s * (w / 2 + 0.005), 0.4, 0.15), (s * (w / 2 + 0.005), 0.8, 0.15), (s * (w / 2 + 0.005), 0.8, -0.15)], (s, 0, 0))
    m.use('steel').box(0.06, 0.75, -d / 2 - 0.03, 0.09, 0.92, -d / 2, 'k')
    for y in (0.35, 1.15):
        for s in (-1, 1): m.use('dark').box(s * (w / 2 - 0.05) - 0.015, y, -d / 2 - 0.02, s * (w / 2 - 0.05) + 0.015, y + 0.1, -d / 2, 'k')


def cabinets(m):
    """Pair of signal cabinets on one plinth, as outside No. 277."""
    m.use('black').box(-1.0, -0.3, -0.36, 1.0, 0.3, 0.36, 'b', bev=0.02)
    for x, w, h in ((-0.52, 0.8, 0.95), (0.42, 0.95, 1.25)):
        m.use('cab2').box(x - w / 2, 0.3, -0.26, x + w / 2, 0.3 + h, 0.26, 'b', bev=0.02)
        m.use('grey').box(x - w / 2 - 0.03, 0.3 + h, -0.3, x + w / 2 + 0.03, 0.35 + h, 0.29, bev=0.01)
        m.sign('cab', (x, 0.3 + h / 2, -0.266), TO_NZ, w - 0.06, h - 0.06)
        if not m.far: m.use('louvre').poly([(x - w / 2 - 0.005, 0.5, -0.15), (x - w / 2 - 0.005, 0.5, 0.15), (x - w / 2 - 0.005, 0.85, 0.15), (x - w / 2 - 0.005, 0.85, -0.15)], (-1, 0, 0))
    m.use('yellow').box(0.3, 1.0, -0.275, 0.5, 1.3, -0.26, 'k')


# ---------------------------------------------------------------- signs

def pole(m, h, x=0.05, z=0.0, r=0.04):
    m.use('galv').tube((x, -0.2, z), (x, h, z), r, n=8, cap=True)
    if not m.far:
        m.use('concrete').lathe(x, 0, z, [(0.12, -0.1), (0.1, 0.05), (r, 0.07)], 8)
        m.use('dark').lathe(x, h, z, [(r * 1.1, 0), (r * 0.8, 0.03), (0, 0.04)], 8)


def board(m, cell, y, w, h, x=0.0, z=0.0, lit=False, two=False):
    m.use('grey').box(x - 0.012, y - h / 2, z - w / 2, x + 0.012, y + h / 2, z + w / 2)
    m.sign(cell, (x - 0.018, y, z), TO_DRIVER, w, h, lit)
    if two: m.sign(cell, (x + 0.018, y, z), AWAY, w, h, lit)
    if not m.far and not two:
        m.use('steel')
        for dy in (-h * 0.3, h * 0.3): m.box(x + 0.012, y + dy - 0.02, z - w * 0.42, x + 0.04, y + dy + 0.02, z + w * 0.42, 'l')


def roundel(m, cell, y, R=0.33, x=0.0, z=0.0, n=20):
    n = n if not m.far else min(n, 10)
    m.use('grey').tube((x - 0.01, y, z), (x + 0.01, y, z), R, n=n, cap=True)
    m.disc(cell, (x - 0.016, y, z), TO_DRIVER, R, n)


def noped(m):
    pole(m, 2.8); roundel(m, 'noped', 2.5); board(m, 'arrow', 2.0, 0.66, 0.22)


def noentry(m, under=None):
    pole(m, 2.9); roundel(m, 'noentry', 2.6, 0.36)
    if under: board(m, under, 2.05, 0.9, 0.24, two=True)


def turnright(m):
    pole(m, 2.9); roundel(m, 'turn', 2.6, 0.36)


def stopsign(m):
    pole(m, 2.8); roundel(m, 'stop', 2.5, 0.4, n=8)


def oneway(m):
    pole(m, 2.9); board(m, 'oneway', 2.6, 0.6, 0.6)


def street(m, cell, cross=None):
    pole(m, 3.3)
    board(m, cell, 2.85, 1.3, 0.32, two=True)
    if cross:
        m.use('grey').box(-0.6, 3.05, 0.04, 0.7, 3.37, 0.065)
        m.sign(cross, (0.05, 3.21, 0.034), TO_NZ, 1.3, 0.32); m.sign(cross, (0.05, 3.21, 0.071), TO_PZ, 1.3, 0.32)


def bigsign(m, cell, w, h, y, two=False):
    for z in (-w * 0.32, w * 0.32): pole(m, y + h / 2, 0.06, z, 0.045)
    board(m, cell, y, w, h, two=two)


def lanesign(m):
    pole(m, 3.9, 0.06, 0, 0.05); board(m, 'lane', 3.1, 0.55, 1.6)


def scramble(m):
    pole(m, 3.6, 0.06, 0, 0.05); board(m, 'scramble', 3.0, 0.8, 1.07); board(m, 'time', 2.2, 0.5, 0.4)


def totem(m, cell, x=0.0, z=0.0, h=3.9, w=0.62):
    """Cased bus stop pole that reads from up the street."""
    m.use('concrete').box(x - 0.16, -0.2, z - 0.2, x + 0.16, 0.12, z + 0.2, 'b', bev=0.02)
    m.use('totem').box(x - 0.07, 0.1, z - 0.1, x + 0.07, 1.8, z + 0.1, 'bt', bev=0.015)
    y0 = h - w * 3.2
    m.use('totem').box(x - 0.07, y0 - 0.05, z - w / 2 - 0.04, x + 0.07, h + 0.05, z + w / 2 + 0.04, bev=0.02)
    if not m.far: m.use('alu').box(x - 0.08, h + 0.04, z - w / 2 - 0.05, x + 0.08, h + 0.09, z + w / 2 + 0.05, bev=0.01)
    m.sign(cell, (x - 0.078, (y0 + h) / 2, z), TO_DRIVER, w, h - y0, lit=True)
    m.sign(cell, (x + 0.078, (y0 + h) / 2, z), AWAY, w, h - y0, lit=True)


def aframe(m, cell='menu'):
    for s, rt in ((-1, TO_DRIVER), (1, AWAY)):
        lo, hi = Vector((s * 0.28, 0, 0)), Vector((s * 0.02, 1.05, 0))
        r = Vector(rt) * 0.32
        m.use('wood').poly([lo - r, lo + r, hi + r, hi - r], (s, 0.3, 0))
        m.use('wood', 0.7).poly([lo - r, lo + r, hi + r, hi - r], (-s, -0.3, 0))
        o = Vector((s * 0.008, 0.002, 0)); a, b = lo.lerp(hi, 0.18) + o, lo.lerp(hi, 0.94) + o; q = r * 0.86
        u0, v0, u1, v1 = uvr(cell)
        m.use('sign').poly([a - q, a + q, b + q, b - q], (s, 0.3, 0), uv=[(u0, v0), (u1, v0), (u1, v1), (u0, v1)])


# ---------------------------------------------------------------- signals

def head(m, x, y, z, yaw=0.0, lit='go', board_=True):
    """Three-aspect signal head looking along -x before `yaw`."""
    T = m.T.copy(); m.T = T @ Matrix.Translation((x, y, z)) @ Matrix.Rotation(yaw, 4, 'Y')
    m.use('black').box(-0.1, -0.5, -0.17, 0.12, 0.5, 0.17, bev=0.03)
    if board_:
        m.use('black').box(0.04, -0.66, -0.32, 0.07, 0.66, 0.32)
        m.use('white', 0.95, 0.25)
        for a, b, c, d in ((-0.64, -0.6, -0.3, 0.3), (0.6, 0.64, -0.3, 0.3), (-0.64, 0.64, -0.3, -0.26), (-0.64, 0.64, 0.26, 0.3)):
            m.poly([(0.035, a, c), (0.035, a, d), (0.035, b, d), (0.035, b, c)], (-1, 0, 0))
    m.fl = 0.0
    for i, (on, off) in enumerate((('stopr', 'dimr'), ('amber', 'dima'), ('go', 'dimg'))):
        yy = 0.32 - i * 0.32
        n = 12 if not m.far else 6
        m.use(on if on == lit else off).poly([(-0.108, yy + 0.12 * math.sin(2 * math.pi * k / n), 0.12 * math.cos(2 * math.pi * k / n)) for k in range(n)], (-1, 0, 0))
        if not m.far:
            m.use('black')
            for k in range(6):
                A, B = math.pi * k / 6 - 0.2, math.pi * (k + 1) / 6 - 0.2
                P = lambda t, xx: (xx, yy + 0.145 * math.sin(t + 0.2), 0.145 * math.cos(t + 0.2))
                m.poly([P(A, -0.1), P(B, -0.1), P(B, -0.3), P(A, -0.3)], (0, math.sin(A + 0.4), math.cos(A + 0.4)))
                m.poly([P(A, -0.1), P(B, -0.1), P(B, -0.3), P(A, -0.3)], (0, -math.sin(A + 0.4), -math.cos(A + 0.4)))
    m.T = T


def pedhead(m, y, yaw):
    T = m.T.copy(); m.T = T @ Matrix.Translation((0, y, 0)) @ Matrix.Rotation(yaw, 4, 'Y')
    m.use('black').box(-0.34, -0.36, -0.18, -0.1, 0.36, 0.18, bev=0.02)
    m.sign('ped', (-0.348, 0, 0), TO_DRIVER, 0.3, 0.62, lit=True)
    m.T = T


def flathead(m, x, y, z, lit='go'):
    """Horizontal three-aspect head on a mast arm, looking along -x."""
    m.use('black').box(x - 0.1, y - 0.18, z - 0.55, x + 0.12, y + 0.18, z + 0.55, bev=0.03)
    m.use('black').box(x + 0.04, y - 0.27, z - 0.68, x + 0.07, y + 0.27, z + 0.68)
    m.use('white', 0.95, 0.25)
    for a, b, c, d in ((-0.26, -0.22, -0.67, 0.67), (0.22, 0.26, -0.67, 0.67), (-0.26, 0.26, -0.67, -0.63), (-0.26, 0.26, 0.63, 0.67)):
        m.poly([(x + 0.035, y + a, z + c), (x + 0.035, y + a, z + d), (x + 0.035, y + b, z + d), (x + 0.035, y + b, z + c)], (-1, 0, 0))
    m.fl = 0.0
    n = 12 if not m.far else 6
    for i, (on, off) in enumerate((('stopr', 'dimr'), ('amber', 'dima'), ('go', 'dimg'))):
        zz = z + 0.35 - i * 0.35
        m.use(on if on == lit else off).poly([(x - 0.108, y + 0.13 * math.sin(2 * math.pi * k / n), zz + 0.13 * math.cos(2 * math.pi * k / n)) for k in range(n)], (-1, 0, 0))
        if not m.far: m.use('black').box(x - 0.3, y + 0.14, zz - 0.15, x - 0.1, y + 0.16, zz + 0.15)


def signal(m, side=1, arm=0.0, lit='go', plate=None, extra=None):
    """Signal column. `side` is +1 on the left of the road, where the arm reaches along +z."""
    H = 6.3 if arm else 4.0
    r = 0.14 if arm else 0.09
    mat = 'char' if arm else 'galv'
    m.use('concrete').lathe(0, 0, 0, [(r + 0.16, -0.3), (r + 0.14, 0.12), (r + 0.05, 0.15)], 10)
    m.use(mat).tube((0, 0.1, 0), (0, H, 0), r, r * 0.8, 12, cap=True)
    if not m.far:
        m.use(mat, 0.9).lathe(0, 0.12, 0, [(r + 0.08, 0), (r + 0.08, 0.04), (r + 0.02, 0.06), (r + 0.02, 0.5), (r, 0.55)], 12)
        m.use('dark').box(-r - 0.01, 0.7, -0.05, -r + 0.02, 1.0, 0.05)
    wrap(m, 'chev', 0, 0, r + 0.006, 1.4, 1.95, n=12, reps=3)
    head(m, -r - 0.16, 3.2, 0, 0, lit)
    if not m.far:
        m.use('dark')
        for y in (2.9, 3.5): m.box(-r - 0.06, y - 0.03, -0.04, 0, y + 0.03, 0.04)
    # pedestrian head looks across the road
    pedhead(m, 2.45, math.pi / 2 * side)
    if not m.far:
        m.use('yellow').box(-0.07, 1.05, side * r, 0.07, 1.3, side * (r + 0.08), bev=0.01)
        m.use('black').box(-0.03, 1.14, side * (r + 0.08), 0.03, 1.2, side * (r + 0.09))
    if plate: board(m, plate, 4.2, 1.3, 0.32, x=-r - 0.03, two=True)
    if plate and not arm: m.use(mat).tube((0, H, 0), (0, 4.35, 0), 0.04, n=6)
    if extra:
        m.use('dark').box(-0.03, 2.0, side * r, 0.03, 2.06, side * (r + 0.5))
        board(m, extra, 1.95, 0.7, 0.7, x=-0.05, z=side * (r + 0.5))
    if arm:
        pts = [(0, 5.2), (0.12, 5.6), (0.4, 5.95), (0.85, 6.15), (1.5, 6.22), (arm, 6.3)]
        m.use(mat)
        for i, ((a, ya), (b, yb)) in enumerate(zip(pts, pts[1:])):
            m.tube((0, ya, side * a), (0, yb, side * b), 0.11 - i * 0.01, 0.1 - i * 0.01, 10)
        if not m.far: m.tube((0, 4.7, 0), (0, 6.18, side * 1.9), 0.035, n=6)
        z = side * (arm - 0.75)
        m.use('dark').box(-0.04, 6.2, z - 0.05, 0.04, 6.4, z + 0.05)
        flathead(m, -0.2, 6.28, z, lit)
        # swan neck and lantern above the column, as on the heritage columns of South Bridge Road
        neck = [(0, H), (0.05, H + 0.7), (0.3, H + 1.25), (0.8, H + 1.5), (1.3, H + 1.45), (1.6, H + 1.2)]
        m.use(mat)
        for (a, ya), (b, yb) in zip(neck, neck[1:]): m.tube((0, ya, side * a), (0, yb, side * b), 0.045, n=6)
        zz = side * 1.6
        m.use('dark').lathe(0, H + 0.95, zz, [(0.0, 0), (0.26, 0.0), (0.06, 0.28)], 10)
        m.use('lamp').lathe(0, H + 0.5, zz, [(0.1, 0), (0.2, 0.45)], 10)
        m.use('dark').lathe(0, H + 0.44, zz, [(0, 0), (0.12, 0.02), (0.12, 0.07)], 8)


# ---------------------------------------------------------------- planting

def basis(n, roll=0.0):
    n = n.normalized(); r = UPV.cross(n)
    r = r.normalized() if r.length > 1e-3 else Vector((1, 0, 0))
    u = n.cross(r); c, s = math.cos(roll), math.sin(roll)
    return r * c + u * s, u * c - r * s


def shrub(m, c, r, h, cells, tint='card', n=12):
    R = m.r; c = Vector(c); mid = c + Vector((0, h * 0.45, 0))
    nrm = lambda p: (p - mid) + Vector((0, 0.3, 0))
    ao = lambda p: clamp(0.3 + 0.8 * (p.y - c.y) / h)
    for i in range(n if not m.far else 5):
        a = i * 2.4 + R.uniform(0, 1); e = R.uniform(-0.1, 1.3); ce = math.cos(e)
        d = Vector((math.cos(a) * ce, math.sin(e), math.sin(a) * ce))
        p = mid + Vector((d.x * r * 0.55, d.y * h * 0.4, d.z * r * 0.55))
        rt, up = basis(d + Vector((R.uniform(-0.6, 0.6), 0.3, R.uniform(-0.6, 0.6))), R.uniform(-0.5, 0.5))
        k = R.choice(cells); s = max(0.45, r * 1.3) * R.uniform(0.85, 1.15) * (1.4 if m.far else 1)
        m.use(tint, R.uniform(0.85, 1.12)).card(k, p, rt, up, s * ASPECT[k], s, nrm, ao)


def potted(m, kind=0, x=0.0, z=0.0):
    m.r = random.Random(11 + kind)
    if kind == 0:
        m.use('pot').box(x - 0.26, -0.1, z - 0.26, x + 0.26, 0.5, z + 0.26, 'bt', bev=0.02)
        m.use('pot', 1.2).box(x - 0.29, 0.48, z - 0.29, x + 0.29, 0.55, z + 0.29, bev=0.01)
        m.use('soil').poly([(x - 0.25, 0.555, z - 0.25), (x + 0.25, 0.555, z - 0.25), (x + 0.25, 0.555, z + 0.25), (x - 0.25, 0.555, z + 0.25)], (0, 1, 0))
        m.use('leaf').lathe(x, 0.55, z, [(0.15, 0), (0.25, 0.3), (0.15, 0.6), (0, 0.7)], 8)
        shrub(m, (x, 0.6, z), 0.45, 0.95, [5, 1, 4, 15], 'cardf', 16)
    elif kind == 1:
        m.use('clay').lathe(x, 0, z, [(0.2, -0.1), (0.3, 0.45), (0.33, 0.46), (0.33, 0.55), (0.28, 0.55), (0.28, 0.5)], 14)
        m.use('soil').lathe(x, 0, z, [(0.28, 0.5), (0, 0.5)], 10)
        shrub(m, (x, 0.5, z), 0.4, 0.6, [15, 12, 10], 'card', 12)
    else:
        m.use('glaze').lathe(x, 0, z, [(0.18, -0.1), (0.3, 0.2), (0.32, 0.4), (0.27, 0.55), (0.29, 0.6), (0.24, 0.6)], 14)
        m.use('soil').lathe(x, 0, z, [(0.25, 0.57), (0, 0.57)], 10)
        c = Vector((x, 0.55, z))
        for i in range(6 if not m.far else 3):
            a = i * 1.05; rt = Vector((math.cos(a), 0, math.sin(a)))
            m.use('cardf', m.r.uniform(0.9, 1.1)).card(m.r.choice([6, 7, 14]), c, rt, UPV, 1.0, 0.9, lambda p: (p - c) + Vector((0, 0.5, 0)), lambda p: clamp(0.4 + (p.y - 0.5)), base=True)


def cover(m, x0, x1, z0, z1, y, seed, tall=0.6, kind='mixed'):
    """Low mixed cover over a strip."""
    R = random.Random(seed); m.r = R; far = m.far; ph = R.uniform(0, 6)
    W = z1 - z0
    nrm = lambda p: Vector((0, 1, ((p.z - z0) / W - 0.5) * 1.6))
    ao = lambda p: clamp(0.35 + (p.y - y + 0.1) * 1.6, 0.3, 1)
    rows = max(2, round(W / (0.9 if far else 0.4))); step = 0.8 if far else 0.34
    for j in range(rows):
        x = x0 + R.uniform(0, step)
        while x < x1:
            t = (j + R.uniform(0.25, 0.75)) / rows; z = z0 + t * W
            drift = math.sin(x * 0.7 + ph + j * 0.8) + 0.5 * math.sin(x * 1.5 + ph * 2)
            swell = 1 + 0.12 * math.sin(x * 0.9 + ph + j)
            a = R.uniform(-1.3, 1.3)
            if kind == 'mixed' and (t < 0.45 + 0.2 * drift or drift > 0.9):
                k = R.choice([8, 9, 8, 9, 7]); h = R.uniform(0.62, 0.78) * swell * tall * (1.1 if far else 1)
                m.use('cardw' if drift > 0.1 else 'cardd' if drift < -0.8 else 'card', R.uniform(0.88, 1.15))
                m.card(k, (x, y - 0.1, z), (math.cos(a), 0, math.sin(a)), Vector((R.uniform(-0.15, 0.15), 1, (t - 0.5) * 0.7)).normalized(), h / tall * ASPECT[k] * (1.4 if far else 1.1), h, nrm, ao, base=True)
            else:
                k = R.choice([11, 13, 11, 10] if kind == 'gold' else [15, 12, 10] if drift > 0.4 else [11, 13, 10])
                s = R.uniform(0.5, 0.65) * swell * (0.5 + 0.5 * tall) * (1.4 if far else 1)
                c = (x, y + 0.3 * tall * swell, z)
                m.use('cardg' if kind == 'gold' or k == 13 else 'card', R.uniform(0.85, 1.12))
                for q in ((0,) if far else (0, 1.57)):
                    m.card(k, c, (math.cos(a + q), 0, math.sin(a + q)), Vector((R.uniform(-0.3, 0.3), 1, (t - 0.5) * 0.7 + R.uniform(-0.3, 0.3))).normalized(), s * ASPECT[k], s, nrm, ao)
            x += step * R.uniform(0.8, 1.2)


def apron(m, L=6.0, W=1.2):
    """Paving carried across the verge at a driveway."""
    floor(m, 'slab', 0, L, 0, W, 0.0, 0.0, 1.5)


def bedrun(m, L=6.0, W=1.0, seed=3, kind='mixed', H=0.3, tall=0.7):
    """Tiled run of a low walled bed."""
    t = 0.14
    for z0 in (0, W - t):
        n = 4 if not m.far else 1
        for i in range(n):
            a, b = L * i / n, L * (i + 1) / n
            m.use('wall', m.r.uniform(0.9, 1.06)).prism([(z0, -0.2), (z0, H - 0.03), (z0 + 0.03, H), (z0 + t - 0.03, H), (z0 + t, H - 0.03), (z0 + t, -0.2)], a + 0.006, b - 0.006, caps=False, closed=False, step=9)
    m.use('leaf').sheet(6 if not m.far else 2, 3 if not m.far else 1, lambda u, v: (u * L, H - 0.08 + 0.08 * math.sin(math.pi * v), t + v * (W - 2 * t)))
    cover(m, 0.0, L, t + 0.05, W - t - 0.05, H - 0.06, seed, tall, kind)


def bedcap(m, W=1.0, H=0.3):
    """End wall of a bed that lies toward +x."""
    m.use('wall').box(-0.07, -0.2, 0, 0.07, H, W, 'b', bev=0.02)
    m.use('stone').lathe(0, 0, W - 0.1, [(0.2, -0.2), (0.2, H + 0.18), (0.17, H + 0.22), (0, H + 0.23)], 12)


# ---------------------------------------------------------------- cafe seating

def bistro(m, x=0.0, z=0.0):
    """Round marble cafe table with two rattan chairs either side along x."""
    m.use('marble', 1, 0.12).lathe(x, 0.72, z, [(0, 0), (0.32, 0), (0.33, 0.02), (0.32, 0.04), (0, 0.04)], 14)
    m.use('char', 1, 0).lathe(x, 0, z, [(0.2, -0.05), (0.2, 0.02), (0.04, 0.08), (0.03, 0.72)], 8)
    if not m.far:
        m.use('bulb').lathe(x, 0.76, z, [(0.04, 0), (0.045, 0.1), (0, 0.1)], 6)
        m.use('white').lathe(x + 0.15, 0.76, z + 0.08, [(0.03, 0), (0.04, 0.08), (0, 0.08)], 6)
    for s in (-1, 1):
        c = x + s * 0.62
        m.use('rattan', 1, 0.1).box(c - 0.2, 0.42, z - 0.2, c + 0.2, 0.47, z + 0.2, bev=0.01)
        m.use('rattan', 0.9).box(c + s * 0.18, 0.55, z - 0.2, c + s * 0.23, 0.88, z + 0.2)
        m.use('char', 1, 0)
        for dx in (-0.17, 0.17):
            for dz in (-0.17, 0.17): m.tube((c + dx * 1.15, -0.05, z + dz * 1.15), (c + dx, 0.9 if dx * s > 0 else 0.44, z + dz), 0.018, n=5)


def turned(m, x, z, yaw, fn):
    T = m.T.copy(); m.T = T @ Matrix.Translation((x, 0, z)) @ Matrix.Rotation(yaw, 4, 'Y')
    fn(); m.T = T


# ---------------------------------------------------------------- bus stop 05189

def stop05189(m, open_=False):
    """Slim cantilever shelter before Nos. 261-265. Origin on the front of the row at the party wall of
    No. 263; z runs out toward the road, where the kerb lies at 1.5."""
    x0, x1, zb, zf, H = -1.7, 6.9, 0.3, 1.5, 2.7
    # piers of the row, for occlusion only
    for a, b in ((-1.15, 0.4), (4.56, 5.56)): m.occ.append([(a, 0, 0.1), (b, 0, 0.1), (b, 3.2, 0.1), (a, 3.2, 0.1)])
    m.occ.append([(-2, 3.2, -2.5), (7, 3.2, -2.5), (7, 3.2, 0), (-2, 3.2, 0)])
    lift = lambda p: 0.5 * clamp(1 - max(0, x0 - p.x, p.x - x1) / 1.2) * clamp(1.25 - abs(p.z - 0.6) / 1.6)
    floor(m, 'brick', x0 - 1.2, x1 + 1.2, -0.9, 1.3, 0.015, lift, 0.6)
    # roof: opal bays in a charcoal steel frame
    n = 6; P = (x1 - x0) / n
    Y = lambda z: H + 0.1 * (z - zb) / (zf - zb)
    m.use('char', 1, 0.1).box(x0 - 0.04, Y(zf) - 0.1, zf - 0.08, x1 + 0.04, Y(zf) + 0.1, zf + 0.02, bev=0.015, step=1)
    m.use('char2', 1, 0.15).box(x0 - 0.05, Y(zf) + 0.1, zf - 0.1, x1 + 0.05, Y(zf) + 0.13, zf + 0.04)
    m.use('char', 1, 0.1).box(x0, H - 0.2, zb - 0.1, x1, H + 0.05, zb + 0.08, step=1)
    for x in (x0, x1):
        m.use('char').beam((x, Y(zb - 0.12) - 0.04, zb - 0.12), (x, Y(zf) - 0.02, zf), 0.09, 0.18, (1, 0, 0))
    for i in range(n):
        a, b = x0 + i * P, x0 + (i + 1) * P
        m.use('opal', 0.95 + 0.03 * (i % 3), lambda p: 0.95 - 0.25 * abs(p.z - 0.9))
        m.grid((a, Y(zb) + 0.02, zb), (b, Y(zb) + 0.02, zb), (b, Y(zf) + 0.02, zf), (a, Y(zf) + 0.02, zf), (0, -1, 0), 0.7)
        m.use('roof', 1, 0).poly([(a, Y(zb) + 0.07, zb), (b, Y(zb) + 0.07, zb), (b, Y(zf) + 0.07, zf), (a, Y(zf) + 0.07, zf)], (0, 1, 0))
        if i: m.use('char').beam((a, Y(zb) - 0.05, zb), (a, Y(zf) - 0.05, zf), 0.07, 0.14, (1, 0, 0))
    # light strip behind the front fascia
    m.use('lampc').box(x0 + 0.15, Y(zf) - 0.1, zf - 0.2, x1 - 0.15, Y(zf) - 0.06, zf - 0.1, 't')
    # columns with cantilever arms and knee braces
    for x in (x0 + 0.45, 1.2, 4.05, x1 - 0.45):
        m.fl = 0.2
        sqpost(m, x, zb, H, 0.06, 'char')
        m.use('char').beam((x, H - 0.16, zb), (x, Y(zf) - 0.12, zf - 0.05), 0.09, 0.14, (1, 0, 0))
        if not m.far:
            m.tube((x, H - 0.65, zb), (x, H - 0.16, zb + 0.6), 0.03, n=6)
            m.use('steel').box(x - 0.075, H - 0.72, zb - 0.075, x + 0.075, H - 0.58, zb + 0.075, 'bt')
        m.fl = 0.0
    for x in (0.0, 2.6, 5.2):
        m.use('char').box(x - 0.6, H - 0.05, 0.8, x + 0.6, H + 0.06, 0.96, 't')
        m.use('lampc').box(x - 0.55, H - 0.07, 0.83, x + 0.55, H - 0.05, 0.93, 't')
        for d in (-0.4, 0.4): m.lamp((x + d, H - 0.3, 0.85), 1.0, 3.6)
    # cases at both ends, turned a little up the street, and a bench between
    turned(m, x0 + 1.3, 0.4, -0.5, lambda: case(m, 'infoA', 0, 0, 1.0, 0.8, 1.2, 1, True, True, 'char'))
    turned(m, 5.45, 0.4, -0.5, lambda: case(m, 'infoC', 0, 0, 1.0, 0.8, 1.2, 1, True, True, 'char'))
    m.fl = 0.3
    bench(m, 1.45, 3.8, zb + 0.05, 1)
    m.use('steel').tube((1.2, 0.9, zb - 0.15), (4.05, 0.9, zb - 0.15), 0.028, n=6)
    for x in (1.5, 3.75): m.tube((x, 0.4, zb - 0.15), (x, 0.9, zb - 0.15), 0.022, n=6)
    m.fl = 0.0
    # arrivals display hung across the near end
    m.use('dark').box(x0 + 2.3, H - 0.48, 0.5, x0 + 2.38, H - 0.06, 1.3)
    m.sign('arrive', (x0 + 2.292, H - 0.27, 0.9), TO_DRIVER, 0.76, 0.38, lit=True)
    totem(m, 'stopA', x1 + 0.8, 0.45, 3.8, 0.56)
    roundbin(m, 'blue', x1 + 1.5, 0.3)
    if open_:
        for x in (-1.3, 1.6, 4.4, 7.0, 9.3): bollard(m, x, 0.98 - 0.02 * x)


# ---------------------------------------------------------------- bus stop 03071

def stop03071(m, open_=False):
    """Deep box canopy on slim dark columns before 80 Robinson Road. x from s 1964, z = -e (metres
    outside the kerb, negative)."""
    L, zf, zb, H0, H1 = 18.0, -1.3, -4.9, 2.9, 3.36
    lift = lambda p: 0.8 * clamp(1 - max(0, -p.x, p.x - L) / 1.5) * clamp(1.3 - abs(p.z + 3.0) / 2.8)
    floor(m, 'slab', -1.5, L + 1.5, -6.2, -0.25, 0.012, lift, 0.8)
    m.use('tactile', 1, 0.5).poly([(14.5, 0.02, -1.3), (16.3, 0.02, -1.3), (16.3, 0.02, -0.7), (14.5, 0.02, -0.7)], (0, 1, 0)); m.fl = 0
    n = 12; P = L / n
    for i in range(n if not m.far else 1):
        a, b = (i * P + 0.008, (i + 1) * P - 0.008) if not m.far else (0, L)
        m.use('clad', 0.97 + ((i * 7) % 5) * 0.015, 0.32)
        m.prism([(zf - 0.14, H0), (zf, H0 + 0.14), (zf, H1 - 0.04), (zf - 0.04, H1), (zb + 0.04, H1), (zb, H1 - 0.04), (zb, H0 + 0.1), (zb + 0.1, H0)], a, b, caps=False, step=4)
    m.fl = 0.0
    if not m.far: m.use('dark').box(0.02, H0 + 0.15, zb + 0.02, L - 0.02, H1 - 0.03, zf - 0.02, 'tblr', step=8)
    m.use('clad', 1, 0.35)
    for x, s in ((0, -1), (L, 1)): m.poly([(x, H0, zf - 0.14), (x, H0 + 0.14, zf), (x, H1, zf), (x, H1, zb), (x, H0, zb + 0.1)], (s, 0, 0))
    m.fl = 0.0
    m.use('roof').poly([(0.1, H1 + 0.01, zb + 0.1), (L - 0.1, H1 + 0.01, zb + 0.1), (L - 0.1, H1 + 0.01, zf - 0.1), (0.1, H1 + 0.01, zf - 0.1)], (0, 1, 0))
    m.sign('nameB', (-0.012, (H0 + H1) / 2 + 0.05, -3.1), TO_DRIVER, 2.8, 0.24, lit=True)
    m.sign('nameB', (L + 0.012, (H0 + H1) / 2 + 0.05, -3.1), AWAY, 2.8, 0.24, lit=True)
    m.sign('nameB', (12.0, (H0 + H1) / 2 + 0.05, zf + 0.012), TO_PZ, 3.0, 0.24, lit=True)
    # soffit in bays with recessed downlights and a strip along the front
    for i in range(n if not m.far else 1):
        a, b = (i * P, (i + 1) * P) if not m.far else (0, L)
        m.use('soffit', 0.97 + 0.03 * (i % 2), lambda p: 1.15 - 0.15 * abs(p.z + 2.8))
        m.grid((a, H0 + 0.03, zb + 0.1), (b, H0 + 0.03, zb + 0.1), (b, H0 + 0.03, zf - 0.14), (a, H0 + 0.03, zf - 0.14), (0, -1, 0), 0.8)
        m.fl = 0.0
        if i and not m.far: m.use('soffit2').box(a - 0.02, H0 + 0.01, zb + 0.1, a + 0.02, H0 + 0.03, zf - 0.14, 'tfk')
    m.use('lampc').box(0.3, H0 - 0.03, zf - 0.36, L - 0.3, H0 + 0.03, zf - 0.22, 't')
    for i in range(n):
        x = (i + 0.5) * P
        if not (m.far and i % 2): m.use('lampc').box(x - 0.3, H0 + 0.0, -3.9, x + 0.3, H0 + 0.03, -3.75, 't')
        if i % 2 == 0: m.lamp((x + 0.75, H0 - 0.3, -3.0), 1.0, 4.2)
    # columns
    under = lambda p: 0.25 + 0.35 * clamp(p.y / 3)
    m.fl = under
    cols = [1.2 + i * 2.6 for i in range(7)]
    for i, x in enumerate(cols):
        for z in (-4.45, -1.9):
            if z > -3 and i in (2, 5): continue
            post(m, x, z, H0 + 0.05, 0.07, 'iron')
    m.use('iron').box(1.2, H0 - 0.1, -4.5, L - 1.2, H0 + 0.03, -4.4, 't', step=4)
    m.use('iron').box(1.2, H0 - 0.08, -1.94, L - 1.2, H0 + 0.03, -1.86, 't', step=4)
    for c in (3.8, 9.0, 14.2): bench(m, c - 1.2, c + 1.2, -4.0, 1)
    rail(m, 1.2, 11.6, -4.45, 0.95, 2.6, True, 'steel')
    m.fl = 0.0
    case(m, 'infoB', 6.4, -4.45, 1.1, 1.0, 1.45, 1, True, False, 'dark')
    case(m, 'poster2', 11.6, -4.45, 1.1, 1.0, 1.45, 1, True, False, 'dark')
    endcase(m, 'poster', L - 0.5, -3.0, 0.6, 1.15, 1.72, 'poster2')
    endcase(m, 'infoB', 0.6, -3.3, 0.9, 1.0, 1.5)
    # arrivals displays
    for x in (2.6, 12.4):
        m.use('dark').box(x - 0.05, H0 - 0.64, -3.3, x + 0.05, H0 - 0.1, -2.2, bev=0.01)
        for z in (-3.15, -2.35): m.box(x - 0.02, H0 - 0.1, z - 0.02, x + 0.02, H0 + 0.03, z + 0.02, 'bt')
        m.sign('arrive2', (x - 0.058, H0 - 0.37, -2.75), TO_DRIVER, 1.02, 0.5, lit=True)
    # bollards along the kerb and the stop pole
    if open_:
        for i in range(8): bollard(m, 0.3 + i * 2.5, -0.5)
        m.fl = 0.3; rail(m, 0.3, 17.8, -1.15, 0.95, 2.5, True, 'steel', 0.032); m.fl = 0.0
    else:
        for x in (0.5, 3.5, 6.5, 9.0, 12.5, 15.0, 17.6): bollard(m, x, -0.8)
    totem(m, 'stopB', L + 1.2, -1.05, 4.0, 0.62)
    roundbin(m, 'teal', L + 0.5, -2.3); roundbin(m, 'blue', -0.8, -2.2)


# ---------------------------------------------------------------- taxi stand D16

def taxi(m):
    """Fittings of taxi stand D16 under the canopy of the temple wing. x runs from the upstream end of the
    wing, z into the wall (the road lies toward -z)."""
    c0, c1 = 8.9, 17.9
    m.occ.append([(0, 0, 0), (28, 0, 0), (28, 3, 0), (0, 3, 0)])
    m.occ.append([(c0, 2.75, 0), (c1, 2.75, 0), (c1, 2.75, -1.3), (c0, 2.75, -1.3)])
    lift = lambda p: 0.45 * clamp(1 - max(0, c0 - p.x, p.x - c1) / 1.2) * clamp(1.2 - abs(p.z + 0.7) / 1.5)
    floor(m, 'brick', c0 - 1.2, c1 + 1.2, -1.85, -0.05, 0.015, lift, 0.7)
    # framed fascia wrapped around the plain canopy
    m.use('frame', 1, 0.1).box(c0 - 0.08, 2.33, -1.52, c1 + 0.08, 2.62, -1.4, bev=0.015, step=1.5)
    m.use('dark', 1, 0).box(c0 - 0.08, 2.6, -1.53, c1 + 0.08, 2.66, -1.38)
    for x, s in ((c0 - 0.08, -1), (c1 + 0.08, 1)):
        m.use('frame').poly([(x, 2.33, 0), (x, 2.33, -1.52), (x, 2.66, -1.52), (x, 2.95, 0)], (s, 0, 0))
    m.sign('taxiend', (c0 - 0.09, 2.52, -0.75), TO_DRIVER, 1.3, 0.24, lit=True)
    m.use('soffit', 1, 1.0).grid((c0, 2.42, -1.4), (c1, 2.42, -1.4), (c1, 2.7, -0.05), (c0, 2.7, -0.05), (0, -1, 0), 0.9)
    m.fl = 0.0
    for i in range(4):
        x = c0 + 1.2 + i * 2.2
        m.use('lamp').box(x - 0.5, 2.5, -0.8, x + 0.5, 2.56, -0.68, 't')
        m.lamp((x, 2.2, -0.8), 0.9, 3.4)
    m.fl = 0.2
    for x in (c0 + 0.2, (c0 + c1) / 2, c1 - 0.2): sqpost(m, x, -1.3, 2.5, 0.05)
    # queue rails, leaving the head of the queue open
    rail(m, c0 + 0.2, c1 - 2.4, -1.3, 0.95, 2.1)
    rail(m, 18.9, 25.9, -1.0, 1.0, 1.75)
    bench(m, c0 + 1.0, c0 + 3.6, -0.4, -1)
    m.fl = 0.0
    case(m, 'infoC', c0 + 5.2, -0.12, 1.0, 0.8, 1.2, -1, legs=False)
    case(m, 'map', c0 + 7.0, -0.12, 1.3, 1.5, 0.75, -1, legs=False)
    # queue sign at the head
    pole(m, 3.2, c1 + 0.6, -1.3, 0.045); board(m, 'queue', 2.65, 0.75, 1.0, c1 + 0.54, -1.3, lit=True, two=True)
    # stand sign upstream
    pole(m, 3.8, 1.6, -1.5, 0.05); board(m, 'taxi', 3.25, 1.05, 1.05, 1.53, -1.5, lit=True, two=True)
    # red light camera board on two poles
    for z in (-1.55, -0.85): pole(m, 3.6, 26.6, z, 0.045)
    board(m, 'camera', 3.1, 1.0, 1.0, 26.54, -1.2)


# ---------------------------------------------------------------- festival dressing

def blossom(m, c, r, mat, inner, face=-1, n=8, lit=0.6):
    """Layered cloth flower facing along x."""
    c = Vector(c)
    for layer, (k, col, off, cnt) in enumerate(((1.0, mat, 0.0, n), (0.68, inner, 0.1, max(5, n - 2)))):
        if m.far and layer: break
        cnt = cnt if not m.far else 6
        for i in range(cnt):
            a = 2 * math.pi * (i + 0.5 * layer) / cnt; w = math.pi / cnt * 1.05
            P = lambda rr, t, o: c + Vector((face * (o + off) * r, math.sin(t) * rr * r * k, math.cos(t) * rr * r * k))
            m.use(col, 0.9 + 0.15 * (i % 2), lit)
            m.poly([P(0.15, a, 0.0), P(0.6, a - w, 0.12), P(0.95, a - w * 0.5, 0.2), P(1.0, a, 0.22)], (face, 0, 0))
            m.use(col, 1.1 - 0.1 * (i % 2), lit)
            m.poly([P(0.15, a, 0.0), P(1.0, a, 0.22), P(0.95, a + w * 0.5, 0.2), P(0.6, a + w, 0.12)], (face, 0, 0))
    m.use('gilt', 1, lit * 1.2)
    k = 8 if not m.far else 5
    ring = [c + Vector((face * 0.12 * r, math.sin(2 * math.pi * i / k) * r * 0.3, math.cos(2 * math.pi * i / k) * r * 0.3)) for i in range(k)]
    tip = c + Vector((face * 0.4 * r, 0, 0))
    for i in range(k): m.poly([ring[i], ring[(i + 1) % k], tip], (face, 0, 0))
    m.fl = 0.0


def arch(m, S=17.4):
    """Seasonal festival arch across South Bridge Road: draped red columns and beam on grey ballast
    plinths, three rosettes, blossoms along the crest and box lanterns beneath. z runs from the left
    column to the right one."""
    H, D, W = 6.0, 1.5, 0.42
    glow = lambda p: 0.55 - 0.04 * max(0, p.y - 2)
    for z in (0, S):
        m.use('ballast', 1.1, 0.12).box(-0.62, -0.3, z - 0.62, 0.62, 1.3, z + 0.62, 'b', bev=0.04)
        m.use('ballast', 0.95, 0.15).box(-0.5, 1.3, z - 0.5, 0.5, 2.0, z + 0.5, 'b', bev=0.03)
        if not m.far:
            for i in range(6):
                m.use('yellow' if i % 2 else 'black', 1, 0.15).box(-0.63, 0.02, z - 0.6 + i * 0.2, -0.62, 0.14, z - 0.4 + i * 0.2, 'r')
        m.use('silk2', 1, glow).box(-W, 2.0, z - W, W, H + D, z + W, 'b', step=1.2)
        # vertical folds
        k = 6 if not m.far else 3
        for i in range(k):
            o = -W + (i + 0.5) * 2 * W / k; hw = W / k
            for (nx, nz) in ((-1, 0), (1, 0), (0, 1 if z == 0 else -1)):
                if m.far and nx > 0: continue
                tx, tz = nz, nx
                base = Vector((nx * W + tx * o, 0, z + nz * W + tz * o))
                t = Vector((tx, 0, tz)) * hw; nn = Vector((nx, 0, nz)) * 0.09
                for sgn, col in ((-1, 'silk'), (1, 'silk3' if i % 3 == 1 else 'silk')):
                    m.use(col, 1.1 if sgn < 0 else 0.85, glow)
                    a, b = base + t * sgn, base + nn
                    m.poly([a + UPV * 2.0, b + UPV * 2.0, b + UPV * (H + D), a + UPV * (H + D)], nn + t * sgn)
        m.fl = 0.0
    # beam: swags sagging between the three rosettes
    half = S / 2
    ph = lambda z: clamp((z % half) / half) if z < S else 0.0
    sag = lambda z: math.sin(math.pi * ph(z))
    top = lambda z: H + D + 0.1 - 0.35 * sag(z) + 0.5 * math.exp(-((z - half) / 1.8) ** 2)
    bot = lambda z: H + 0.15 - 0.3 * sag(z)
    n = 32 if not m.far else 12
    zs = [-W + (S + 2 * W) * i / n for i in range(n + 1)]
    folds = 6 if not m.far else 2
    for a, b in zip(zs, zs[1:]):
        for s in (-1, 1):
            for k in range(folds):
                f0, f1 = k / folds, (k + 1) / folds
                ya = lambda z, f: bot(z) + (top(z) - bot(z)) * f
                bulge = lambda f: s * (0.32 + 0.1 * math.sin(math.pi * f))
                col = ('silk2', 'silk', 'silk3')[k % 3] if not m.far else 'silk'
                m.use(col, 1.05, 0.5)
                fm = (f0 + f1) / 2
                if m.far:
                    m.poly([(s * 0.32, ya(a, f0), a), (s * 0.32, ya(b, f0), b), (s * 0.32, ya(b, f1), b), (s * 0.32, ya(a, f1), a)], (s, 0, 0))
                else:
                    m.poly([(bulge(f0), ya(a, f0), a), (bulge(f0), ya(b, f0), b), (bulge(fm) + s * 0.07, ya(b, fm), b), (bulge(fm) + s * 0.07, ya(a, fm), a)], (s, -0.5, 0))
                    m.use(col, 0.8, 0.35)
                    m.poly([(bulge(fm) + s * 0.07, ya(a, fm), a), (bulge(fm) + s * 0.07, ya(b, fm), b), (bulge(f1), ya(b, f1), b), (bulge(f1), ya(a, f1), a)], (s, 0.5, 0))
        m.use('silk2', 1, 0.45).poly([(-0.32, bot(a), a), (-0.32, bot(b), b), (0.32, bot(b), b), (0.32, bot(a), a)], (0, -1, 0))
        m.use('silk2', 1, 0).poly([(-0.32, top(a), a), (-0.32, top(b), b), (0.32, top(b), b), (0.32, top(a), a)], (0, 1, 0))
        for s in (-1, 1):
            m.use('gilt', 1, 0.9).poly([(s * 0.36, bot(a) - 0.04, a), (s * 0.36, bot(b) - 0.04, b), (s * 0.36, bot(b) + 0.08, b), (s * 0.36, bot(a) + 0.08, a)], (s, 0, 0))
    m.fl = 0.0
    if not m.far:
        for i in range(1, 44):
            z = S * i / 44
            m.use('bulb').box(-0.4, bot(z) - 0.02, z - 0.04, -0.36, bot(z) + 0.06, z + 0.04, 'r')
    # rosettes
    for z, r, y in ((0, 1.0, H + 0.85), (S, 1.0, H + 0.85), (half, 1.45, H + 1.05)):
        for s in (-1, 1):
            m.use('silk2', 1, 0.6).tube((s * 0.3, y, z), (s * 0.52, y, z), r * 0.92, n=20)
            m.fl = 0.0
            m.disc('rosette' if r < 1.2 else 'crest', (s * 0.53, y, z), TO_DRIVER if s < 0 else AWAY, r * 0.92, 24 if not m.far else 12, lit=True)
            blossom(m, (s * 0.5, y, z), r * 1.05, 'silk3', 'silk', s, 14, 0.55)
    # blossoms along the crest
    R = random.Random(5)
    for side in (0, 1):
        for i in range(7):
            t = 0.2 + i * 0.1
            z = side * half + t * half
            env = math.sin(math.pi * (t - 0.12) / 0.76)
            r = 0.42 + 0.3 * env + R.uniform(-0.05, 0.1)
            y = top(z) + 0.15 + 0.45 * env * (0.6 + 0.4 * (i % 2))
            col, inn = (('pink', 'pink2'), ('cream', 'gilt'), ('pink2', 'pink'), ('gilt', 'cream'))[(i + side) % 4]
            m.use('jade', 1, 0.35).box(-0.15, top(z) - 0.2, z - 0.45, 0.15, y, z + 0.45, 'b')
            blossom(m, (-0.2, y, z), r, col, inn, -1, 7, 0.5)
            if not m.far: blossom(m, (0.2, y, z), r, col, inn, 1, 7, 0.5)
    # box lanterns beneath the beam
    for i in range(10):
        z = 1.6 + i * (S - 3.2) / 9
        y = bot(z)
        m.use('dark').tube((0, y, z), (0, y - 0.2, z), 0.015, n=4)
        m.use('gloww').box(-0.16, y - 0.6, z - 0.16, 0.16, y - 0.22, z + 0.16)
        m.use('silk', 1, 0.8).box(-0.18, y - 0.24, z - 0.18, 0.18, y - 0.18, z + 0.18)
        m.box(-0.18, y - 0.64, z - 0.18, 0.18, y - 0.58, z + 0.18)
        m.fl = 0.0
        if not m.far: m.use('glowr').box(-0.165, y - 0.48, z - 0.07, -0.16, y - 0.34, z + 0.07, 'r')


MODELS = {
    'stop05189': (lambda m: stop05189(m), 0, False, True),
    'stop05189o': (lambda m: stop05189(m, True), 0, False, True),
    'stop03071': (lambda m: stop03071(m), 0, False, True),
    'stop03071o': (lambda m: stop03071(m, True), 0, False, True),
    'bistro': (lambda m: bistro(m), 0, False, True),
    'mrt': (lambda m: (pole(m, 3.0, 0.06, 0, 0.045), board(m, 'mrt', 2.7, 1.0, 0.5)), 0, False, True),
    'sigT': (lambda m: signal(m, 1, 0, 'go', 'st7', 'timing'), 0, False, True),
    'sigTR': (lambda m: signal(m, -1, 0, 'go', None, 'timing'), 0, False, True),
    'taxi': (taxi, 0, False, True),
    'arch': (lambda m: arch(m), 0, False, True),
    'bollard': (lambda m: bollard(m), 0, False, True),
    'granite': (granite, 0, False, True),
    'bandpost': (bandpost, 0, False, True),
    'cones': (cones, 0, False, True),
    'bin': (lambda m: roundbin(m), 0, False, True),
    'binb': (lambda m: roundbin(m, 'blue'), 0, False, True),
    'bint': (lambda m: roundbin(m, 'teal'), 0, False, True),
    'wheelie': (lambda m: wheelie(m), 0, False, True),
    'wheelies': (wheelies, 0, False, True),
    'hydrant': (hydrant, 0, False, True),
    'cabinet': (lambda m: cabinet(m), 0, False, True),
    'cabinets': (cabinets, 0, False, True),
    'noped': (noped, 0, False, True),
    'noentry': (lambda m: noentry(m), 0, False, True),
    'noentry3': (lambda m: noentry(m, 'st3'), 0, False, True),
    'noentry4': (lambda m: noentry(m, 'st4'), 0, False, True),
    'noentry6': (lambda m: noentry(m, 'st6'), 0, False, True),
    'turnright': (turnright, 0, False, True),
    'stopsign': (stopsign, 0, False, True),
    'oneway': (oneway, 0, False, True),
    'lane': (lanesign, 0, False, True),
    'scramble': (scramble, 0, False, True),
    'timing': (lambda m: bigsign(m, 'timing', 0.9, 0.9, 2.9), 0, False, True),
    'poi': (lambda m: bigsign(m, 'poi', 1.0, 1.0, 2.9), 0, False, True),
    'sigL': (lambda m: signal(m, 1), 0, False, True),
    'sigR': (lambda m: signal(m, -1), 0, False, True),
    'sigL7': (lambda m: signal(m, 1, 0, 'go', 'st7'), 0, False, True),
    'sigLr': (lambda m: signal(m, 1, 0, 'stopr'), 0, False, True),
    'armL': (lambda m: signal(m, 1, 5.0), 0, False, True),
    'sigR0': (lambda m: signal(m, -1, 0, 'go', 'st0'), 0, False, True),
    'menu': (lambda m: aframe(m), 0, False, True),
    'menu2': (lambda m: aframe(m, 'menu2'), 0, False, True),
    'pot0': (lambda m: potted(m, 0), 0, False, True),
    'pot1': (lambda m: potted(m, 1), 0, False, True),
    'pot2': (lambda m: potted(m, 2), 0, False, True),
    'apron': (lambda m: apron(m), 6, False, True),
    'run0': (lambda m: bedrun(m, H=0.35, tall=0.85), 6, True, True),
    'run1': (lambda m: bedrun(m, seed=9, kind='gold', H=0.35, tall=0.85), 6, True, True),
    'runcap': (lambda m: bedcap(m, H=0.35), 0, False, True),
}
for i in range(8): MODELS[f'st{i}'] = ((lambda i: lambda m: street(m, f'st{i}', 'st0' if i in (2, 3, 4, 6) else None))(i), 0, False, True)


toB = lambda p: Vector((p.x, -p.z, p.y))
fromB = lambda p: (p.x, p.z, -p.y)


def make(name, m, dx=0.0):
    me = bpy.data.meshes.new(name)
    me.from_pydata([toB(v) + Vector((dx, 0, 0)) for v in m.v], [], m.f)
    me.update()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def hemisphere(n=32):
    out = []
    for i in range(n):
        r = math.sqrt((i + 0.5) / n); a = i * 2.399963
        out.append((r * math.cos(a), r * math.sin(a), sqrt1(r)))
    return out


sqrt1 = lambda r: math.sqrt(max(0.0, 1 - r * r))
RAYS = hemisphere()
REACH = 2.5


def bake(ob, extra, lamps, skip=()):
    """Occlusion and lamplight traced through Blender's BVH."""
    V, F = [], []
    for o in [ob, *extra]:
        k = len(V); V += [v.co.copy() for v in o.data.vertices]
        F += [[k + i for i in p.vertices] for p in o.data.polygons if not (o.get('cards') and p.index in skip)]
    tree = BVHTree.FromPolygons(V, F)
    me = ob.data
    ao, li = [1.0] * len(me.loops), [0.0] * len(me.loops)
    cache = {}
    L = [(toB(p), k, r, d) for p, k, r, d in lamps]

    def trace(p, n):
        key = (round(p.x, 2), round(p.y, 2), round(p.z, 2), round(n.x, 1), round(n.y, 1), round(n.z, 1))
        if key in cache: return cache[key]
        t = n.orthogonal().normalized(); bt = n.cross(t)
        o = p + n * 0.015
        occ = 0.0
        for x, y, z in RAYS:
            hit = tree.ray_cast(o, t * x + bt * y + n * z, REACH)
            if hit[0] is not None: occ += 1.0 - (hit[3] / REACH) ** 1.5
        e = 0.0
        for q, k, r, d in L:
            D = q - o; dist = D.length
            if dist > r or dist < 1e-3: continue
            D /= dist
            fall = (1 - dist / r) ** 1.5
            nl = max(0.0, (n.dot(D) + 0.25) / 1.25)
            # ceilings take bounce from the fitting below them
            cone = (1 - d) + d * max(0.25, min(1.0, 0.4 + D.z))
            if nl * fall <= 0.002: continue
            vis = 0.15 if tree.ray_cast(o, D, max(0.0, dist - 0.3))[0] is not None else 1.0
            e += k * fall * nl * cone * vis * 2.2
        cache[key] = (1.0 - occ / len(RAYS), e)
        return cache[key]

    for f in me.polygons:
        if f.index in skip: continue
        c, n = f.center.copy(), f.normal.copy()
        if n.length < 0.5: continue
        mid = None
        for i in f.loop_indices:
            p = me.vertices[me.loops[i].vertex_index].co
            d = c - p; l = d.length
            q = p + d * (min(0.08, l * 0.5) / l if l > 1e-6 else 0)
            a, e = trace(q, n)
            if a < 0.3:
                if mid is None: mid = trace(c, n)
                a, e = max(a, mid[0] * 0.8), max(e, mid[1] * 0.7)
            ao[i], li[i] = a, e
    return ao, li


def export(m, ob, ao, li):
    me = ob.data
    for p, s in zip(me.polygons, m.sm): p.use_smooth = s
    me.calc_loop_triangles()
    cn = me.corner_normals
    acc, keys = {}, []
    for i, l in enumerate(me.loops):
        p = me.vertices[l.vertex_index].co; n = cn[i].vector
        k = (round(p.x, 3), round(p.y, 3), round(p.z, 3), round(n.x, 1), round(n.y, 1), round(n.z, 1))
        keys.append(k); a = acc.setdefault(k, [0.0, 0.0, 0]); a[0] += ao[i]; a[1] += li[i]; a[2] += 1
    verts, idx, table = [], [], {}
    for t in me.loop_triangles:
        f = t.polygon_index; mi = m.m[f]; uv = m.uv[f]; tone = round(m.tone[f] * 200)
        start = me.polygons[f].loop_start
        cd = m.cards.get(f)
        if cd:
            for i in t.loops:
                tc = uv[i - start]; k = ('c', f, i)
                j = table.get(k)
                if j is None:
                    j = table[k] = len(verts); n, a = cd[i - start]
                    verts.append((tuple(m.v[me.loops[i].vertex_index]), tuple(n), a, 0.0, tone, mi, tc))
                idx.append(j)
            continue
        for i in t.loops:
            tc = uv[i - start] if uv else (0.0, 0.0)
            k = keys[i] + (mi, tone, tc)
            j = table.get(k)
            if j is None:
                j = table[k] = len(verts)
                a = acc[k[:6]]
                verts.append((fromB(me.vertices[me.loops[i].vertex_index].co), fromB(cn[i].vector), a[0] / a[2], a[1] / a[2], tone, mi, tc))
            idx.append(j)
    return verts, idx


def main():
    for o in list(bpy.data.objects): bpy.data.objects.remove(o)
    head, blob = {'mats': [[k, *v] for k, v in MATS.items()], 'models': {}}, bytearray()
    q8 = lambda v: max(0, min(255, round(v * 255)))
    for name, (fn, L, tiled, ground) in MODELS.items():
        for far in (False, True):
            m = M(far); fn(m)
            ob = make(name, m)
            extra = []
            if ground:
                g = M(); g.poly([(-40, -0.03, -40), (60, -0.03, -40), (60, -0.03, 40), (-40, -0.03, 40)], (0, 1, 0)); extra.append(make('ground', g))
            if tiled: extra += [make('n0', m, -L), make('n1', m, L)]
            if m.occ:
                g = M()
                for q in m.occ: g.poly(q)
                extra.append(make('ground', g))
            for o in [ob, *extra]:
                if not o.name.startswith('ground'): o['cards'] = 1
            ao, li = bake(ob, extra, m.lamps, m.cards)
            for p in ob.data.polygons:
                fl = m.fills[p.index]
                if fl:
                    for i in p.loop_indices:
                        v = fl(Vector(fromB(ob.data.vertices[ob.data.loops[i].vertex_index].co))) if callable(fl) else fl
                        li[i] = max(li[i], v)
            verts, idx = export(m, ob, ao, li)
            key = name + ('_far' if far else '')
            head['models'][key] = {'v': len(verts), 'i': len(idx), 'o': len(blob), 'len': L}
            for p, n, a, e, tone, mi, tc in verts:
                blob += struct.pack('<3f3bB4B2e', *p, *[max(-127, min(127, round(c * 127))) for c in n], mi, q8(a), q8(e / 2), min(255, tone), 0, *tc)
            if len(verts) >= 65536: sys.exit('too big: ' + key)
            blob += struct.pack(f'<{len(idx)}H', *idx)
            blob += b'\0' * (-len(blob) % 4)
            print(f'MODEL {key} verts {len(verts)} tris {len(idx) // 3} ao {sum(ao) / len(ao):.2f} light {max(li):.2f}', flush=True)
            if m.occ:
                g = M()
                for q in m.occ: g.poly(q)
                extra.append(make('ground', g))
            for o in [ob, *extra]:
                me = o.data; bpy.data.objects.remove(o); bpy.data.meshes.remove(me)
    h = json.dumps(head).encode(); h += b' ' * (-len(h) % 4)
    os.makedirs(os.path.dirname(os.path.abspath(OUT)), exist_ok=True)
    with open(OUT, 'wb') as f: f.write(gzip.compress(struct.pack('<4sI', b'CCLB', len(h)) + h + bytes(blob), 9, mtime=0))
    print('WROTE', OUT, os.path.getsize(OUT))


main()
