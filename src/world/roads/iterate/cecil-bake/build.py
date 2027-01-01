"""Hero models for the Cecil and McCallum Street streetscape, built in Blender with baked occlusion and light.

  blender -b --factory-startup -P build.py -- <out.bin>

Model space: x along the street, y up, z away from the road. The bridge is modelled in the plan of
120 Robinson (x = u, z = v, y above ground). Each model is built at near and far detail.
Output is one gzip-compressed pack read by pack.ts.
"""
import bpy, bmesh, gzip, json, math, os, random, struct, sys
from mathutils import Vector, Matrix, noise
from mathutils.bvhtree import BVHTree

OUT = sys.argv[sys.argv.index('--') + 1]

# kind: 0 plain, 1 weathered, 2 glass, 3 lamp, 4 sign, 5 lit sign, 6 ground, 7 foliage core, 8 leaf card, 9 cladding
MATS = {
    'clad': ('painted-metal', 0xc9ccce, 0.42, 0.0, 9),
    'clad2': ('painted-metal', 0xa9acae, 0.45, 0.0, 1),
    'clad3': ('painted-metal', 0xa3a5a5, 0.5, 0.0, 1),
    'joint': ('paint', 0xb4b7b9, 0.7, 0.0, 0),
    'cap': ('aluminium', 0x9a9fa3, 0.4, 0.2, 0),
    'post': ('painted-metal', 0x8e9397, 0.45, 0.15, 0),
    'truss': ('painted-metal', 0x9a9ea2, 0.5, 0.1, 0),
    'soffit': ('painted-metal', 0x6c6e70, 0.6, 0.0, 1),
    'rib': ('painted-metal', 0x55585b, 0.55, 0.1, 0),
    'ceiling': ('paint', 0x8e8c88, 0.6, 0.0, 0),
    'roof': ('roof', 0x8c8e90, 0.7, 0.0, 1),
    'floor': ('granite', 0x8a8884, 0.6, 0.0, 1),
    'inner': ('paint', 0x8c8a86, 0.6, 0.0, 0),
    'glass': ('spandrel', 0x2a3036, 0.12, 0.2, 2),
    'lamp': ('paint', 0xffdcae, 0.4, 0.0, 3),
    'lampc': ('paint', 0xeef2ff, 0.4, 0.0, 3),
    'amber': ('paint', 0xc86400, 0.3, 0.0, 3),
    'steel': ('steel-brushed', 0xa9adb0, 0.35, 0.45, 0),
    'alu': ('aluminium', 0xb4b7ba, 0.42, 0.2, 0),
    'frame': ('painted-metal', 0x8f8a88, 0.45, 0.2, 0),
    'dark': ('steel-dark', 0x2c2e31, 0.5, 0.2, 0),
    'black': ('paint', 0x1c1d1f, 0.5, 0.0, 0),
    'white': ('paint', 0xd8d8d2, 0.5, 0.0, 0),
    'yellow': ('paint', 0xd9a520, 0.5, 0.0, 0),
    'grey': ('painted-metal', 0x7d8185, 0.5, 0.1, 1),
    'cab': ('painted-metal', 0x9a9d9c, 0.55, 0.1, 1),
    'green': ('painted-metal', 0x2d5a3c, 0.5, 0.0, 0),
    'red': ('paint', 0xa8322a, 0.5, 0.0, 0),
    'concrete': ('concrete', 0x9a968e, 0.85, 0.0, 1),
    'kerb': ('kerb', 0x8e8a82, 0.8, 0.0, 1),
    'stone': ('granite-grain', 0x8f8c86, 0.7, 0.0, 1),
    'soil': ('soil', 0x4e3c2e, 0.95, 0.0, 6),
    'lawn': ('grass', 0x4c5636, 0.9, 0.0, 6),
    'pave': ('paving', 0x8c847c, 0.85, 0.0, 6),
    'brick': ('paving', 0x8a7468, 0.85, 0.0, 6),
    'slab': ('granite', 0x6e6e70, 0.7, 0.0, 6),
    'tactile': ('tile', 0xb59a48, 0.7, 0.0, 6),
    'leaf': ('foliage', 0x2c3a1e, 0.9, 0.0, 7),
    'leaf2': ('foliage', 0x3a5624, 0.85, 0.0, 7),
    'leaf3': ('foliage', 0x4a5e26, 0.85, 0.0, 7),
    'bark': ('bark', 0x5a4c40, 0.9, 0.0, 0),
    'wood': ('timber-grain', 0x7a6248, 0.8, 0.0, 0),
    'sign': ('paint', 0xffffff, 0.45, 0.0, 4),
    'lit': ('paint', 0xffffff, 0.3, 0.0, 5),
    'card': ('foliage', 0xfff4e6, 0.8, 0.0, 8),
    'cardg': ('foliage', 0xfff6d8, 0.8, 0.0, 8),
    'cardd': ('foliage', 0xe6e4d4, 0.8, 0.0, 8),
}
MID = {k: i for i, k in enumerate(MATS)}

# Atlas cells in pixels of a 1024 x 512 sheet drawn by signs.ts.
CELLS = {
    'height': (0, 0, 128, 128), 'give': (128, 0, 256, 128), 'chev': (256, 0, 320, 128), 'chev2': (320, 0, 384, 128),
    'taxi': (384, 0, 512, 128), 'warn': (512, 0, 640, 128), 'info': (640, 0, 768, 256), 'poster': (768, 0, 1024, 384),
    'street': (0, 128, 256, 192), 'map': (0, 256, 256, 384), 'plates': (256, 128, 320, 384), 'notice': (320, 128, 512, 256),
}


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

    def use(s, m, k=1.0):
        s.mat = m; s.k = k
        return s

    def _face(s, idx, smooth=False, uv=None):
        s.f.append(tuple(idx)); s.m.append(MID[s.mat]); s.sm.append(smooth); s.uv.append(uv); s.tone.append(s.k)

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
        u0, u1, v0, v1 = (x0 + 2) / 1024, (x1 - 2) / 1024, 1 - (y1 - 2) / 512, 1 - (y0 + 2) / 512
        s.use('lit' if lit else 'sign')
        n = r.cross(up)
        s.poly([c - r * w / 2 - up * h / 2, c + r * w / 2 - up * h / 2, c + r * w / 2 + up * h / 2, c - r * w / 2 + up * h / 2], n,
               uv=[(u0, v0), (u1, v0), (u1, v1), (u0, v1)])

    def disc(s, cell, c, right, R, n=20):
        c, r, up = Vector(c), Vector(right).normalized(), Vector((0, 1, 0))
        x0, y0, x1, y1 = CELLS[cell]
        cu, cv, ru, rv = (x0 + x1) / 2048, 1 - (y0 + y1) / 1024, (x1 - x0) / 2048 * 0.97, (y1 - y0) / 1024 * 0.97
        A = [2 * math.pi * i / n for i in range(n)]
        s.use('sign')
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


