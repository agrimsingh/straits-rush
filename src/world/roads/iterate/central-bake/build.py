"""Builds the streetscape hero models in Blender and bakes their ambient occlusion.

  blender -b --factory-startup -P build.py -- <out.bin>

Model space: x along the street, y up, z away from the road. Each model is built twice, near and far.
Output is one gzip-compressed pack read by pack.ts.
"""
import bpy, bmesh, gzip, json, math, os, random, struct, sys
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree

args = sys.argv[sys.argv.index('--') + 1:]
OUT = args[0]

# name: (scan, srgb colour, roughness, metalness, kind)
# kind 0 plain, 1 weathered stone, 2 sign face, 3 jointed paving, 4 ground cover, 5 glazing
MATS = {
    'stone': ('granite-grain', 0x8a8781, 0.72, 0.0, 1),
    'stone2': ('granite-grain', 0x7f7d79, 0.75, 0.0, 1),
    'stone3': ('granite-grain', 0x938f88, 0.7, 0.0, 1),
    'coping': ('granite-honed', 0x9c9993, 0.55, 0.0, 1),
    'plinth': ('granite-grain', 0x55534f, 0.8, 0.0, 1),
    'joint': ('granite-grain', 0x45433f, 0.85, 0.0, 0),
    'tread': ('granite-grain', 0x8f8d89, 0.78, 0.0, 3),
    'pale': ('limestone', 0xc4bcae, 0.75, 0.0, 1),
    'concrete': ('concrete', 0x9a978f, 0.88, 0.0, 1),
    'bollard': ('cast-stone', 0x9a9894, 0.7, 0.0, 1),
    'soil': ('soil', 0x5c4230, 0.95, 0.0, 4),
    'mulch': ('soil', 0x5a3e2c, 0.95, 0.0, 4),
    'lawn': ('grass', 0x5d6b3a, 0.95, 0.0, 4),
    'pave': ('granite-grain', 0x8a8884, 0.8, 0.0, 3),
    'kerbw': ('concrete-white', 0xb4b2ac, 0.8, 0.0, 1),
    'kerbk': ('concrete', 0x343436, 0.8, 0.0, 1),
    'steel': ('steel-brushed', 0xb4b8bb, 0.3, 0.75, 0),
    'galv': ('brushed-metal', 0x9c9fa1, 0.45, 0.55, 0),
    'dark': ('steel-dark', 0x3c3f42, 0.5, 0.4, 0),
    'black': ('painted-metal', 0x2e3033, 0.45, 0.2, 0),
    'cab': ('painted-metal', 0x8e9396, 0.5, 0.15, 0),
    'cab2': ('painted-metal', 0xc2c1b6, 0.55, 0.05, 0),
    'back': ('aluminium', 0x8d9092, 0.5, 0.45, 0),
    'white': ('painted-metal', 0xcfd0cc, 0.45, 0.05, 0),
    'louvre': ('louvre', 0x6a6662, 0.6, 0.2, 0),
    'glass': ('spandrel', 0x4a5a5c, 0.08, 0.55, 5),
    'yellow': ('paint', 0xc9a02a, 0.5, 0.0, 0),
    'orange': ('paint', 0xc8642a, 0.5, 0.0, 0),
    'red': ('painted-metal', 0xa8402f, 0.45, 0.1, 0),
    'blue': ('painted-metal', 0x3d5f8a, 0.45, 0.1, 0),
    'green': ('painted-metal', 0x4d7a45, 0.45, 0.1, 0),
    'teal': ('painted-metal', 0x2f6e5e, 0.45, 0.1, 0),
    'tyre': ('tyre-rubber', 0x262626, 0.85, 0.0, 0),
    'face': ('paint', 0xffffff, 0.45, 0.0, 2),
}
MID = {k: i for i, k in enumerate(MATS)}