# ---------------------------------------------------------------- overhead bridge

def panels(m, x0, x1, z, sg, lo, hi, pitch=1.5, courses=3, mat='clad'):
    """Cladding cassettes on a face at z looking along sg, between the curves lo(x) and hi(x).
    UVs count cassettes, so the shader draws filtered joints that follow the curve."""
    n = max(1, round((x1 - x0) / pitch)); w = (x1 - x0) / n
    k0 = round(x0 / 1.5)
    m.use(mat)
    for i in range(n):
        a, b = x0 + i * w, x0 + (i + 1) * w
        for c in range(courses):
            f0, f1 = c / courses, (c + 1) / courses
            Y = lambda x, f: lo(x) + (hi(x) - lo(x)) * f
            m.poly([(a, Y(a, f0), z), (b, Y(b, f0), z), (b, Y(b, f1), z), (a, Y(a, f1), z)], (0, 0, sg),
                   uv=[(k0 + i, c), (k0 + i + 1, c), (k0 + i + 1, c + 1), (k0 + i, c + 1)])


def strip(m, xs, f, out):
    """Band along xs; f(x) gives two (y, z) points."""
    for a, b in zip(xs, xs[1:]):
        (y0, z0), (y1, z1) = f(a); (y2, z2), (y3, z3) = f(b)
        m.poly([(a, y0, z0), (b, y2, z2), (b, y3, z3), (a, y1, z1)], out)


def mccallum(m):
    """Arched span over McCallum Street. Local x runs from 120 Robinson toward Oxley Tower."""
    L, hw = 21.5, 2.0
    arch = lambda x: 0.8 * (1 - (2 * min(1, max(0, x / (L - 1.5))) - 1) ** 2)
    deck = lambda x: 6.9 + arch(x)
    top = lambda x: deck(x) + 1.15
    eave = lambda x: deck(x) + 2.75
    lid = lambda x: eave(x) + 0.22

    def soff(x):
        y = deck(x) - 0.85
        # deep haunch at the landing on 120 Robinson
        if x < 3.0: return 5.62
        if x < 4.0: return 5.62 + (y - 5.62) * (x - 3.0)
        return y

    n = 14 if not m.far else 7
    xs = sorted(set([round(L * i / n, 3) for i in range(n + 1) if min(abs(L * i / n - 3), abs(L * i / n - 4)) > 0.4] + [3.0, 4.0]))
    for sg in (-1, 1):
        z = sg * hw
        for a, b in zip(xs, xs[1:]):
            panels(m, a, b, z, sg, soff, top, pitch=b - a, courses=3)
        # cap rail and the inner face of the parapet
        m.use('cap')
        strip(m, xs, lambda x: ((top(x), z + sg * 0.04), (top(x), z - sg * 0.3)), (0, 1, 0))
        if not m.far: strip(m, xs, lambda x: ((top(x) - 0.08, z + sg * 0.04), (top(x), z + sg * 0.04)), (0, 0, sg))
        m.use('inner'); strip(m, xs, lambda x: ((deck(x), z - sg * 0.3), (top(x), z - sg * 0.3)), (0, 0, -sg))
        # roof fascia
        m.use('cap'); strip(m, xs, lambda x: ((eave(x), z + sg * 0.25), (lid(x), z + sg * 0.25)), (0, 0, sg))
        # slim posts
        for i in range(8):
            x = 0.6 + i * (L - 1.2) / 7
            m.use('post').beam((x, top(x), z - sg * 0.12), (x, eave(x), z - sg * 0.12), 0.09, 0.09)
            if not m.far:
                m.use('dark').box(x - 0.09, top(x), z - sg * 0.12 - 0.09, x + 0.09, top(x) + 0.04, z - sg * 0.12 + 0.09, 'b')
        if not m.far:
            # handrail on brackets inside the parapet
            m.use('steel')
            for a, b in zip(xs[::2], xs[2::2]):
                m.tube((a, deck(a) + 0.95, z - sg * 0.4), (b, deck(b) + 0.95, z - sg * 0.4), 0.025, n=5)
        # height limit sign
        x = 10.5
        m.disc('height', (x, deck(x) - 0.25, z + sg * 0.03), (sg, 0, 0), 0.42)
    # floor, ceiling, roof
    m.use('floor'); strip(m, xs, lambda x: ((deck(x), -hw + 0.3), (deck(x), hw - 0.3)), (0, 1, 0))
    m.use('roof'); strip(m, xs, lambda x: ((lid(x), -hw - 0.25), (lid(x), hw + 0.25)), (0, 1, 0))
    zs = [-hw - 0.25, -1.0, 0, 1.0, hw + 0.25] if not m.far else [-hw - 0.25, hw + 0.25]
    m.use('ceiling')
    for z0, z1 in zip(zs, zs[1:]): strip(m, xs, lambda x: ((eave(x), z0), (eave(x), z1)), (0, -1, 0))
    # soffit: recessed panels between edge beams, with cross ribs
    m.use('soffit')
    if m.far: strip(m, xs, lambda x: ((soff(x), -hw), (soff(x), hw)), (0, -1, 0))
    else:
        strip(m, xs, lambda x: ((soff(x) + 0.22, -hw + 0.35), (soff(x) + 0.22, hw - 0.35)), (0, -1, 0))
        for sg in (-1, 1):
            m.use('rib')
            strip(m, xs, lambda x: ((soff(x), sg * hw), (soff(x), sg * (hw - 0.35))), (0, -1, 0))
            strip(m, xs, lambda x: ((soff(x), sg * (hw - 0.35)), (soff(x) + 0.22, sg * (hw - 0.35))), (0, 0, -sg))
        m.use('rib')
        for i in range(9):
            x = 4.3 + i * 1.75
            m.box(x - 0.1, soff(x) + 0.02, -hw + 0.35, x + 0.1, soff(x) + 0.3, hw - 0.35, 'tfk')
        for z in (-0.6, 0.6):
            for a, b in zip(xs, xs[1:]):
                if a >= 4.0: m.beam((a, soff(a) + 0.18, z), (b, soff(b) + 0.18, z), 0.08, 0.16)
    # downlights in two rows
    for i in range(8):
        x = 1.9 + i * 2.5
        for z in (-1.3, 1.3):
            y = eave(x)
            if not m.far: m.use('dark').lathe(x, y - 0.04, z, [(0.0, 0), (0.2, 0.0), (0.2, 0.05)], 8)
            m.use('lamp').lathe(x, y - 0.16, z, [(0.0, 0), (0.17, 0.03), (0.17, 0.13)], 8)
            m.lamp((x, y - 0.3, z), 0.9, 3.6)
    # end walls where the span meets each building
    m.use('dark')
    for x, d in ((0.4, 1), (L - 1.6, -1)):
        m.poly([(x, deck(x), -hw), (x, deck(x), hw), (x, eave(x), hw), (x, eave(x), -hw)], (d, 0, 0))


def robinson(m):
    """Straight clad truss span over Robinson Road. Local x runs from 120 Robinson toward the Afro Asia Building."""
    L, hw = 28.5, 2.1
    deck, top, eave, lid = 7.0, 8.2, 9.6, 10.3

    def soff(x):
        if x < 2.6: return 5.62
        if x < 3.6: return 5.62 + 0.5 * (x - 2.6)
        if x > L - 3.5: return 6.12 - 0.4 * min(1, x - (L - 3.5))
        return 6.12

    xs = [0, 2.6, 3.6, L - 3.5, L - 2.5, L]
    for sg in (-1, 1):
        z = sg * hw
        for a, b in zip(xs, xs[1:]): panels(m, a, b, z, sg, soff, lambda x: top, pitch=2.4, courses=3)
        panels(m, 0, L, z, sg, lambda x: eave, lambda x: lid, pitch=2.4, courses=1)
        m.use('cap').box(0, top - 0.02, z - sg * 0.3, L, top + 0.05, z + sg * 0.03, 'lr', step=6)
        m.use('clad2').grid((0, eave, z), (L, eave, z), (L, eave, z - sg * 0.35), (0, eave, z - sg * 0.35), (0, -1, 0), 6)
        # recessed dark glazing behind a Warren truss
        g = z - sg * 0.32
        m.use('glass').grid((0, top, g), (L, top, g), (L, eave, g), (0, eave, g), (0, 0, sg), 3)
        n = 9; w = (L - 1.0) / n
        m.use('truss')
        t = z - sg * 0.16
        m.box(0, top, t - 0.1, L, top + 0.14, t + 0.1, 'blr', step=6); m.box(0, eave - 0.14, t - 0.1, L, eave, t + 0.1, 'tlr', step=6)
        for i in range(n):
            a = 0.5 + i * w
            p, q = (a, top + 0.1, t), (a + w, eave - 0.1, t)
            if i % 2: p, q = (a, eave - 0.1, t), (a + w, top + 0.1, t)
            m.use('truss').beam(p, q, 0.16, 0.22, (0, 0, 1))
            if not m.far:
                lo = p if i % 2 == 0 else q
                m.use('rib').box(lo[0] - 0.25, top + 0.1, t - 0.1, lo[0] + 0.25, top + 0.3, t + 0.1, 'b')
        m.disc('height', (L * 0.5, deck - 0.2, z + sg * 0.03), (sg, 0, 0), 0.5)
    m.use('roof').grid((0, lid, -hw), (L, lid, -hw), (L, lid, hw), (0, lid, hw), (0, 1, 0), 8)
    m.use('clad2')
    if m.far: strip(m, xs, lambda x: ((soff(x), -hw), (soff(x), hw)), (0, -1, 0))
    else:
        # flat clad soffit in bays with shadow joints
        for a, b in zip(xs, xs[1:]):
            k = max(1, round((b - a) / 2.4))
            for i in range(k):
                p, q = a + (b - a) * i / k, a + (b - a) * (i + 1) / k
                m.use('joint').poly([(p, soff(p) + 0.03, -hw), (q, soff(q) + 0.03, -hw), (q, soff(q) + 0.03, hw), (p, soff(p) + 0.03, hw)], (0, -1, 0))
                for z0, z1 in ((-hw, -0.7), (-0.7, 0.7), (0.7, hw)):
                    m.use(m.r.choice(['clad2', 'clad3']), m.r.uniform(0.93, 1.0))
                    m.poly([(p + 0.02, soff(p), z0 + 0.02), (q - 0.02, soff(q), z0 + 0.02), (q - 0.02, soff(q), z1 - 0.02), (p + 0.02, soff(p), z1 - 0.02)], (0, -1, 0))
    for i in range(7): m.lamp((2 + i * 4, 8.9, 0), 0.6, 3.5, 0.0)


def bridge(m):
    # McCallum span leaves the collar of 120 Robinson heading along -u.
    m.at(-2.6, 0, 26.6, math.pi); mccallum(m)
    # Robinson span heads along +v.
    m.at(1.9, 0, 28.3, -math.pi / 2); robinson(m)
    m.home()
    # Landing that wraps the building's collar and joins both spans.
    u0, u1, v0, v1, y0, y1 = -3.15, 4.1, 24.1, 29.0, 5.55, 9.75
    m.use('clad2', 1.2).box(u0, y0, v0, u1, y1, v1, bev=0.04)
    m.use('clad2', 1.2).box(-0.3, y1 - 0.1, v0, u1, 10.35, v1, 'b', bev=0.04)
    if not m.far:
        m.use('joint')
        for y in (6.6, 7.65, 8.7):
            m.box(u0 - 0.01, y, v0 - 0.01, u0 + 0.01, y + 0.03, v1 + 0.01, 'tb')
            m.box(u0, y, v1 - 0.01, u1, y + 0.03, v1 + 0.01, 'tb')
        for u in (-1.6, 0.0, 1.6, 3.0): m.box(u, y0, v1 - 0.01, u + 0.03, y1, v1 + 0.01, 'tb')
        for v in (25.7, 27.4): m.box(u0 - 0.01, y0, v, u0 + 0.01, y1, v + 0.03, 'tb')