class M:
    def __init__(s, far=False):
        s.v, s.f, s.m, s.sm = [], [], [], []
        s.far = far
        s.mat = 'stone'
        s.r = random.Random(7)
        s.T = Matrix.Identity(4)
        s.faces = []
        s.occ = []

    def face(s, c, right, w, h):
        """Sign face centred on c, read along `right`. pack.ts maps it onto the sign atlas."""
        c, r = Vector(c), Vector(right).normalized(); u = Vector((0, 1, 0)); n = r.cross(u)
        s.use('face').poly([c - r * w / 2 - u * h / 2, c + r * w / 2 - u * h / 2, c + r * w / 2 + u * h / 2, c - r * w / 2 + u * h / 2], n)
        s.faces.append([*c, *r, w, h])

    def hide(s, x0, y0, z0, x1, y1, z1):
        """Planting that shades the model but is drawn elsewhere."""
        s.occ.append((x0, y0, z0, x1, y1, z1))

    def use(s, m):
        s.mat = m
        return s

    def poly(s, pts, out=None, smooth=False):
        P = [s.T @ Vector(p) for p in pts]
        if out is not None:
            n = (P[1] - P[0]).cross(P[2] - P[0])
            if n.length < 1e-10 and len(P) > 3: n = (P[2] - P[0]).cross(P[3] - P[0])
            if n.dot(s.T.to_3x3() @ Vector(out)) < 0: P.reverse()
        i = len(s.v)
        s.v += P
        s.f.append(tuple(range(i, i + len(P))))
        s.m.append(MID[s.mat]); s.sm.append(smooth)

    def grid(s, a, b, c, d, out, step=0.6):
        """Quad a-b-c-d split so baked occlusion has vertices to live on."""
        a, b, c, d = map(Vector, (a, b, c, d))
        if s.far: step = 99
        nu = max(1, min(12, round((b - a).length / step))); nv = max(1, min(8, round((d - a).length / step)))
        at = lambda u, v: a.lerp(b, u).lerp(d.lerp(c, u), v)
        for i in range(nu):
            for j in range(nv):
                u0, u1, v0, v1 = i / nu, (i + 1) / nu, j / nv, (j + 1) / nv
                s.poly([at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1)], out)

    def box(s, x0, y0, z0, x1, y1, z1, skip='', bev=0.0, step=1.2):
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
        """Chamfered box made with bmesh's bevel."""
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
            s.f.append((i0 + i, i0 + j, i0 + n + j, i0 + n + i)); s.m.append(MID[s.mat]); s.sm.append(True)
        if cap and not s.far:
            s.poly([b + q * r2 for q in ring], d)

    def lathe(s, x, y, z, prof, n=10):
        if s.far: n = 5
        i0 = len(s.v)
        for r, h in prof:
            s.v += [s.T @ Vector((x + r * math.cos(2 * math.pi * i / n), y + h, z + r * math.sin(2 * math.pi * i / n))) for i in range(n)]
        for k in range(len(prof) - 1):
            for i in range(n):
                j = (i + 1) % n; a = i0 + k * n
                s.f.append((a + i, a + n + i, a + n + j, a + j)); s.m.append(MID[s.mat]); s.sm.append(True)

    def beam(s, a, b, w, h, side=None):
        """Rectangular member from a to b."""
        a, b = Vector(a), Vector(b); d = (b - a).normalized()
        u = Vector(side) if side else d.cross(Vector((0, 1, 0)) if abs(d.y) < 0.9 else Vector((1, 0, 0)))
        u = (u - d * u.dot(d)).normalized(); w2 = d.cross(u)
        C = [u * w / 2 + w2 * h / 2, -u * w / 2 + w2 * h / 2, -u * w / 2 - w2 * h / 2, u * w / 2 - w2 * h / 2]
        for i in range(4):
            p, q = C[i], C[(i + 1) % 4]
            s.poly([a + p, b + p, b + q, a + q], (p + q) / 2)

    def at(s, x, y, z, yaw=0.0):
        s.T = Matrix.Translation((x, y, z)) @ Matrix.Rotation(yaw, 4, 'Y')

    def home(s):
        s.T = Matrix.Identity(4)



# ---------- parts ----------

def tone(m):
    return m.r.choice(['stone', 'stone', 'stone2', 'stone3'])


def wall(m, x0, x1, y0, y1, z, unit=1.2, back=False):
    """Jointed granite facing on the plane z, looking toward -z (or +z)."""
    sg = 1 if back else -1
    if m.far:
        m.use('stone').poly([(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)], (0, 0, sg)); return
    m.use('joint').poly([(x0, y0, z - sg * 0.02), (x1, y0, z - sg * 0.02), (x1, y1, z - sg * 0.02), (x0, y1, z - sg * 0.02)], (0, 0, sg))
    n = max(1, round((x1 - x0) / unit)); w = (x1 - x0) / n
    rows = max(1, round((y1 - y0) / 0.6)); h = (y1 - y0) / rows
    for r in range(rows):
        off = 0.5 if r % 2 else 0
        for i in range(n + (1 if off else 0)):
            a = max(x0, x0 + (i - off) * w); b = min(x1, x0 + (i + 1 - off) * w)
            if b - a < 0.05: continue
            ya, yb = y0 + r * h + 0.006, y0 + (r + 1) * h - 0.006
            m.use(tone(m)).grid((a + 0.006, ya, z), (b - 0.006, ya, z), (b - 0.006, yb, z), (a + 0.006, yb, z), (0, 0, sg), 0.7)