# ---------------------------------------------------------------- verges

def wob(x, z, L, amp, seed=0.0):
    """Noise that repeats every L metres along x."""
    a = 2 * math.pi * x / L
    return amp * noise.noise(Vector((math.cos(a) * L / 6.28 * 0.9 + seed, math.sin(a) * L / 6.28 * 0.9, z * 1.3 + seed)))


def edging(m, L, z, h=0.3):
    """Low concrete edging blocks along the back of a bed."""
    if m.far:
        m.use('kerb').box(0, -0.2, z, L, h, z + 0.12, 'blr'); return
    n = round(L / 1.0)
    for i in range(n):
        x = i * L / n
        m.use('kerb', m.r.uniform(0.85, 1.08)).prism([(z, -0.2), (z, h - 0.02), (z + 0.02, h), (z + 0.1, h), (z + 0.12, h - 0.02), (z + 0.12, -0.2)], x + 0.006, x + L / n - 0.006, caps=False, closed=False, step=9)


def mound(m, L=6.0, W=2.4, H=0.42, back=3.0, walk='slab'):
    """Mounded soil bed behind the kerb, with a footway behind it."""
    z0 = 0.28
    prof = lambda t: 0.2 + H * math.sin(math.pi * min(1, t * 1.05)) ** 0.8
    nu, nv = (12, 6) if not m.far else (3, 3)
    m.use('leaf').sheet(nu, nv, lambda a, b: (a * L, prof(b) - 0.04 + wob(a * L, b * W, L, 0.08) * math.sin(math.pi * b), z0 + b * W))
    edging(m, L, z0 + W - 0.05, 0.3)
    if back > 0:
        m.use(walk).grid((0, 0.24, z0 + W), (L, 0.24, z0 + W), (L, 0.2, z0 + W + back), (0, 0.2, z0 + W + back), (0, 1, 0), 1.5)
        m.use('kerb').grid((0, -0.3, z0 + W + back), (L, -0.3, z0 + W + back), (L, 0.2, z0 + W + back), (0, 0.2, z0 + W + back), (0, 0, 1), 6)


def lawn(m, L=6.0, W=3.2, path=2.0, front=1.0):
    """Paved strip at the kerb, a lawn and a brick footway behind, as outside GB Building."""
    z0, y = 0.28, 0.22
    m.use('brick').grid((0, y, z0), (L, y, z0), (L, y, z0 + front), (0, y, z0 + front), (0, 1, 0), 1.5)
    a = z0 + front
    m.use('kerb').box(0, y - 0.1, a, L, y + 0.03, a + 0.1, 'blr', step=3)
    m.use('lawn').sheet(6 if not m.far else 2, 4 if not m.far else 1, lambda u, v: (u * L, y + 0.02 + 0.08 * math.sin(math.pi * v) + wob(u * L, v * W, L, 0.03), a + 0.1 + v * W))
    b = a + 0.1 + W
    m.use('kerb').box(0, y - 0.1, b, L, y + 0.03, b + 0.1, 'blr', step=3)
    m.use('brick').grid((0, y, b + 0.1), (L, y, b + 0.1), (L, y + 0.02, b + 0.1 + path), (0, y + 0.02, b + 0.1 + path), (0, 1, 0), 1.5)
    m.use('kerb').grid((0, -0.3, b + 0.1 + path), (L, -0.3, b + 0.1 + path), (L, y + 0.02, b + 0.1 + path), (0, y + 0.02, b + 0.1 + path), (0, 0, 1), 6)


def walk(m, L=6.0, W=3.0, mat='slab'):
    m.use(mat).grid((0, 0.22, 0.28), (L, 0.22, 0.28), (L, 0.2, 0.28 + W), (0, 0.2, 0.28 + W), (0, 1, 0), 1.5)
    m.use('kerb').grid((0, -0.3, 0.28 + W), (L, -0.3, 0.28 + W), (L, 0.2, 0.28 + W), (0, 0.2, 0.28 + W), (0, 0, 1), 6)


def endcap(m, W=2.4, H=0.42):
    """Rounded nose closing a bed; the bed lies toward +x."""
    z0, c = 0.28, 0.28 + W / 2
    R = min(1.2, W / 2)
    def f(a, b):
        ang = (a - 0.5) * math.pi
        r = 1 - b
        return (0.05 - math.cos(ang) * R * r, 0.15 + (H + 0.05) * math.sin(b * math.pi / 2) ** 0.8, c + math.sin(ang) * W / 2 * r)
    m.use('leaf').sheet(8 if not m.far else 4, 4 if not m.far else 2, f)
    # kerb around the nose
    n = 8 if not m.far else 4
    m.use('kerb')
    for i in range(n):
        p = [f(k / n, 0) for k in (i, i + 1)]
        o = (-math.cos((i / n - 0.5) * math.pi), 0, math.sin((i / n - 0.5) * math.pi))
        m.poly([(p[0][0], -0.3, p[0][2]), (p[1][0], -0.3, p[1][2]), (p[1][0], 0.2, p[1][2]), (p[0][0], 0.2, p[0][2])], o)


# ---------------------------------------------------------------- furniture

def beacon(m):
    """Zebra crossing beacon: banded post with an amber globe."""
    m.use('concrete').lathe(0, 0, 0, [(0.16, -0.2), (0.14, 0.06), (0.08, 0.08)], 10)
    m.use('black').tube((0, 0.05, 0), (0, 2.75, 0), 0.055, n=10)
    for i in range(4):
        y = 0.75 + i * 0.5
        m.use('yellow').tube((0, y, 0), (0, y + 0.25, 0), 0.06, n=10)
    m.use('black').lathe(0, 2.7, 0, [(0.06, 0), (0.12, 0.08), (0.13, 0.12)], 10)
    prof = [(0.19 * math.sin(math.pi * k / 8) + 0.001, 0.19 - 0.19 * math.cos(math.pi * k / 8)) for k in range(9)]
    m.use('amber').lathe(0, 2.78, 0, prof if not m.far else prof[::2], 14)