def sidewall(m, x, z0, z1, y0, y1, sg, unit=1.2):
    if m.far:
        m.use('stone').poly([(x, y0, z0), (x, y0, z1), (x, y1, z1), (x, y1, z0)], (sg, 0, 0)); return
    m.use('joint').poly([(x - sg * 0.02, y0, z0), (x - sg * 0.02, y0, z1), (x - sg * 0.02, y1, z1), (x - sg * 0.02, y1, z0)], (sg, 0, 0))
    n = max(1, round((z1 - z0) / unit)); w = (z1 - z0) / n
    rows = max(1, round((y1 - y0) / 0.6)); h = (y1 - y0) / rows
    for r in range(rows):
        for i in range(n):
            a, b = z0 + i * w + 0.006, z0 + (i + 1) * w - 0.006
            ya, yb = y0 + r * h + 0.006, y0 + (r + 1) * h - 0.006
            m.use(tone(m)).grid((x, ya, a), (x, ya, b), (x, yb, b), (x, yb, a), (sg, 0, 0), 0.7)


def block(m, x0, z0, x1, z1, y0, y1, top='tread', skip=''):
    """Solid granite mass with jointed sides."""
    if 'f' not in skip: wall(m, x0, x1, y0, y1, z0)
    if 'k' not in skip: wall(m, x0, x1, y0, y1, z1, back=True)
    if 'l' not in skip: sidewall(m, x0, z0, z1, y0, y1, -1)
    if 'r' not in skip: sidewall(m, x1, z0, z1, y0, y1, 1)
    if top: m.use(top).grid((x0, y1, z0), (x1, y1, z0), (x1, y1, z1), (x0, y1, z1), (0, 1, 0), 1.0)


def planter(m, x0, z0, x1, z1, H, y0=-0.2, leaf=0.4):
    """Monolithic granite planter with a chamfered rim and recessed soil."""
    t = 0.12
    if m.far:
        m.use('stone').box(x0, y0, z0, x1, H, z1, 'b')
        m.hide(x0, H, z0, x1, H + leaf, z1); return
    block(m, x0, z0, x1, z1, y0, H - 0.04, None)
    m.use('coping')
    m.box(x0, H - 0.04, z0, x1, H, z0 + t, 'b', 0.012); m.box(x0, H - 0.04, z1 - t, x1, H, z1, 'b', 0.012)
    m.box(x0, H - 0.04, z0 + t, x0 + t, H, z1 - t, 'bfk', 0.012); m.box(x1 - t, H - 0.04, z0 + t, x1, H, z1 - t, 'bfk', 0.012)
    m.use('soil').poly([(x0 + t, H - 0.03, z0 + t), (x1 - t, H - 0.03, z0 + t), (x1 - t, H - 0.03, z1 - t), (x0 + t, H - 0.03, z1 - t)], (0, 1, 0))
    m.hide(x0 + 0.1, H + 0.02, z0 + 0.1, x1 - 0.1, H + leaf, z1 - 0.1)

def handrail(m, x, pts, h=0.9):
    """Stainless handrail over a stair profile [(z, y), ...]."""
    m.use('steel')
    for (za, ya), (zb, yb) in zip(pts, pts[1:]):
        m.tube((x, ya + h, za), (x, yb + h, zb), 0.024 if not m.far else 0.03, n=8)
        if not m.far: m.tube((x, ya + h * 0.55, za), (x, yb + h * 0.55, zb), 0.012, n=4)
    for z, y in pts:
        m.tube((x, y, z), (x, y + h, z), 0.022, n=6)
        if not m.far: m.tube((x, y, z), (x, y + 0.015, z), 0.06, n=8, cap=True)


def steps(m, x0, x1, z0, y0, n, rise=0.15, run=0.36, to=None):
    """Flight climbing away from the road, with a dark nosing on each tread."""
    for i in range(n):
        z, y = z0 + i * run, y0 + (i + 1) * rise
        e = to if (to is not None and i == n - 1) else z + run
        if m.far: m.use('stone').box(x0, y0 - 0.1 if i == 0 else y - rise, z, x1, y, e, 'bk'); continue
        wall(m, x0, x1, y - rise - (0.15 if i == 0 and y0 <= 0 else 0), y - 0.03, z + 0.015, 1.5)
        m.use('coping').box(x0, y - 0.035, z, x1, y, z + 0.08, 'bk', 0.008)
        m.use('tread').grid((x0, y, z + 0.08), (x1, y, z + 0.08), (x1, y, e), (x0, y, e), (0, 1, 0), 1.2)
    return z0 + n * run, y0 + n * rise


# ---------- hero models ----------
# Wall modules stand on the road datum: y 0 is the carriageway and the kerb top is at 0.16.

KERB = 0.16


def extrude(m, x0, x1, prof, n=1):
    """Profile of (z, y) points swept along x. Faces look to the left of the direction of travel."""
    for i in range(n):
        a, b = x0 + (x1 - x0) * i / n, x0 + (x1 - x0) * (i + 1) / n
        for (za, ya), (zb, yb) in zip(prof, prof[1:]):
            m.poly([(a, ya, za), (b, ya, za), (b, yb, zb), (a, yb, zb)], (0, zb - za, ya - yb))


def cap(m, x, prof, sg):
    m.poly([(x, y, z) for z, y in prof], (sg, 0, 0))


def course(m, L, H, t=0.24, unit=1.5, ends=False, leaf=0.5):
    """Raised granite bed wall: recessed plinth, chamfered blocks and an overhanging coping. Front at z 0."""
    top, c = KERB + H, 0.09
    foot, neck = KERB + 0.07, top - c
    coping = [(0.0, neck), (-0.03, neck + 0.015), (-0.03, top - 0.02), (-0.01, top), (t - 0.02, top), (t, top - 0.02), (t, top - 0.16)]
    if m.far:
        m.use('stone'); extrude(m, 0, L, [(0, -0.3), (0, top), (t, top)])
        if ends: cap(m, 0, [(0, -0.3), (0, top), (t, top), (t, -0.3)], -1); cap(m, L, [(0, -0.3), (0, top), (t, top), (t, -0.3)], 1)
        return
    m.use('plinth'); extrude(m, 0, L, [(0.03, -0.3), (0.03, foot), (0, foot)])
    m.use('joint'); extrude(m, 0, L, [(0.025, foot), (0.025, top - 0.01)])
    n = max(1, round(L / unit)); w = L / n
    for i in range(n):
        a, b = i * w + 0.008, (i + 1) * w - 0.008
        d = m.r.uniform(-0.004, 0.004)
        m.use(tone(m))
        e = 0.012
        extrude(m, a + e, b - e, [(d, foot), (d, (foot + neck) / 2), (d, neck)], 2)
        m.poly([(a, foot, d + e), (a + e, foot, d), (a + e, neck, d), (a, neck, d + e)], (-1, 0, -1))
        m.poly([(b - e, foot, d), (b, foot, d + e), (b, neck, d + e), (b - e, neck, d)], (1, 0, -1))
    # Coping slabs break joint over the blocks.
    cuts = [0] + ([w * (i + 0.5) for i in range(n)] if n > 1 else []) + [L]
    for a, b in zip(cuts, cuts[1:]):
        m.use('coping' if m.r.random() < 0.7 else 'stone3')
        extrude(m, a + 0.005, b - 0.005, coping)
        m.use('joint'); extrude(m, a - 0.005, a + 0.005, [(-0.02, neck + 0.01), (-0.02, top - 0.01), (t - 0.01, top - 0.01)])
    if ends:
        m.use('stone2')
        for x, sg in ((0, -1), (L, 1)): cap(m, x, [(0, -0.3), (0, top), (t, top), (t, -0.3)], sg)
    m.hide(0, top + 0.05, t + 0.1, L, top + leaf, t + 1.0)


def rear(m, L, H, t=0.18):
    """Back wall of a bed, its outer face at z = t."""
    top = KERB + H
    m.use('stone2'); extrude(m, 0, L, [(0, top - 0.14), (0, top), (t, top), (t, -0.3)])
    if not m.far: m.hide(0, top + 0.05, -0.8, L, top + 0.5, -0.05)


def kerb(m, L=2.0):
    """Two painted kerb blocks, one metre each, with a chamfered arris."""
    prof = [(0, -0.3), (0, KERB - 0.035), (0.035, KERB), (0.3, KERB)]
    for i in range(2):
        m.use('kerbk' if i else 'kerbw')
        extrude(m, i + 0.004, i + 0.996, prof)
        if not m.far:
            m.use('joint'); extrude(m, i + 0.996, i + 1.004, [(0.01, -0.3), (0.01, KERB - 0.04), (0.04, KERB - 0.01), (0.3, KERB - 0.01)])


def pot(m, L=1.6, W=0.7, H=0.6):
    """Free-standing granite planter of the Marina Bay Financial Centre forecourt."""
    planter(m, -L / 2, -W / 2, L / 2, W / 2, H, -0.2, 0.35)


def post_stone(m):
    """Stout round granite bollard with a domed head, as at the mouth of Straits View."""
    m.use('bollard').lathe(0, 0, 0, [(0.11, -0.2), (0.11, 0.66), (0.1, 0.72), (0.07, 0.77), (0.0, 0.8)], 12)
    if not m.far: m.use('plinth').lathe(0, 0, 0, [(0.113, 0.6), (0.113, 0.63)], 12)


def post_steel(m):
    """Brushed stainless bollard with a rolled head and a shadow groove."""
    m.use('steel').lathe(0, 0, 0, [(0.1, -0.2), (0.1, 0.74)], 12)
    m.use('dark').lathe(0, 0, 0, [(0.092, 0.74), (0.092, 0.78)], 12)
    m.use('steel').lathe(0, 0, 0, [(0.1, 0.78), (0.1, 0.86), (0.085, 0.9), (0.0, 0.915)], 12)
    if not m.far: m.use('galv').lathe(0, 0, 0, [(0.14, -0.05), (0.14, 0.012), (0.1, 0.02)], 12)