def bollard(m):
    """Grey post with a yellow and black chevron band, as along the Frasers Tower stop."""
    m.use('grey').box(-0.08, -0.2, -0.08, 0.08, 1.0, 0.08, 'b', bev=0.015)
    m.use('dark').box(-0.1, -0.05, -0.1, 0.1, 0.03, 0.1, 'b')
    for (rx, rz) in ((1, 0), (0, -1), (-1, 0), (0, 1)):
        n = Vector((rx, 0, rz)).cross(Vector((0, 1, 0)))
        m.sign('chev', n * 0.084 + Vector((0, 0.8, 0)), (rx, 0, rz), 0.13, 0.26)


def steelpost(m, h=0.95):
    """Stainless bollard."""
    m.use('steel').lathe(0, 0, 0, [(0.07, -0.2), (0.07, h - 0.05), (0.05, h), (0.0, h + 0.01)], 10)
    m.use('dark').tube((0, h - 0.2, 0), (0, h - 0.14, 0), 0.073, n=10)
    if not m.far: m.use('steel').lathe(0, 0, 0, [(0.11, 0), (0.11, 0.015), (0.07, 0.02)], 10)


def litter(m, x=0.0, z=0.0):
    m.use('green').lathe(x, 0, z, [(0.24, -0.1), (0.27, 0.05), (0.28, 0.85), (0.3, 0.88), (0.3, 0.95)], 12)
    m.use('green', 0.8).lathe(x, 0, z, [(0.3, 0.95), (0.2, 1.02), (0.0, 1.04)], 12)
    if not m.far: m.use('black').box(x - 0.12, 0.68, z - 0.29, x + 0.12, 0.8, z - 0.25, 'k')


def cabinet(m):
    """Roadside control cabinet on a concrete plinth."""
    m.use('concrete').box(-0.75, -0.3, -0.4, 0.75, 0.2, 0.4, 'b', bev=0.02)
    m.use('cab').box(-0.6, 0.2, -0.28, 0.6, 1.55, 0.28, 'b', bev=0.02)
    m.use('grey').box(-0.65, 1.55, -0.33, 0.65, 1.62, 0.33, bev=0.015)
    if m.far: return
    m.use('joint').box(-0.01, 0.28, -0.285, 0.01, 1.48, -0.27, 'k')
    for x in (-0.3, 0.3):
        for i in range(5): m.use('dark').box(x - 0.15, 0.4 + i * 0.05, -0.29, x + 0.15, 0.42 + i * 0.05, -0.27, 'k')
        m.use('steel').box(x * 0.25 - 0.015, 0.85, -0.31, x * 0.25 + 0.015, 1.0, -0.28, 'k')
    m.sign('warn', (-0.3, 1.2, -0.285), (1, 0, 0), 0.18, 0.18)


def giveway(m):
    """Give way sign facing approaching traffic (-x)."""
    m.use('steel').tube((0, -0.2, 0), (0, 2.9, 0), 0.04, n=8, cap=True)
    c, r, up = Vector((-0.06, 2.55, 0)), Vector((0, 0, 1)), Vector((0, 1, 0))
    x0, y0, x1, y1 = CELLS['give']
    tri = [(0.02, 0.1), (0.98, 0.1), (0.5, 0.95)]
    P = [c + r * (u - 0.5) * 0.95 + up * (0.5 - v) * 0.95 for u, v in tri]
    m.use('sign').poly(P, (-1, 0, 0), uv=[((x0 + u * 128) / 1024, 1 - (y0 + v * 128) / 512) for u, v in tri])
    m.use('grey').poly([p + Vector((0.02, 0, 0)) for p in P], (1, 0, 0))


def streetsign(m):
    m.use('steel').tube((0, -0.2, 0), (0, 3.0, 0), 0.04, n=8, cap=True)
    m.use('grey').box(-0.02, 2.7, -0.6, 0.02, 3.0, 0.6)
    m.sign('street', (-0.025, 2.85, 0), (0, 0, 1), 1.2, 0.3)
    m.sign('street', (0.025, 2.85, 0), (0, 0, -1), 1.2, 0.3)


def stakes(m):
    """Three timber stakes and ties around a young tree."""
    for i in range(3):
        a = i * 2.094 + 0.3
        x, z = math.cos(a) * 0.45, math.sin(a) * 0.45
        m.use('wood').tube((x, -0.2, z), (x, 1.5, z), 0.035, n=5, cap=True)
        if not m.far:
            b = a + 2.094
            m.beam((x, 1.35, z), (math.cos(b) * 0.45, 1.35, math.sin(b) * 0.45), 0.03, 0.07)
            m.use('black').beam((x, 1.3, z), (x * 0.2, 1.3, z * 0.2), 0.03, 0.01)


def handrail(m, L=6.0):
    """Two-rail stainless handrail."""
    for y, r in ((0.95, 0.025), (0.6, 0.02)): m.use('steel').tube((0, y, 0), (L, y, 0), r, n=8)
    for i in range(5):
        x = 0.1 + i * (L - 0.2) / 4
        m.tube((x, -0.1, 0), (x, 0.95, 0), 0.025, n=6)