def totem(m):
    """Orange wayfinding pylon on the forecourt. Its faces carry an abstract chevron pattern."""
    w, d, h = 0.55, 0.14, 3.4
    m.use('plinth').box(-w - 0.02, -0.2, -d - 0.02, w + 0.02, 0.12, d + 0.02, 'b', 0.01)
    m.use('orange').box(-w, 0.12, -d, w, h, d, 'bfk', 0.0)
    m.face((0, (h + 0.12) / 2, -d), (-1, 0, 0), 2 * w, h - 0.12)
    m.face((0, (h + 0.12) / 2, d), (1, 0, 0), 2 * w, h - 0.12)


def greenbin(m):
    m.use('teal').lathe(0, 0, 0, [(0.24, -0.1), (0.27, 0.05), (0.27, 0.8), (0.28, 0.82), (0.28, 0.98), (0.22, 1.05), (0.0, 1.07)], 14)
    if not m.far: m.use('black').box(-0.12, 0.62, -0.275, 0.12, 0.76, -0.2, 'k')


def pavilion(m, L=8.0, W=5.0, H=5.2):
    """Two-storey glazed pavilion in slim white steel (kartaview-1877777993-f256). The door faces -x."""
    x0, x1, z0, z1 = 0.0, L, 0.0, W
    m.use('plinth').box(x0 - 0.05, -0.3, z0 - 0.05, x1 + 0.05, 0.12, z1 + 0.05, 'b')
    i = 0.12
    m.use('glass').box(x0 + i, 0.12, z0 + i, x1 - 1.2, H - 0.1, z1 - i, 'bt', step=1.4)
    # Louvred plant bay at the far end.
    m.use('louvre').box(x1 - 1.2, 0.12, z0 + 0.05, x1, H - 0.1, z1 - 0.05, 'bt')
    m.use('white')
    m.box(x0, H - 0.22, z0, x1, H, z1, '', 0.02)
    m.box(x0 + 0.02, 2.62, z0 + 0.02, x1 - 1.2, 2.86, z1 - 0.02, 'tb')
    m.box(x0 + 0.02, 0.12, z0 + 0.02, x1 - 1.2, 0.24, z1 - 0.02, 'b')
    nb = 5
    for k in range(nb + 1):
        x = x0 + 0.08 + k * (L - 1.28) / nb
        for z in (z0 + 0.08, z1 - 0.08): m.box(x - 0.08, 0.1, z - 0.08, x + 0.08, H - 0.2, z + 0.08, 'bt', 0.015)
    for k in (1, 2, 3):
        z = z0 + k * W / 4
        if k != 2: m.box(x0, 0.1, z - 0.08, x0 + 0.16, H - 0.2, z + 0.08, 'bt', 0.015)
    m.box(x0, 2.86, W / 2 - 0.08, x0 + 0.16, H - 0.2, W / 2 + 0.08, 'bt')
    # Door frame, leaves and the flat canopy over them.
    m.use('steel')
    for z in (1.33, W / 2, W - 1.33): m.box(x0 + 0.04, 0.12, z - 0.04, x0 + 0.14, 2.62, z + 0.04, 'bt')
    if not m.far:
        for z in (W / 2 - 0.15, W / 2 + 0.15): m.tube((x0 - 0.02, 0.9, z), (x0 - 0.02, 1.6, z), 0.018, n=6)
    m.use('white').box(x0 - 1.5, 2.7, 1.0, x0 + 0.05, 2.82, W - 1.0, 'r', 0.015)
    m.use('galv')
    for z in (1.2, W - 1.2): m.tube((x0 - 1.3, 2.8, z), (x0, 3.8, z), 0.015, n=4)


def terrace(m, L=10.0):
    """Broad granite steps with stainless rails climbing to a lawn, beside the pavilion."""
    z, y = steps(m, 0, L, 0, 0, 4, 0.15, 0.6, to=4.0)
    m.use('stone2')
    for x, sg in ((0, -1), (L, 1)):
        for i in range(4):
            zz = i * 0.6; yy = (i + 1) * 0.15
            m.poly([(x, -0.3, zz), (x, -0.3, 4.0 if i == 3 else zz + 0.6), (x, yy, 4.0 if i == 3 else zz + 0.6), (x, yy, zz)], (sg, 0, 0))
    for x in (2.5, 7.5): handrail(m, x, [(0.2, 0.15), (2.0, y), (2.6, y)])
    m.use('pale').box(L, -0.3, 0.6, L + 0.5, 1.3, 4.0, 'b', 0.02)


def subdisc(m):
    """Roundel over a supplementary plate."""
    disc(m, 0.7, 2.3)
    m.use('back').box(0, 1.9, -0.35, 0.03, 2.25, 0.35, 'l')
    m.face((-0.002, 2.075, 0), (0, 0, 1), 0.7, 0.35)


def names(m):
    """Street name blades on one post, the second turned across the first."""
    post(m, 0, 0, 3.25)
    m.use('back').box(-0.048, 2.6, -0.7, 0.048, 2.88, 0.7, 'lr')
    m.face((-0.05, 2.74, 0), (0, 0, 1), 1.4, 0.28); m.face((0.05, 2.74, 0), (0, 0, -1), 1.4, 0.28)
    m.use('back').box(-0.7, 2.95, -0.048, 0.7, 3.23, 0.048, 'fk')
    m.face((0, 3.09, -0.05), (-1, 0, 0), 1.4, 0.28); m.face((0, 3.09, 0.05), (1, 0, 0), 1.4, 0.28)


def blades2(m):
    """One-way sign under a street name, as on Marina Boulevard (mapillary-6168871179881855)."""
    plate(m, 0.7, 0.7, 2.0)
    m.use('galv').tube((0.115, 2.6, 0), (0.115, 3.1, 0), 0.045, n=8, cap=True)
    m.use('back').box(0.067, 2.85, -0.7, 0.163, 3.13, 0.7, 'lr')
    m.face((0.065, 2.99, 0), (0, 0, 1), 1.4, 0.28); m.face((0.165, 2.99, 0), (0, 0, -1), 1.4, 0.28)


def cabinet(m, w=1.0, h=1.3, d=0.5, mat='cab'):
    """Utility cabinet on a concrete plinth, doors toward the road."""
    x, z = w / 2, d / 2
    m.use('concrete').box(-x - 0.06, -0.3, -z - 0.06, x + 0.06, 0.15, z + 0.06, 'b', 0.02)
    m.use(mat).box(-x, 0.15, -z, x, 0.15 + h, z, 'b', 0.015)
    m.box(-x - 0.03, 0.15 + h, -z - 0.04, x + 0.03, 0.2 + h, z + 0.03, '', 0.012)
    if m.far: return
    f = -z - 0.012
    doors = 2 if w > 0.7 else 1
    for i in range(doors):
        a = -x + 0.04 + i * (w - 0.08) / doors; b = a + (w - 0.08) / doors - 0.015
        m.use(mat).box(a, 0.22, f, b, 0.08 + h, -z, 'k')
        m.use('dark')
        for k in range(5): m.box(a + 0.08, 0.3 + k * 0.04, f - 0.008, b - 0.08, 0.32 + k * 0.04, f, 'k')
        hx = b - 0.06 if i == 0 else a + 0.06
        m.use('steel').box(hx - 0.012, 0.15 + h * 0.5, f - 0.03, hx + 0.012, 0.3 + h * 0.5, f, 'k')
        for y in (0.35, h - 0.1): m.use('dark').box(a - 0.01 if i == 0 else b - 0.01, y, f - 0.01, a + 0.01 if i == 0 else b + 0.01, y + 0.08, f + 0.01, 'k')
    m.use('yellow').poly([(-0.3 * w, h * 0.7 + 0.1, f - 0.004), (-0.3 * w + 0.14, h * 0.7 + 0.1, f - 0.004), (-0.3 * w + 0.14, h * 0.7 + 0.28, f - 0.004), (-0.3 * w, h * 0.7 + 0.28, f - 0.004)], (0, 0, -1))


def bike(m, x, col):
    m.at(x, 0, 0, m.r.uniform(-0.12, 0.12))
    if m.far:
        m.use('tyre').box(-0.02, 0, -0.8, 0.02, 0.6, 0.8, 'b'); m.use(col).box(-0.03, 0.5, -0.5, 0.03, 0.8, 0.5); m.home(); return
    for zc in (-0.52, 0.52):
        N = 12
        m.use('tyre')
        for i in range(N):
            a, b = i / N * 6.2832, (i + 1) / N * 6.2832
            m.tube((0, 0.33 + math.sin(a) * 0.31, zc + math.cos(a) * 0.31), (0, 0.33 + math.sin(b) * 0.31, zc + math.cos(b) * 0.31), 0.022, n=4)
    m.use(col)
    A, B, C, D, E = (0, 0.33, 0.52), (0, 0.3, 0.08), (0, 0.78, 0.2), (0, 0.8, -0.36), (0, 0.33, -0.52)
    for p, q in ((A, B), (A, C), (B, C), (C, D), (B, D), (D, E)): m.tube(p, q, 0.02, n=5)
    m.use('black').box(-0.07, 0.86, 0.1, 0.07, 0.91, 0.34)
    m.use('dark').tube(C, (0, 0.87, 0.22), 0.014, n=4); m.tube(D, (0, 1.0, -0.32), 0.015, n=4); m.tube((-0.28, 1.0, -0.32), (0.28, 1.0, -0.32), 0.015, n=4)
    m.use(col).box(-0.16, 0.72, -0.72, 0.16, 0.95, -0.46)
    m.home()