def taxi(m):
    """Taxi stand E08 outside GB Building: open steel shelter, lit advertising case and stand pole.
    Built for the right-hand side, so -x faces approaching traffic."""
    L, W, H = 6.0, 1.7, 2.55
    # paved bay
    m.use('brick').grid((-1.5, 0.0, -0.5), (L + 2.6, 0.0, -0.5), (L + 2.6, 0.0, W + 0.8), (-1.5, 0.0, W + 0.8), (0, 1, 0), 0.75)
    m.use('tactile').poly([(0.3, 0.01, -0.45), (1.5, 0.01, -0.45), (1.5, 0.01, 0.1), (0.3, 0.01, 0.1)], (0, 1, 0))
    # roof: shallow folded sheet with a front lip
    m.use('alu').prism([(-0.25, H + 0.02), (W + 0.2, H + 0.12), (W + 0.2, H + 0.18), (-0.25, H + 0.08)], -0.4, L + 0.4, step=1.0)
    m.use('frame').box(-0.42, H - 0.06, -0.28, L + 0.42, H + 0.1, -0.22, bev=0.01)
    m.use('ceiling').grid((-0.4, H + 0.0, -0.22), (L + 0.4, H + 0.0, -0.22), (L + 0.4, H + 0.1, W + 0.2), (-0.4, H + 0.1, W + 0.2), (0, -1, 0), 0.75)
    if not m.far:
        m.use('frame')
        for i in range(13):
            x = -0.3 + i * (L + 0.6) / 12
            m.beam((x, H + 0.1, -0.2), (x, H + 0.2, W + 0.15), 0.03, 0.03, (1, 0, 0))
    # posts front and back with cross beams
    for x in (0.1, L / 2, L - 0.1):
        for z in (0.15, W - 0.1):
            m.use('frame').box(x - 0.05, -0.2, z - 0.05, x + 0.05, H + 0.05, z + 0.05, 'bt', bev=0.01)
            if not m.far:
                m.use('dark').box(x - 0.1, 0, z - 0.1, x + 0.1, 0.02, z + 0.1, 'b')
                for dx in (-0.075, 0.075):
                    for dz in (-0.075, 0.075): m.use('steel').tube((x + dx, 0.02, z + dz), (x + dx, 0.045, z + dz), 0.012, n=4)
        m.use('frame').box(x - 0.04, H - 0.12, -0.2, x + 0.04, H + 0.05, W + 0.15, 't')
    m.use('frame').box(0.1, H - 0.14, W - 0.14, L - 0.1, H - 0.04, W - 0.06, step=2)
    # queue rails
    for z in (0.15, W - 0.1):
        m.use('steel').tube((1.8 if z < 1 else 0.1, 0.95, z), (L - 0.1, 0.95, z), 0.025, n=8)
        if not m.far: m.tube((1.8 if z < 1 else 0.1, 0.5, z), (L - 0.1, 0.5, z), 0.018, n=6)
    for x in (1.8, 4.4):
        m.use('frame').box(x - 0.04, -0.1, 0.11, x + 0.04, 1.0, 0.19, 'b')
    # information cases on the back line
    for x, cell in ((2.0, 'info'), (4.6, 'map')):
        w = 0.8 if cell == 'info' else 1.3
        m.use('grey').box(x - w / 2 - 0.05, 1.0, W - 0.16, x + w / 2 + 0.05, 2.25, W - 0.06, bev=0.01)
        m.sign(cell, (x, 1.62, W - 0.165), (1, 0, 0), w, 1.15 if cell == 'info' else 0.65, lit=True)
    # lights
    for x in (1.5, 4.5):
        m.use('lampc').box(x - 0.6, H - 0.02, 0.8, x + 0.6, H + 0.06, 0.9, 't')
        for d in (-0.4, 0.4): m.lamp((x + d, H - 0.2, 0.85), 0.9, 3.6)
    # advertising case downstream
    ax, az = L + 1.5, 0.75
    m.use('concrete').box(ax - 0.3, -0.2, az - 0.8, ax + 0.3, 0.15, az + 0.8, 'b', bev=0.02)
    m.use('dark').box(ax - 0.14, 0.15, az - 0.7, ax + 0.14, 2.45, az + 0.7, bev=0.03)
    m.use('steel').box(ax - 0.16, 2.45, az - 0.72, ax + 0.16, 2.52, az + 0.72, bev=0.01)
    m.sign('poster', (ax - 0.145, 1.38, az), (0, 0, 1), 1.2, 1.8, lit=True)
    m.sign('poster', (ax + 0.145, 1.38, az), (0, 0, -1), 1.2, 1.8, lit=True)
    m.lamp((ax - 0.7, 1.2, az), 0.5, 2.5, 0.3)
    # stand pole upstream
    px, pz = -1.0, -0.1
    m.use('steel').tube((px, -0.2, pz), (px, 3.1, pz), 0.04, n=8, cap=True)
    m.use('grey').box(px - 0.02, 2.5, pz - 0.3, px + 0.02, 3.1, pz + 0.3)
    m.sign('taxi', (px - 0.025, 2.8, pz), (0, 0, 1), 0.6, 0.6)
    m.sign('taxi', (px + 0.025, 2.8, pz), (0, 0, -1), 0.6, 0.6)
    m.use('grey').box(px - 0.02, 1.3, pz - 0.15, px + 0.02, 2.4, pz + 0.15)
    m.sign('plates', (px - 0.025, 1.85, pz), (0, 0, 1), 0.28, 1.08)


def stopfit(m):
    """Fittings added under the Frasers Tower shelter: light battens, an arrivals display and a lit floor.
    x runs along the shelter, z from its road edge inward."""
    L, W, H = 20.5, 3.2, 3.3
    m.use('slab').grid((0, 0, 0.1), (L, 0, 0.1), (L, 0, W), (0, 0, W), (0, 1, 0), 1.0)
    for i in range(8):
        x = 1.3 + i * 2.55
        m.use('dark').box(x - 0.7, H - 0.06, 2.0, x + 0.7, H, 2.16, 't')
        m.use('lampc').box(x - 0.65, H - 0.08, 2.03, x + 0.65, H - 0.06, 2.13, 't')
        m.lamp((x, H - 0.3, 2.0), 0.8, 4.2)



# ---------------------------------------------------------------- foliage

ASPECT = [1.0, 1.0, 1.0, 1.0, 0.99, 1.0, 1.14, 1.13, 1.6, 1.6, 1.22, 1.11, 1.08, 1.03, 2.29, 1.04]
UPV = Vector((0, 1, 0))


def basis(n, roll=0.0):
    n = n.normalized()
    r = UPV.cross(n)
    r = r.normalized() if r.length > 1e-3 else Vector((1, 0, 0))
    u = n.cross(r)
    c, s = math.cos(roll), math.sin(roll)
    return r * c + u * s, u * c - r * s