def bikes(m, L=6.0):
    """Row of inverted-U racks with parked bicycles."""
    for i in range(7):
        x = 0.4 + i * 0.85
        m.use('galv')
        m.tube((x, -0.1, -0.4), (x, 0.8, -0.4), 0.025, n=6); m.tube((x, -0.1, 0.4), (x, 0.8, 0.4), 0.025, n=6); m.tube((x, 0.8, -0.4), (x, 0.8, 0.4), 0.025, n=6)
        if i not in (2, 5): bike(m, x + 0.14, ['orange', 'red', 'blue', 'green', 'yellow', 'cab', 'orange'][i])


def post(m, x, z, h, r=0.045):
    m.use('galv').tube((x, -0.3, z), (x, h, z), r, n=10, cap=True)
    if not m.far:
        m.use('concrete').tube((x, -0.3, z), (x, 0.05, z), r * 2.6, r * 2.2, 10, True)


def plate(m, w, h, y, posts=1, both=False, r=0.045):
    """Sign plate across the street, facing oncoming traffic (-x)."""
    xs = [0] if posts == 1 else [-w * 0.32, w * 0.32]
    for z in xs:
        post(m, 0.07 + r, z, y + h - 0.05, r)
        if not m.far:
            for k in (0.2, 0.8): m.use('dark').box(0.03, y + h * k - 0.03, z - r - 0.02, 0.09 + 2 * r, y + h * k + 0.03, z + r + 0.02)
    m.use('back').box(0, y, -w / 2, 0.03, y + h, w / 2, 'l', 0.0)
    if not m.far:
        for k in (0.2, 0.8): m.use('galv').box(0.03, y + h * k - 0.025, -w / 2 + 0.05, 0.07, y + h * k + 0.025, w / 2 - 0.05, 'l')
    m.face((-0.002, y + h / 2, 0), (0, 0, 1), w, h)
    if both: m.face((0.032, y + h / 2, 0), (0, 0, -1), w, h)


def disc(m, d, y, r=0.04):
    post(m, 0.07 + r, 0, y + d - 0.05, r)
    c = y + d / 2
    m.use('back').tube((0.004, c, 0), (0.03, c, 0), d / 2, n=16, cap=True)
    m.face((0, c, 0), (0, 0, 1), d, d)


MODELS = {
    'wall': (lambda m: course(m, 3.0, 0.36), 3.0, True),
    'wallhi': (lambda m: course(m, 3.0, 0.46), 3.0, True),
    'end': (lambda m: course(m, 1.5, 0.36, ends=True), 1.5, False),
    'endhi': (lambda m: course(m, 1.5, 0.46, ends=True), 1.5, False),
    'rear': (lambda m: rear(m, 3.0, 0.36), 3.0, True),
    'rearhi': (lambda m: rear(m, 3.0, 0.46), 3.0, True),
    'kerb': (kerb, 2.0, True),
    'pot2': (lambda m: pot(m, 3.0, 1.2, 0.55), 0, False),
    'stonepost': (post_stone, 0, False),
    'steelpost': (post_steel, 0, False),
    'totem': (totem, 0, False),
    'cab': (cabinet, 0, False),
    'cab2': (lambda m: cabinet(m, 0.6, 1.5, 0.4, 'cab2'), 0, False),
    'bin': (greenbin, 0, False),
    'bikes': (bikes, 6.0, False),
    'pavilion': (pavilion, 8.0, False),
    'terrace': (terrace, 10.0, False),
    'advance': (lambda m: plate(m, 2.2, 1.4, 2.2, 2, r=0.055), 0, False),
    'lanes': (lambda m: plate(m, 1.5, 1.0, 2.2, 2), 0, False),
    'tall': (lambda m: plate(m, 0.6, 0.9, 2.0), 0, False),
    'disc': (subdisc, 0, False),
    'names': (names, 0, False),
    'oneway': (blades2, 0, False),
}

toB = lambda p: Vector((p.x, -p.z, p.y))
fromB = lambda p: (p.x, p.z, -p.y)


def make(name, m, dx=0.0):
    me = bpy.data.meshes.new(name)
    me.from_pydata([toB(v) + Vector((dx, 0, 0)) for v in m.v], [], m.f)
    me.update()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def clear():
    for o in list(bpy.data.objects): bpy.data.objects.remove(o)
    for me in list(bpy.data.meshes): bpy.data.meshes.remove(me)


def hemisphere(n=40):
    out = []
    for i in range(n):
        r = math.sqrt((i + 0.5) / n); a = i * 2.399963
        out.append((r * math.cos(a), r * math.sin(a), math.sqrt(1 - r * r)))
    return out


RAYS = hemisphere()
REACH = 3.0