def crown(m, H, W, clear, shape, cells, n, seed, mat='card'):
    """A street tree: straight leader, whorls of branches and leaf masses on a shaped crown."""
    R = random.Random(seed); m.r = R
    m.use('bark').tube((0, -0.3, 0), (0, clear + 0.5, 0), 0.13, 0.1, 8)
    m.tube((0, clear + 0.5, 0), (0.05, H - 1.0, 0), 0.1, 0.03, 6)
    span = H - clear
    rad = lambda t: W / 2 * shape(min(1, max(0, t)))
    lean = Vector((R.uniform(-0.3, 0.3), 0, R.uniform(-0.3, 0.3)))
    axis = lambda y: Vector((0, y, 0)) + lean * ((y - clear) / span)

    def nrm(p):
        t = (p.y - clear) / span
        d = p - axis(p.y); d.y = 0
        d = d.normalized() if d.length > 1e-3 else Vector((1, 0, 0))
        return d + Vector((0, 0.35 + 0.6 * t, 0))

    def ao(p):
        t = min(1, max(0, (p.y - clear) / span))
        d = p - axis(p.y); d.y = 0
        f = min(1, d.length / max(0.3, rad(t)))
        return max(0.0, min(1.0, 0.1 + 0.65 * f + 0.3 * t))

    # shaded masses inside keep the crown from looking hollow
    for i in range(14 if not m.far else 8):
        t = (i + 0.5) / (14 if not m.far else 8) * 0.9
        a = i * 2.4; size = max(0.8, rad(t) * 1.7)
        rt = Vector((math.cos(a), 0, math.sin(a)))
        m.use(mat, 0.7).card(cells[-1], axis(clear + 0.4 + t * (span - 0.8)), rt, UPV, size, size, nrm, lambda p: 0.15)
    if not m.far:
        m.use('bark')
        for i in range(10):
            t = 0.05 + i * 0.06; a = i * 2.4
            y = clear + t * span; r = rad(t) * 0.7
            m.tube(axis(y), axis(y + 0.5) + Vector((math.cos(a) * r, 0, math.sin(a) * r)), 0.035, 0.015, 4)
    count = n if not m.far else n // 3
    for i in range(count):
        # area-weighted height
        while True:
            t = R.random()
            if R.random() < shape(t) + 0.12: break
        a = i * 2.39996 + R.uniform(-0.3, 0.3)
        lobe = 0.85 + 0.55 * noise.noise(Vector((math.cos(a) * 1.3 + seed * 3.1, t * 5, math.sin(a) * 1.3)))
        r = rad(t) * lobe * R.uniform(0.6, 0.92)
        out = Vector((math.cos(a), 0, math.sin(a)))
        c = axis(clear + 0.25 + t * (span - 0.5)) + out * r
        size = (R.uniform(1.0, 1.5) if not m.far else R.uniform(1.7, 2.1)) * (0.55 + 0.45 * min(1, shape(t) * 1.3))
        face = out + Vector((R.uniform(-0.8, 0.8), R.uniform(-0.2, 0.8), R.uniform(-0.8, 0.8)))
        rt, up = basis(face, R.uniform(-0.6, 0.6))
        cell = R.choice(cells)
        m.use(mat, R.uniform(0.85, 1.12)).card(cell, c, rt, up, size, size, nrm, ao)
        if not m.far and i % 2 == 0:
            # a second card across the first gives the mass depth from every side
            m.card(R.choice(cells), c, face.normalized(), up, size * 0.9, size * 0.9, nrm, ao)


cone = lambda t: (0.75 + 0.25 * t / 0.2) if t < 0.2 else max(0.05, (1 - (t - 0.2) / 0.8) ** 0.85)
oval = lambda t: max(0.08, math.sin(math.pi * (0.12 + 0.86 * t)) ** 0.7)


egg = lambda t: (0.6 + 0.4 * t / 0.3) if t < 0.3 else max(0.06, (1 - ((t - 0.3) / 0.7) ** 1.4) ** 0.8)


def gnetum(m, seed): crown(m, 8.5, 3.6 + 0.2 * (seed % 2), 1.8 + 0.15 * (seed % 3), egg if seed == 5 else cone, [0, 1, 2, 3, 4, 3, 4], 130, seed, 'cardd')
def keruntum(m, seed): crown(m, 6.5, 2.7 + 0.2 * (seed % 2), 2.0 + 0.2 * (seed % 3), egg if seed == 6 else oval, [1, 2, 3, 4, 5, 4], 90, seed)


def cover(m, kind, L, W, H, seed=3, tall=1.0):
    """Leaf cover over a mounded bed of the same size as `mound`."""
    R = random.Random(seed); m.r = R
    z0 = 0.28
    prof = lambda t: 0.2 + H * math.sin(math.pi * min(1, max(0, t) * 1.05)) ** 0.8
    mid = z0 + W / 2
    nrm = lambda p: Vector((0, 1.0, (p.z - mid) / (W / 2) * 0.9))
    ao = lambda p: max(0.2, min(1.0, 0.3 + (p.y - prof((p.z - z0) / W) + 0.15) * 1.6 / max(0.7, tall)))
    far = m.far
    if kind in ('strap', 'layered'):
        rows = max(2, round(W / 0.55))
        step = 0.42 if not far else 0.9
        for j in range(rows if not far else max(1, rows // 2)):
            t = (j + 0.5) / (rows if not far else max(1, rows // 2))
            x = R.uniform(0, step)
            while x < L:
                swell = 0.85 + 0.35 * noise.noise(Vector((x * 0.5 + seed, j * 0.7, 0)))
                h = R.uniform(0.55, 0.75) * swell * (0.85 + 0.35 * t) * tall
                cell = R.choice([6, 7, 8, 9, 8, 9])
                if kind == 'layered' and t > 0.55: cell = R.choice([10, 12, 15, 14]); h *= 1.35
                if far: h *= 1.15; cell = R.choice([8, 9]) if cell < 10 else cell
                w = h / tall * ASPECT[cell] * (1.5 if far else 1.15)
                a = R.uniform(-1.2, 1.2)
                rt = Vector((math.cos(a), 0, math.sin(a)))
                up = Vector((R.uniform(-0.15, 0.15), 1, (t - 0.5) * 0.9)).normalized()
                p = Vector((x, prof(t) - 0.12, z0 + t * W + R.uniform(-0.1, 0.1)))
                m.use('card', R.uniform(0.85, 1.15)).card(cell, p, rt, up, w, h, nrm, ao, base=True)
                x += step * R.uniform(0.8, 1.2)
    else:
        cells = {'hedge': [11, 13, 11, 10], 'shrub': [10, 12, 15, 10]}[kind]
        mat = 'cardg' if kind == 'hedge' else 'card'
        top = (0.45 if kind == 'hedge' else 0.5) * tall
        rows = max(2, round(W / 0.5))
        step = 0.4 if not far else 0.8
        for j in range(rows):
            t = (j + 0.5) / rows
            x = R.uniform(0, step)
            while x < L:
                swell = 1 + (0.12 if kind == 'hedge' else 0.4) * noise.noise(Vector((x * 0.6 + seed, j, 1)))
                size = R.uniform(0.55, 0.72) * swell * (1.6 if far else 1) * (0.5 + 0.5 * tall)
                edge = (t - 0.5) * 2
                c = Vector((x, prof(t) + top * 0.45 * swell - 0.1 * abs(edge), z0 + t * W))
                a = R.uniform(0, math.pi)
                cell = R.choice(cells)
                m.use(mat, R.uniform(0.85, 1.12))
                for q in ((0, 1.57) if not far else (0,)):
                    rt = Vector((math.cos(a + q), 0, math.sin(a + q)))
                    up = Vector((R.uniform(-0.3, 0.3), 1, edge * 0.4 + R.uniform(-0.3, 0.3))).normalized()
                    m.card(cell, c, rt, up, size * ASPECT[cell], size, nrm, ao)
                x += step * R.uniform(0.8, 1.2)


# name: (builder, length, tiled, ground)
MODELS = {
    'bridge': (bridge, 0, False, False),
    'mound': (lambda m: mound(m), 6.0, True, True),
    'moundcap': (lambda m: endcap(m), 0, False, True),
    'narrow': (lambda m: mound(m, W=1.1, H=0.18, back=0), 6.0, True, True),
    'narrowcap': (lambda m: endcap(m, 1.1, 0.18), 0, False, True),
    'mid': (lambda m: mound(m, W=1.8, H=0.3, back=0), 6.0, True, True),
    'midcap': (lambda m: endcap(m, 1.8, 0.3), 0, False, True),
    'lawn': (lambda m: lawn(m), 6.0, True, True),
    'walk': (lambda m: walk(m), 6.0, True, True),
    'walkb': (lambda m: walk(m, mat='brick'), 6.0, True, True),
    'beacon': (beacon, 0, False, True),
    'bollard': (bollard, 0, False, True),
    'steelpost': (steelpost, 0, False, True),
    'bin': (lambda m: litter(m), 0, False, True),
    'cabinet': (cabinet, 0, False, True),
    'giveway': (giveway, 0, False, True),
    'streetsign': (streetsign, 0, False, True),
    'stakes': (stakes, 0, False, True),
    'handrail': (lambda m: handrail(m), 6.0, False, True),
    'taxi': (taxi, 6.0, False, True),
    'stopfit': (stopfit, 20.5, False, True),
    'gnetum0': (lambda m: gnetum(m, 1), 0, False, True),
    'gnetum1': (lambda m: gnetum(m, 2), 0, False, True),
    'gnetum2': (lambda m: gnetum(m, 5), 0, False, True),
    'keruntum0': (lambda m: keruntum(m, 3), 0, False, True),
    'keruntum1': (lambda m: keruntum(m, 4), 0, False, True),
    'keruntum2': (lambda m: keruntum(m, 6), 0, False, True),
}
for bed, (W, H) in {'mound': (2.4, 0.42), 'mid': (1.8, 0.3), 'narrow': (1.1, 0.18)}.items():
    for kind in ('strap', 'layered', 'hedge', 'shrub'):
        MODELS[f'{bed}-{kind}'] = ((lambda k, W, H: lambda m: cover(m, k, 6.0, W, H))(kind, W, H), 6.0, True, True)
        if bed == 'narrow': MODELS[f'{bed}-{kind}-low'] = ((lambda k, W, H: lambda m: cover(m, k, 6.0, W, H, 8, 0.55))(kind, W, H), 6.0, True, True)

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
                g = M(); g.poly([(-20, -0.03, -20), (40, -0.03, -20), (40, -0.03, 20), (-20, -0.03, 20)], (0, 1, 0)); extra.append(make('ground', g))
            if tiled: extra += [make('n0', m, -L), make('n1', m, L)]
            for o in [ob, *extra]:
                if o.name != 'ground': o['cards'] = 1
            ao, li = bake(ob, extra, m.lamps, m.cards)
            verts, idx = export(m, ob, ao, li)
            key = name + ('_far' if far else '')
            head['models'][key] = {'v': len(verts), 'i': len(idx), 'o': len(blob), 'len': L}
            for p, n, a, e, tone, mi, tc in verts:
                blob += struct.pack('<3f3bB4B2e', *p, *[max(-127, min(127, round(c * 127))) for c in n], mi, q8(a), q8(e / 2), min(255, tone), 0, *tc)
            if len(verts) >= 65536: sys.exit('too big: ' + key)
            blob += struct.pack(f'<{len(idx)}H', *idx)
            blob += b'\0' * (-len(blob) % 4)
            print(f'MODEL {key} verts {len(verts)} tris {len(idx) // 3} ao {sum(ao) / len(ao):.2f} light {max(li):.2f}', flush=True)
            for o in [ob, *extra]:
                me = o.data; bpy.data.objects.remove(o); bpy.data.meshes.remove(me)
    h = json.dumps(head).encode(); h += b' ' * (-len(h) % 4)
    os.makedirs(os.path.dirname(os.path.abspath(OUT)), exist_ok=True)
    with open(OUT, 'wb') as f: f.write(gzip.compress(struct.pack('<4sI', b'CCLB', len(h)) + h + bytes(blob), 9, mtime=0))
    print('WROTE', OUT, os.path.getsize(OUT))


main()