def bake(ob, extra):
    """Ambient occlusion traced through Blender's BVH. Samples start a little inside each face,
    because corners of joined members often lie inside their neighbours."""
    V, F = [], []
    for o in [ob, *extra]:
        k = len(V); V += [v.co.copy() for v in o.data.vertices]; F += [[k + i for i in p.vertices] for p in o.data.polygons]
    tree = BVHTree.FromPolygons(V, F)
    me = ob.data
    ao = [1.0] * len(me.loops)
    cache = {}

    def trace(p, n):
        key = (round(p.x, 2), round(p.y, 2), round(p.z, 2), round(n.x, 1), round(n.y, 1), round(n.z, 1))
        if key in cache: return cache[key]
        t = n.orthogonal().normalized(); bt = n.cross(t)
        o = p + n * 0.012
        occ = 0.0
        for x, y, z in RAYS:
            hit = tree.ray_cast(o, t * x + bt * y + n * z, REACH)
            if hit[0] is not None: occ += 1.0 - (hit[3] / REACH) ** 1.5
        cache[key] = 1.0 - occ / len(RAYS)
        return cache[key]

    for f in me.polygons:
        c, n = f.center.copy(), f.normal.copy()
        mid = None
        for li in f.loop_indices:
            p = me.vertices[me.loops[li].vertex_index].co
            d = c - p; l = d.length
            q = p + d * (min(0.08, l * 0.5) / l if l > 1e-6 else 0)
            a = trace(q, n)
            if a < 0.25:
                if mid is None: mid = trace(c, n)
                a = max(a, mid * 0.8)
            ao[li] = a
    return ao


def export(m, ob, ao):
    me = ob.data
    for p, s in zip(me.polygons, m.sm): p.use_smooth = s
    me.calc_loop_triangles()
    cn = me.corner_normals
    # average occlusion where corners of one flat surface meet
    acc = {}
    keys = []
    for li, l in enumerate(me.loops):
        p = me.vertices[l.vertex_index].co; n = cn[li].vector
        k = (round(p.x, 3), round(p.y, 3), round(p.z, 3), round(n.x, 1), round(n.y, 1), round(n.z, 1))
        keys.append(k); a = acc.setdefault(k, [0.0, 0]); a[0] += ao[li]; a[1] += 1
    verts, idx, table = [], [], {}
    for t in me.loop_triangles:
        mi = m.m[t.polygon_index]
        for li in t.loops:
            k = keys[li] + (mi,)
            i = table.get(k)
            if i is None:
                i = table[k] = len(verts)
                a = acc[k[:6]]
                verts.append((fromB(me.vertices[me.loops[li].vertex_index].co), fromB(cn[li].vector), a[0] / a[1], mi))
            idx.append(i)
    return verts, idx

def main():
    clear()
    head, blob = {'mats': [[k, *v] for k, v in MATS.items()], 'models': {}}, bytearray()
    for name, (fn, L, tiled) in MODELS.items():
        for far in (False, True):
            m = M(far); fn(m)
            ob = make(name, m)
            extra = []
            g = M(); g.poly([(-20, -0.02, -20), (40, -0.02, -20), (40, -0.02, 20), (-20, -0.02, 20)], (0, 1, 0)); extra.append(make('ground', g))
            if tiled: extra += [make('n0', m, -L), make('n1', m, L)]
            if m.occ:
                o = M(True)
                for b in m.occ: o.box(*b)
                extra.append(make('occ', o))
            ao = bake(ob, extra)
            verts, idx = export(m, ob, ao)
            key = name + ('_far' if far else '')
            head['models'][key] = {'v': len(verts), 'i': len(idx), 'o': len(blob), 'len': L, 'faces': m.faces}
            for p, n, a, mi in verts:
                blob += struct.pack('<3f3bB', *p, *[max(-127, min(127, round(c * 127))) for c in n], mi)
            blob += bytes(max(0, min(255, round(a * 255))) for _, _, a, _ in verts)
            blob += b'\0' * (-len(blob) % 4)
            blob += struct.pack(f'<{len(idx)}H', *idx) if len(verts) < 65536 else sys.exit('too big')
            blob += b'\0' * (-len(blob) % 4)
            print(f'MODEL {key} verts {len(verts)} tris {len(idx) // 3} ao {sum(ao) / len(ao):.2f} min {min(ao):.2f}', flush=True)
            for o in [ob, *extra]:
                me = o.data; bpy.data.objects.remove(o); bpy.data.meshes.remove(me)
    h = json.dumps(head).encode(); h += b' ' * (-len(h) % 4)
    os.makedirs(os.path.dirname(os.path.abspath(OUT)), exist_ok=True)
    with open(OUT, 'wb') as f: f.write(gzip.compress(struct.pack('<4sI', b'RITB', len(h)) + h + bytes(blob), 9, mtime=0))
    print('WROTE', OUT, os.path.getsize(OUT))


main()



