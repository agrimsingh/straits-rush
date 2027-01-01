"""Builds the Bayfront Avenue streetscape models in Blender and bakes occlusion and each model's own light.

  blender -b --factory-startup -P build.py -- <out.bin> [preview dir]

Model space: x along the street, y up, z away from the road. Each model is built near and far.
Output is one gzip-compressed pack read by pack.ts.
"""
import bpy, bmesh, gzip, json, math, os, random, struct, sys
from mathutils import Vector, Matrix, noise
from mathutils.bvhtree import BVHTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from cells import uv as cell

args = sys.argv[sys.argv.index('--') + 1:]
OUT = args[0]
PREVIEW = args[1] if len(args) > 1 else None

# kinds: 0 scanned, 1 weathered, 2 lamp, 3 sign, 4 leaf card, 5 leaf mass, 6 lit sign, 7 glass
# name: (scan, srgb colour, roughness, metalness, kind, emission)
MATS = {
    'white': ('painted-metal', 0xc9c9c6, 0.45, 0.0, 1, 0),
    'white2': ('painted-metal', 0xb8b8b5, 0.5, 0.0, 1, 0),
    'soffit': ('paint', 0xd2d2cf, 0.6, 0.0, 0, 0),
    'soffit2': ('paint', 0xc6c6c3, 0.6, 0.0, 0, 0),
    'rim': ('painted-metal', 0xaeaeab, 0.5, 0.0, 1, 0),
    'rim2': ('painted-metal', 0x9e9e9b, 0.55, 0.0, 1, 0),
    'reveal': ('steel-dark', 0x55585a, 0.5, 0.3, 0, 0),
    'roof': ('roof', 0x8a8c8c, 0.7, 0.0, 0, 0),
    'sheet': ('aluminium', 0x9da2a6, 0.45, 0.5, 0, 0),
    'grey': ('painted-metal', 0x7c8186, 0.45, 0.2, 1, 0),
    'grey2': ('painted-metal', 0x5c6166, 0.5, 0.2, 1, 0),
    'fascia': ('aluminium', 0xa3a7aa, 0.4, 0.5, 1, 0),
    'fascia2': ('painted-metal', 0x6d7276, 0.45, 0.3, 0, 0),
    'steel': ('steel-brushed', 0xb4b8ba, 0.3, 0.9, 0, 0),
    'galv': ('brushed-metal', 0x9a9ea0, 0.45, 0.7, 1, 0),
    'dark': ('steel-dark', 0x3a3d40, 0.45, 0.4, 0, 0),
    'black': ('paint', 0x2a2b2c, 0.6, 0.0, 0, 0),
    'perf': ('perforated', 0x9a9ea0, 0.4, 0.7, 0, 0),
    'louvre': ('louvre', 0x6a6e72, 0.5, 0.4, 0, 0),
    'pave': ('granite', 0x85847f, 0.5, 0.0, 1, 0),
    'pave2': ('granite-grain', 0x6f6e6c, 0.6, 0.0, 1, 0),
    'edge': ('granite-grain', 0x77756f, 0.65, 0.0, 1, 0),
    'tactile': ('paving', 0xc8a23a, 0.7, 0.0, 0, 0),
    'concrete': ('concrete', 0xa09d96, 0.85, 0.0, 1, 0),
    'wall': ('concrete-white', 0xbab6ad, 0.8, 0.0, 1, 0),
    'coping': ('granite-grain', 0xa6a29a, 0.6, 0.0, 1, 0),
    'plinth': ('granite-honed', 0x4a4846, 0.4, 0.0, 0, 0),
    'soil': ('soil', 0x4e3c2e, 0.95, 0.0, 0, 0),
    'bark': ('bark', 0x6a5a4a, 0.9, 0.0, 0, 0),
    'trunk': ('bark', 0x6e665a, 0.9, 0.0, 0, 0),
    'cabinet': ('painted-metal', 0xa4a8a6, 0.5, 0.2, 1, 0),
    'cabinet2': ('painted-metal', 0x6f7a72, 0.5, 0.2, 1, 0),
    'bin': ('painted-metal', 0x2f7a72, 0.45, 0.1, 1, 0),
    'bin2': ('painted-metal', 0x6c7074, 0.45, 0.2, 1, 0),
    'hoard': ('painted-metal', 0x8e9296, 0.55, 0.1, 1, 0),
    'hoard2': ('painted-metal', 0x4f6a5a, 0.55, 0.1, 1, 0),
    'hoard3': ('painted-metal', 0x6f86a0, 0.55, 0.1, 1, 0),
    'signback': ('aluminium', 0x8c9094, 0.5, 0.5, 0, 0),
    'glass': ('spandrel', 0x2c3a40, 0.08, 0.3, 7, 0),
    'lamp': ('paint', 0xfff6ec, 0.4, 0.0, 2, 7.0),
    'lampw': ('paint', 0xffc88a, 0.4, 0.0, 2, 6.0),
    'lampc': ('paint', 0xdce8ff, 0.4, 0.0, 2, 8.0),
    'amber': ('paint', 0xff9a20, 0.3, 0.0, 2, 1.2),
    'sign': ('paint', 0xffffff, 0.4, 0.0, 3, 0.10),
    'litsign': ('paint', 0xffffff, 0.3, 0.0, 6, 0.42),
    'refl': ('paint', 0xffffff, 0.35, 0.0, 3, 0.16),
    'crown': ('bark', 0x5d6a40, 0.7, 0.0, 0, 0),
    # foliage tints over the neutral leaf atlas
    'red': ('foliage', 0x6a4440, 0.6, 0, 4, 0),
    'red2': ('foliage', 0x76544a, 0.6, 0, 4, 0),
    'wine': ('foliage', 0x583c3a, 0.6, 0, 4, 0),
    'green': ('foliage', 0x5c7440, 0.6, 0, 4, 0),
    'green2': ('foliage', 0x4a6238, 0.6, 0, 4, 0),
    'lime': ('foliage', 0x6c7a46, 0.6, 0, 4, 0),
    'olive': ('foliage', 0x6e6c4c, 0.6, 0, 4, 0),
    'straw': ('foliage', 0x847e66, 0.7, 0, 4, 0),
    'silver': ('foliage', 0x66785e, 0.6, 0, 4, 0),
    'silver2': ('foliage', 0x566a4e, 0.6, 0, 4, 0),
    'pink': ('foliage', 0x7e5250, 0.6, 0, 4, 0),
    'bloom': ('foliage', 0x8a8a60, 0.6, 0, 4, 0),
    'mred': ('foliage', 0x4e3836, 0.8, 0, 5, 0),
    'mgreen': ('foliage', 0x42562f, 0.8, 0, 5, 0),
    'molive': ('foliage', 0x56543a, 0.8, 0, 5, 0),
}
MID = {k: i for i, k in enumerate(MATS)}
KIND = [v[4] for v in MATS.values()]
V3 = Vector
UP = V3((0, 1, 0))


class M:
    """Faces with per-corner normals and uvs."""

    def __init__(s, far=False, seed=7):
        s.v, s.n, s.t, s.f, s.m = [], [], [], [], []
        s.far = far
        s.mat = 'white'
        s.r = random.Random(seed)
        s.T = Matrix.Identity(4)
        s.lights = []  # (pos, dir, k, range, cone)
        s.tint = 0xfff0e0
        s.bounce = 0.0
        s.shape = None  # scales the model's own light at a point
        s.wash = None  # light washed across a soffit from its cove, added at a point

    def use(s, m):
        s.mat = m
        return s

    def vert(s, p, n, t=(0, 0)):
        s.v.append(s.T @ V3(p)); s.n.append((s.T.to_3x3() @ V3(n)).normalized()); s.t.append(t)
        return len(s.v) - 1

    def face(s, idx):
        s.f.append(tuple(idx)); s.m.append(MID[s.mat])

    def poly(s, pts, out=None):
        P = [V3(p) for p in pts]
        n = V3()
        for i in range(len(P)):
            a, b = P[i], P[(i + 1) % len(P)]
            n += V3(((a.y - b.y) * (a.z + b.z), (a.z - b.z) * (a.x + b.x), (a.x - b.x) * (a.y + b.y)))
        if n.length < 1e-10: return
        n.normalize()
        if out is not None and n.dot(V3(out)) < 0: P.reverse(); n = -n
        s.face([s.vert(p, n) for p in P])

    def grid(s, a, b, c, d, out, step=0.6):
        """Quad a-b-c-d split so baked light has vertices to live on."""
        a, b, c, d = map(V3, (a, b, c, d))
        if s.far: step = max(step * 3, 1.5)
        nu = max(1, min(16, round((b - a).length / step))); nv = max(1, min(12, round((d - a).length / step)))
        n = (b - a).cross(d - a)
        if n.length < 1e-10: n = (c - b).cross(d - b)
        if n.length < 1e-10: return
        n.normalize(); flip = n.dot(V3(out)) < 0
        if flip: n = -n
        at = lambda u, v: a.lerp(b, u).lerp(d.lerp(c, u), v)
        I = [[s.vert(at(i / nu, j / nv), n) for j in range(nv + 1)] for i in range(nu + 1)]
        for i in range(nu):
            for j in range(nv):
                q = [I[i][j], I[i + 1][j], I[i + 1][j + 1], I[i][j + 1]]
                s.face(q[::-1] if flip else q)

    def box(s, x0, y0, z0, x1, y1, z1, skip='', bev=0.0, step=1.2):
        x0, x1 = min(x0, x1), max(x0, x1); y0, y1 = min(y0, y1), max(y0, y1); z0, z1 = min(z0, z1), max(z0, z1)
        if bev > 0 and not s.far:
            return s.bevel(x0, y0, z0, x1, y1, z1, bev, skip, step)
        F = {'b': ([(x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1)], (0, -1, 0)),
             't': ([(x0, y1, z0), (x1, y1, z0), (x1, y1, z1), (x0, y1, z1)], (0, 1, 0)),
             'f': ([(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0)], (0, 0, -1)),
             'k': ([(x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)], (0, 0, 1)),
             'l': ([(x0, y0, z0), (x0, y0, z1), (x0, y1, z1), (x0, y1, z0)], (-1, 0, 0)),
             'r': ([(x1, y0, z0), (x1, y0, z1), (x1, y1, z1), (x1, y1, z0)], (1, 0, 0))}
        for k, (q, n) in F.items():
            if k not in skip: s.grid(*q, n, step)

    def bevel(s, x0, y0, z0, x1, y1, z1, b, skip, step):
        """Chamfered box from bmesh, long faces subdivided for the bake."""
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1)
        c = V3(((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)); h = V3((x1 - x0, y1 - y0, z1 - z0))
        for v in bm.verts: v.co = V3((v.co.x * h.x, v.co.y * h.y, v.co.z * h.z))
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=min(b, min(h) * 0.3), segments=1, affect='EDGES')
        for ax in range(3):
            k = min(10, int(h[ax] / step))
            if k >= 2:
                E = [e for e in bm.edges if abs((e.verts[1].co - e.verts[0].co)[ax]) > h[ax] * 0.8]
                bmesh.ops.subdivide_edges(bm, edges=E, cuts=k - 1, use_grid_fill=True)
        bm.normal_update()
        names = {'b': (0, -1, 0), 't': (0, 1, 0), 'f': (0, 0, -1), 'k': (0, 0, 1), 'l': (-1, 0, 0), 'r': (1, 0, 0)}
        for f in bm.faces:
            if any(f.normal.dot(V3(names[k])) > 0.99 for k in skip): continue
            s.poly([v.co + c for v in f.verts], f.normal)
        bm.free()

    def tube(s, a, b, r, r2=None, n=8, cap=False, seg=1.0):
        a, b = V3(a), V3(b); r2 = r if r2 is None else r2
        if s.far: n = min(n, 4); seg = 99
        L = (b - a).length; d = (b - a) / L
        u = d.cross(UP if abs(d.y) < 0.9 else V3((1, 0, 0))).normalized(); w = d.cross(u)
        ring = [(u * math.cos(2 * math.pi * i / n + 0.4) + w * math.sin(2 * math.pi * i / n + 0.4)) for i in range(n)]
        K = max(1, min(8, round(L / seg)))
        R = [[s.vert(a + d * (L * k / K) + q * (r + (r2 - r) * k / K), q) for q in ring] for k in range(K + 1)]
        for k in range(K):
            for i in range(n):
                j = (i + 1) % n
                s.face([R[k][i], R[k][j], R[k + 1][j], R[k + 1][i]])
        if cap and not s.far: s.poly([b + q * r2 for q in ring], d)

    def lathe(s, x, y, z, prof, n=10):
        if s.far: n = 5
        for k in range(len(prof) - 1):
            (ra, ha), (rb, hb) = prof[k], prof[k + 1]
            dr, dh = rb - ra, hb - ha; l = math.hypot(dr, dh) or 1
            A, B = [], []
            for i in range(n):
                c, sn = math.cos(2 * math.pi * i / n), math.sin(2 * math.pi * i / n)
                nn = (c * dh / l, -dr / l, sn * dh / l)
                A.append(s.vert((x + ra * c, y + ha, z + ra * sn), nn)); B.append(s.vert((x + rb * c, y + hb, z + rb * sn), nn))
            for i in range(n):
                j = (i + 1) % n
                s.face([A[i], B[i], B[j], A[j]])

    def prism(s, prof, x0, x1, caps=True, step=1.0, closed=True):
        """Extrude a (z, y) outline along x."""
        area = sum(prof[i][0] * prof[(i + 1) % len(prof)][1] - prof[(i + 1) % len(prof)][0] * prof[i][1] for i in range(len(prof)))
        sg = 1 if area > 0 else -1
        N = len(prof) if closed else len(prof) - 1
        for i in range(N):
            (za, ya), (zb, yb) = prof[i], prof[(i + 1) % len(prof)]
            out = (0, -(zb - za) * sg, (yb - ya) * sg)
            s.grid((x0, ya, za), (x1, ya, za), (x1, yb, zb), (x0, yb, zb), out, step)
        if caps and closed:
            s.poly([(x0, y, z) for z, y in prof], (-1, 0, 0)); s.poly([(x1, y, z) for z, y in prof], (1, 0, 0))

    def beam(s, a, b, w, h, side=None, caps=False):
        """Rectangular member from a to b."""
        a, b = V3(a), V3(b); d = (b - a).normalized()
        u = V3(side) if side else d.cross(UP if abs(d.y) < 0.9 else V3((1, 0, 0)))
        u = (u - d * u.dot(d)).normalized(); w2 = d.cross(u)
        C = [u * w / 2 + w2 * h / 2, -u * w / 2 + w2 * h / 2, -u * w / 2 - w2 * h / 2, u * w / 2 - w2 * h / 2]
        for i in range(4):
            p, q = C[i], C[(i + 1) % 4]
            s.grid(a + p, b + p, b + q, a + q, (p + q) / 2, 1.0)
        if caps: s.poly([a + c for c in C], -d); s.poly([b + c for c in C], d)

    def pic(s, name, c, right, up, w, h, flip=False):
        """Atlas picture centred on c. `right` is the viewer's right."""
        c, R, U = V3(c), V3(right).normalized(), V3(up).normalized()
        n = R.cross(U)
        u0, v0, u1, v1 = cell(name)
        if flip: u0, u1 = u1, u0
        q = [(-1, -1, u0, v0), (1, -1, u1, v0), (1, 1, u1, v1), (-1, 1, u0, v1)]
        s.face([s.vert(c + R * (a * w / 2) + U * (b * h / 2), n, (u, v)) for a, b, u, v in q])

    def card(s, name, c, R, U, w, h, nrm, both=True, sub=None):
        """Leaf card. nrm(p) gives the shading normal."""
        c, R, U = V3(c), V3(R), V3(U)
        u0, v0, u1, v1 = sub or cell(name)
        if s.r.random() < 0.5: u0, u1 = u1, u0
        I = []
        for a, b, u, v in [(-1, -1, u0, v0), (1, -1, u1, v0), (1, 1, u1, v1), (-1, 1, u0, v1)]:
            p = c + R * (a * w / 2) + U * (b * h / 2)
            I.append(s.vert(p, nrm(p), (u, v)))
        s.face(I)
        if both: s.face(I[::-1])

    def light(s, p, k, rng=7.0, d=(0, -1, 0), cone=1.3):
        s.lights.append((s.T @ V3(p), (s.T.to_3x3() @ V3(d)).normalized(), k, rng, cone))

    def at(s, x, y, z, yaw=0.0):
        s.T = Matrix.Translation((x, y, z)) @ Matrix.Rotation(yaw, 4, 'Y')

    def home(s):
        s.T = Matrix.Identity(4)


# ---------- parts ----------

def bolts(m, x, y, z, r, n=4):
    if m.far: return
    keep = m.mat
    m.use('steel')
    for i in range(n):
        a = i * 2 * math.pi / n + 0.78
        px, pz = x + math.cos(a) * r, z + math.sin(a) * r
        m.tube((px, y, pz), (px, y + 0.03, pz), 0.016, n=5, cap=True)
    m.use(keep)


def post(m, x, z, h, w=0.14, mat='white', base=True):
    """Square steel post on a bolted base plate."""
    m.use(mat).box(x - w / 2, 0, z - w / 2, x + w / 2, h, z + w / 2, 'bt', 0.012, 0.7)
    if base and not m.far:
        m.use('grey2').box(x - w * 0.9, 0.0, z - w * 0.9, x + w * 0.9, 0.06, z + w * 0.9, 'b')
        bolts(m, x, 0.06, z, w * 0.95)
        m.use(mat).box(x - w * 0.62, h - 0.06, z - w * 0.62, x + w * 0.62, h, z + w * 0.62, 't')


def paving(m, x0, x1, z0, z1, y=0.04, mat='pave', skip='lr'):
    m.use(mat).grid((x0, y, z0), (x1, y, z0), (x1, y, z1), (x0, y, z1), UP, 0.5)
    m.use('edge').box(x0, -0.4, z0, x1, y, z1, 'bt' + skip)


def bench(m, x0, x1, z):
    """Backless steel bench on a single spine, front edge at z."""
    if m.far:
        m.use('steel').box(x0, 0.42, z, x1, 0.47, z + 0.42, 'b'); m.box((x0 + x1) / 2 - 0.3, 0, z + 0.18, (x0 + x1) / 2 + 0.3, 0.42, z + 0.24, 'bt'); return
    # rolled perforated seat
    m.use('perf').prism([(z, 0.41), (z + 0.02, 0.45), (z + 0.06, 0.465), (z + 0.36, 0.465), (z + 0.4, 0.45), (z + 0.42, 0.41)], x0, x1, caps=False, closed=False)
    m.use('steel')
    for x in (x0, x1): m.box(x - 0.015, 0.41, z, x + 0.015, 0.47, z + 0.42, bev=0.008)
    m.box(x0 + 0.1, 0.36, z + 0.17, x1 - 0.1, 0.42, z + 0.25)
    for x in (x0 + 0.35, x1 - 0.35):
        m.tube((x, 0.04, z + 0.21), (x, 0.37, z + 0.21), 0.04, n=8)
        m.lathe(x, 0.04, z + 0.21, [(0.11, 0), (0.11, 0.015), (0.04, 0.03)], 8)
        m.box(x - 0.02, 0.39, z + 0.04, x + 0.02, 0.43, z + 0.38)
    # arm divider
    xm = (x0 + x1) / 2
    m.tube((xm, 0.46, z + 0.08), (xm, 0.64, z + 0.1), 0.016, n=6); m.tube((xm, 0.64, z + 0.1), (xm, 0.64, z + 0.34), 0.016, n=6); m.tube((xm, 0.64, z + 0.34), (xm, 0.46, z + 0.36), 0.016, n=6)


def litter(m, x, z, mat='bin2'):
    m.use(mat).lathe(x, 0, z, [(0.2, 0.0), (0.23, 0.08), (0.25, 0.72), (0.24, 0.76)], 12)
    m.use('black').lathe(x, 0, z, [(0.24, 0.76), (0.2, 0.78), (0.2, 0.88)], 12)
    m.use('steel').lathe(x, 0, z, [(0.2, 0.88), (0.26, 0.89), (0.25, 0.94), (0.14, 1.0), (0.0, 1.01)], 12)


def case(m, x, z, w=1.0, h=1.25, y=0.75, pic='info', across=False):
    """Lit information case on two legs."""
    T = m.T.copy()
    m.T = T @ Matrix.Translation((x, 0, z)) @ Matrix.Rotation(math.pi / 2 if across else 0, 4, 'Y')
    m.use('grey2').box(-w / 2 - 0.05, y - 0.05, -0.06, w / 2 + 0.05, y + h + 0.05, 0.06, bev=0.015)
    m.use('litsign').pic(pic, (0, y + h / 2, -0.066), (-1, 0, 0), UP, w, h)
    m.pic('info2' if pic == 'info' else 'info', (0, y + h / 2, 0.066), (1, 0, 0), UP, w, h)
    m.use('grey')
    for sx in (-1, 1):
        m.box(sx * w * 0.35 - 0.04, 0, -0.04, sx * w * 0.35 + 0.04, y - 0.05, 0.04, 'bt')
        if not m.far: m.box(sx * w * 0.35 - 0.08, 0, -0.08, sx * w * 0.35 + 0.08, 0.06, 0.08, 'b')
    m.light((0, y + h / 2, -0.5), 0.5, 2.5, (0, -0.3, -1), 1.6)
    m.T = T


def batten(m, x0, x1, y, z, mat='lamp', k=9.0):
    """Linear luminaire hung under a soffit."""
    if not m.far: m.use('grey').box(x0 - 0.03, y - 0.05, z - 0.07, x1 + 0.03, y, z + 0.07, 't')
    m.use(mat).box(x0, y - 0.08, z - 0.05, x1, y - 0.05, z + 0.05, 't')
    n = max(1, round((x1 - x0) / 1.2))
    for i in range(n): m.light((x0 + (x1 - x0) * (i + 0.5) / n, y - 0.14, z), k / n)


def downlight(m, x, y, z, mat='lamp', k=8.0):
    m.use(mat).lathe(x, y, z, [(0.0, -0.012), (0.1, -0.012)], 8)
    if not m.far: m.use('dark').lathe(x, y, z, [(0.1, -0.008), (0.13, -0.008), (0.13, 0.0)], 8)
    m.light((x, y - 0.1, z), k)


def bollard(m, x=0.0, z=0.0):
    """Grey bollard with a domed cap and a reflective chevron band."""
    m.use('grey').lathe(x, 0, z, [(0.1, -0.1), (0.1, 0.6)], 10)
    m.use('dark').lathe(x, 0, z, [(0.1, 0.86), (0.095, 0.9), (0.07, 0.94), (0.0, 0.96)], 10)
    if not m.far: m.use('grey2').lathe(x, 0, z, [(0.13, 0.0), (0.13, 0.05), (0.1, 0.07)], 10)
    u0, v0, u1, v1 = cell('chev')
    n = 5 if m.far else 10
    m.use('refl')
    A, B = [], []
    for i in range(n + 1):
        a = 2 * math.pi * i / n; c, s = math.cos(a), math.sin(a); u = u0 + (u1 - u0) * i / n
        A.append(m.vert((x + 0.102 * c, 0.6, z + 0.102 * s), (c, 0, s), (u, v0))); B.append(m.vert((x + 0.102 * c, 0.86, z + 0.102 * s), (c, 0, s), (u, v1)))
    for i in range(n): m.face([A[i], B[i], B[i + 1], A[i + 1]])


def buspole(m, pic):
    """Bus stop totem, faces along the street."""
    w, h, y0 = 0.62, 2.48, 0.5
    m.use('grey')
    for s in (-1, 1):
        m.box(-0.05, -0.1, s * (w / 2 + 0.03) - 0.04, 0.05, y0 + h + 0.05, s * (w / 2 + 0.03) + 0.04, 'b', 0.012)
        if not m.far: m.box(-0.09, 0, s * (w / 2 + 0.03) - 0.08, 0.09, 0.06, s * (w / 2 + 0.03) + 0.08, 'b')
    m.use('grey2').box(-0.035, y0 - 0.03, -w / 2, 0.035, y0 + h + 0.03, w / 2)
    m.use('litsign')
    m.pic(pic, (-0.04, y0 + h / 2, 0), (0, 0, 1), UP, w, h)
    m.pic(pic, (0.04, y0 + h / 2, 0), (0, 0, -1), UP, w, h)


def cabinet(m, w=1.1, h=1.3, d=0.5, mat='cabinet'):
    """Control cabinet on a concrete plinth, doors toward the road."""
    m.use('concrete').box(-w / 2 - 0.08, -0.3, -d / 2 - 0.08, w / 2 + 0.08, 0.2, d / 2 + 0.08, 'b', 0.02)
    m.use(mat).box(-w / 2, 0.2, -d / 2, w / 2, 0.2 + h, d / 2, 'b', 0.02)
    m.box(-w / 2 - 0.04, 0.2 + h, -d / 2 - 0.05, w / 2 + 0.04, 0.26 + h, d / 2 + 0.04, bev=0.015)
    m.use('sign').pic('hazard', (-w / 4, 0.2 + h * 0.72, -d / 2 - 0.016), (-1, 0, 0), UP, 0.2, 0.2)
    if m.far: return
    m.use('dark').box(-0.006, 0.28, -d / 2 - 0.004, 0.006, 0.12 + h, -d / 2, 'k')
    for s in (-1, 1):
        a, b = sorted((s * 0.01, s * (w / 2 - 0.05)))
        m.use(mat).box(a, 0.28, -d / 2 - 0.012, b, 0.12 + h, -d / 2, 'k')
        m.use('louvre').box(a + 0.08, 0.36, -d / 2 - 0.016, b - 0.08, 0.56, -d / 2 - 0.012, 'k')
        m.use('steel').box(s * 0.06 - 0.012, 0.2 + h * 0.45, -d / 2 - 0.04, s * 0.06 + 0.012, 0.2 + h * 0.58, -d / 2 - 0.012, 'k')
        for y in (0.4, h - 0.1): m.box(s * (w / 2 - 0.05) - 0.012, y, -d / 2 - 0.025, s * (w / 2 - 0.05) + 0.012, y + 0.1, -d / 2, 'k')


def dirsign(m, pic, w=2.6, h=1.95, y=2.3):
    """Direction board on two poles, facing -x (toward oncoming traffic)."""
    for s in (-1, 1):
        z = s * w * 0.3
        m.use('galv').tube((0.08, -0.2, z), (0.08, y + h - 0.1, z), 0.06, n=10, cap=True)
        if not m.far:
            m.use('concrete').lathe(0.08, 0, z, [(0.16, -0.2), (0.16, 0.08), (0.06, 0.12)], 8)
            m.use('galv')
            for yy in (y + 0.3, y + h - 0.3): m.tube((0.08, yy, z), (0.08, yy + 0.06, z), 0.075, n=10)
    m.use('signback').box(-0.02, y, -w / 2, 0.02, y + h, w / 2, bev=0.01)
    if not m.far:
        for yy in (y + 0.3, y + h - 0.3): m.box(0.02, yy, -w / 2 + 0.1, 0.05, yy + 0.06, w / 2 - 0.1)
    m.use('sign').pic(pic, (-0.026, y + h / 2, 0), (0, 0, 1), UP, w - 0.02, h - 0.02)


def smallsign(m, pic):
    m.use('galv').tube((0.05, -0.2, 0), (0.05, 2.9, 0), 0.04, n=8, cap=True)
    m.use('signback').box(-0.01, 2.3, -0.35, 0.01, 3.0, 0.35)
    m.use('sign').pic(pic, (-0.015, 2.65, 0), (0, 0, 1), UP, 0.7, 0.7)


def rail(m, L=4.0, x0=0.0, z=0.0, mat='galv', h=1.1, bars=True):
    """Pedestrian railing with vertical infill."""
    m.use(mat)
    n = max(1, round(L / 2))
    for i in range(n + (0 if x0 == 0 and z == 0 else 1)):
        x = x0 + L * i / n
        m.box(x - 0.035, -0.1, z - 0.035, x + 0.035, h, z + 0.035, 'b')
        if not m.far: m.box(x - 0.08, 0, z - 0.08, x + 0.08, 0.03, z + 0.08, 'b')
    m.tube((x0, h, z), (x0 + L, h, z), 0.03, n=8, seg=2)
    m.box(x0, 0.15, z - 0.02, x0 + L, 0.2, z + 0.02, 'lr')
    m.box(x0, h - 0.2, z - 0.02, x0 + L, h - 0.15, z + 0.02, 'lr')
    if bars:
        k = int(L / (0.5 if m.far else 0.16))
        for i in range(k):
            x = x0 + (i + 0.5) * L / k
            if m.far: m.poly([(x - 0.03, 0.2, z), (x + 0.03, 0.2, z), (x + 0.03, h - 0.2, z), (x - 0.03, h - 0.2, z)], (0, 0, -1))
            else: m.box(x - 0.012, 0.2, z - 0.012, x + 0.012, h - 0.2, z + 0.012, 'btk')


def guardrail(m, L=4.0):
    """W-beam crash barrier on posts."""
    prof = [(0.0, 0.5), (-0.07, 0.56), (-0.07, 0.6), (-0.01, 0.66), (-0.07, 0.72), (-0.07, 0.76), (0.0, 0.82)]
    if m.far: prof = [(-0.05, 0.5), (-0.05, 0.82)]
    m.use('galv').prism(prof[::-1], 0, L, caps=False, closed=False, step=2)
    m.prism([(z + 0.01, y) for z, y in prof], 0, L, caps=False, closed=False, step=2)
    for x in (1.0, 3.0):
        m.box(x - 0.05, -0.2, 0.1, x + 0.05, 0.78, 0.25, 'b')
        if not m.far:
            m.box(x - 0.04, 0.55, 0.0, x + 0.04, 0.77, 0.1)
            m.use('steel').tube((x, 0.66, -0.01), (x, 0.66, -0.04), 0.02, n=6, cap=True)
            m.use('amber').box(x - 0.04, 0.64, -0.03, x + 0.04, 0.68, -0.02)
            m.use('galv')


def parapet(m, L=4.0):
    """Pale concrete bridge parapet topped by a double steel pipe rail."""
    m.use('wall').prism([(0.45, -0.4), (0.4, 0.8), (0.12, 0.8), (0.08, 0.3), (0.0, 0.08), (0.0, -0.4)], 0, L, caps=False, step=1.0)
    m.use('galv')
    for y in (0.98, 1.14): m.tube((0, y, 0.26), (L, y, 0.26), 0.035, n=8, seg=2)
    for x in (1.0, 3.0):
        m.box(x - 0.03, 0.8, 0.22, x + 0.03, 1.16, 0.3, 'b')
        if not m.far: m.box(x - 0.08, 0.8, 0.17, x + 0.08, 0.82, 0.35, 'b')
    if not m.far: m.use('reveal').box(1.99, 0.3, 0.075, 2.01, 0.79, 0.125, 'k')


# ---------- hero shelters ----------

CAN_W, CAN_H, CAN_RISE, CAN_T = 4.6, 3.3, 0.75, 0.36


def canopy(m, L=6.0, W=CAN_W, H=CAN_H, extra=0):
    """One bay of the white T-cantilever shelter: leaning segmented column, shallow struts, light strip on the high back edge."""
    m.tint = 0xf4f3f0; m.bounce = 0.3
    cz, cx, T = W * 0.6, L / 2, CAN_T
    yf, yb = H, H + CAN_RISE  # roof rises away from the road
    Y = lambda z: yf + (yb - yf) * z / W

    lamps = (L * 0.25, L * 0.75)
    zl = W - 1.0

    def outer(p, n):
        return p.y > H - 0.3 and (p.z < 0.06 or p.z > W - 0.06 or n.y > 0.5 or (p.z < 0.13 and n.z < -0.5))

    def pool(p):
        return max(math.exp(-((p.x - x) / 1.05) ** 2) for x in lamps)

    def shape(p, n):
        # The outer roof edge stays dim; the soffit takes its light from the wash below.
        if outer(p, n): return 0.25
        if p.y > Y(p.z) - 0.2 and n.y < -0.5: return 0.15
        t = max(0.0, min(1.0, p.z / W))
        return (0.7 + 0.6 * t) * (0.75 + 0.4 * pool(p))

    def wash(p, n):
        # Each batten throws a pool across the soffit that fades toward the road and between battens.
        if outer(p, n) or p.y < Y(p.z) - 0.6: return 0.0
        d = abs(zl - p.z)
        fall = 0.55 + 1.7 * math.exp(-d / 2.0)
        k = fall * (0.45 + 0.8 * pool(p))
        return k if n.y < -0.5 else k * 0.55
    m.shape, m.wash = shape, wash
    paving(m, 0, L, -0.3, W + 0.6)
    if not m.far:
        m.use('pave2').grid((0, 0.045, cz - 0.3), (L, 0.045, cz - 0.3), (L, 0.045, cz + 0.3), (0, 0.045, cz + 0.3), UP, 0.5)
        m.use('reveal').grid((1.0, 0.047, W - 0.5), (1.4, 0.047, W - 0.5), (1.4, 0.047, W - 0.2), (1.0, 0.047, W - 0.2), UP, 1)
    # soffit in panels
    n = 1 if m.far else 4
    for i in range(n):
        a, b = L * i / n, L * (i + 1) / n
        m.use('soffit' if i % 2 else 'soffit2').grid((a, Y(0.08), 0.08), (b, Y(0.08), 0.08), (b, Y(W - 0.08), W - 0.08), (a, Y(W - 0.08), W - 0.08), (0, -1, 0), 0.5)
        if not m.far: m.use('reveal').beam((a, Y(0.1) - 0.004, 0.1), (a, Y(W - 0.1) - 0.004, W - 0.1), 0.02, 0.01, (1, 0, 0))
    # cross ribs between the columns
    m.use('white2')
    for x in (0.0,):
        m.beam((x, Y(0.15) - 0.07, 0.15), (x, Y(W - 0.15) - 0.07, W - 0.15), 0.14, 0.14, (1, 0, 0))
    m.use('roof').grid((0, yf + T - 0.08, 0), (L, yf + T - 0.08, 0), (L, yb + T - 0.08, W), (0, yb + T - 0.08, W), UP, 3)
    # deep fascia front and back with a drip lip
    for z, y, sg in ((0.0, yf, 1), (W, yb, -1)):
        m.use('rim').box(0, y - 0.04, z, L, y + T - 0.04, z + sg * 0.1, 'lr', step=1.0)
        if not m.far:
            m.use('rim2').box(0, y + T - 0.1, z - sg * 0.02, L, y + T - 0.03, z + sg * 0.12, 'lr')
            m.box(0, y - 0.05, z - sg * 0.015, L, y + 0.01, z + sg * 0.12, 'lr')
            m.use('reveal')
            for i in range(4):
                x = i * 1.5 + 0.4
                m.box(x, y - 0.03, z - sg * 0.006, x + 0.015, y + T - 0.1, z, 'k' if sg > 0 else 'f')
    # column of stacked segments, leaning away from the road
    top = Y(cz)
    m.T = Matrix.Translation((cx, 0, cz - 0.18)) @ Matrix.Rotation(0.055, 4, 'X')
    m.use('reveal').box(-0.15, 0, -0.15, 0.15, top, 0.15, 'bt')
    if m.far: m.use('white').box(-0.18, 0, -0.18, 0.18, top, 0.18, 'bt')
    else:
        k = 5; seg = (top - 0.05) / k
        for i in range(k):
            y0 = 0.04 + i * seg
            m.use('white' if i % 2 == 0 else 'white2').box(-0.18, y0 + 0.012, -0.18, 0.18, y0 + seg - 0.012, 0.18, 'bt', 0.02)
        m.use('grey').box(-0.186, 1.5, -0.08, -0.178, 1.7, 0.08, 'r')
        m.use('white2').box(-0.22, top - 0.2, -0.22, 0.22, top + 0.05, 0.22, 't', 0.02)
    m.home()
    # shallow struts and the spine beam
    m.use('white2')
    m.beam((cx, top - 0.5, cz - 0.15), (cx, Y(0.35) - 0.05, 0.35), 0.16, 0.17, (1, 0, 0))
    m.beam((cx, top - 0.5, cz + 0.15), (cx, Y(W - 0.5) - 0.05, W - 0.5), 0.16, 0.17, (1, 0, 0))
    m.box(0, top - 0.16, cz - 0.1, L, top + 0.03, cz + 0.1, 'tlr')
    if not m.far:
        m.use('steel')
        for s in (-1, 1): m.box(cx + s * 0.07 - 0.01, top - 0.52, cz - 0.28, cx + s * 0.07 + 0.01, top - 0.32, cz + 0.28)
    # paired light strips along the back edge
    for x in lamps:
        batten(m, x - 0.9, x + 0.9, Y(zl) - 0.06, zl, 'lamp', 9)
        m.light((x, Y(zl) - 0.6, zl - 0.2), 6.5, 6, (0, 0.05, -1), 1.5)
    # low wall and handrail behind the shelter
    zw = W + 0.6
    m.use('wall').box(0, -0.4, zw, L, 0.8, zw + 0.22, 'blr', step=0.75)
    m.use('steel').tube((0, 1.15, zw + 0.11), (L, 1.15, zw + 0.11), 0.03, n=8, seg=2)
    for x in (0.75, 2.25, 3.75, 5.25) if not m.far else (1.5, 4.5): m.tube((x, 0.8, zw + 0.11), (x, 1.15, zw + 0.11), 0.022, n=6)
    if extra == 0: bench(m, 1.6, 4.4, 1.0)
    elif extra == 1:
        bench(m, 0.6, 2.6, 1.0); case(m, 4.6, 1.6, across=True)
    else:
        litter(m, 1.0, 1.2); bench(m, 2.4, 5.0, 1.0)


def canopycap(m, W=CAN_W, H=CAN_H, end=0):
    """End fascia with the street plate."""
    m.tint = 0xf4f3f0; m.bounce = 0.3
    yf, yb, T = H, H + CAN_RISE, CAN_T
    sg = 1 if end else -1
    m.use('rim').prism([(0, yf - 0.05), (W, yb - 0.05), (W, yb + T - 0.03), (0, yf + T - 0.03)], min(0, sg * 0.12), max(0, sg * 0.12))
    z = 1.2; y = yf + (yb - yf) * z / W + T / 2 - 0.04
    tilt = V3((0, (yb - yf) / W, 1)).normalized()
    right = tilt * -sg
    up = V3((sg, 0, 0)).cross(right)
    m.use('litsign').pic('plate', (sg * 0.126, y, z), right, up, 1.8, 0.28)
    m.use('edge').box(-0.01, -0.4, -0.3, 0.01, 0.04, W + 0.6, 'btfk')
    m.use('wall').box(-0.01, -0.4, W + 0.6, 0.01, 0.8, W + 0.82, 'btfk')
    m.light((-sg * 1.0, H - 0.2, W * 0.6), 6)


def shelter(m, L=5.0, W=3.2, H=3.05, extra=0):
    """One bay of the long grey shelter: paired posts, deep two-tone fascia, warm battens."""
    m.tint = 0xffcf98; m.bounce = 0.5
    paving(m, 0, L, -0.5, W + 0.3)
    zf, zb = 0.35, W - 0.3
    for z in (zf, zb): post(m, 0.6, z, H, 0.16, 'grey')
    m.use('grey2').box(0.54, H - 0.22, 0.1, 0.66, H, W - 0.1, 't')
    m.box(0, H - 0.18, zf - 0.06, L, H, zf + 0.06, 'tlr'); m.box(0, H - 0.18, zb - 0.06, L, H, zb + 0.06, 'tlr')
    if not m.far:
        m.beam((0.6, H - 0.7, zf), (0.6, H - 0.2, zf + 0.5), 0.06, 0.06, (1, 0, 0))
        m.beam((0.6, H - 0.7, zb), (0.6, H - 0.2, zb - 0.5), 0.06, 0.06, (1, 0, 0))
    n = 1 if m.far else 4
    for i in range(n):
        a, b = L * i / n, L * (i + 1) / n
        m.use('soffit' if i % 2 else 'soffit2').grid((a, H, 0.05), (b, H, 0.05), (b, H, W - 0.05), (a, H, W - 0.05), (0, -1, 0), 0.7)
    # fascia: pale upper band over a darker recessed band
    for z, s in ((0.0, 1), (W, -1)):
        m.use('fascia').box(0, H + 0.08, z, L, H + 0.42, z + s * 0.1, 'lr')
        m.use('fascia2').box(0, H - 0.14, z + s * 0.04, L, H + 0.08, z + s * 0.12, 'lrt')
        if not m.far:
            m.use('reveal')
            for i in range(4): m.box(i * 1.25 + 0.3, H + 0.09, z - s * 0.005, i * 1.25 + 0.315, H + 0.41, z, 'k' if s > 0 else 'f')
            m.use('sheet').box(0, H + 0.42, z - s * 0.02, L, H + 0.45, z + s * 0.14, 'lr')
    m.use('roof').grid((0, H + 0.36, 0.1), (L, H + 0.36, 0.1), (L, H + 0.3, W - 0.1), (0, H + 0.3, W - 0.1), UP, 3)
    batten(m, 1.6, 3.0, H, W / 2, 'lampw', 11); batten(m, 3.4, 4.6, H, W / 2, 'lampw', 9)
    # low back screen of louvres
    m.use('grey2').box(0.7, 0.3, zb - 0.03, L + 0.5, 0.36, zb + 0.03)
    m.box(0.7, 2.2, zb - 0.03, L + 0.5, 2.26, zb + 0.03)
    if extra != 2:
        m.use('louvre').box(0.75, 0.36, zb - 0.015, L + 0.45, 2.2, zb + 0.015, 'bt')
        if not m.far:
            m.use('grey')
            for i in range(1, 4): x = 0.7 + i * (L - 0.2) / 4; m.box(x - 0.025, 0.36, zb - 0.03, x + 0.025, 2.2, zb + 0.03, 'bt')
    if extra == 0: bench(m, 1.4, 4.2, zb - 0.75)
    elif extra == 1:
        bench(m, 1.0, 2.8, zb - 0.75); case(m, 4.0, zb - 0.25, 1.1, 1.3, 0.8)
    else:
        litter(m, 1.2, zb - 0.4, 'bin'); case(m, 3.0, zb - 0.6, across=True, pic='info2')
        m.use('tactile').grid((0.3, 0.046, -0.3), (L - 0.3, 0.046, -0.3), (L - 0.3, 0.046, 0.1), (0.3, 0.046, 0.1), UP, 0.5)


def sheltercap(m, W=3.2, H=3.05, end=0):
    m.tint = 0xffcf98; m.bounce = 0.4
    sg = 1 if end else -1
    a, b = sorted((0, sg * 0.1))
    m.use('fascia').box(a, H + 0.08, 0, b, H + 0.42, W)
    a2, b2 = sorted((0, sg * 0.06))
    m.use('fascia2').box(a2, H - 0.14, 0.04, b2, H + 0.08, W - 0.04)
    m.use('sign').pic('plate2', (sg * 0.106, H + 0.25, W / 2), (0, 0, -sg), UP, 1.6, 0.25)
    m.use('edge').box(-0.01, -0.4, -0.5, 0.01, 0.04, W + 0.3, 'btfk')
    if end:
        for z in (0.35, W - 0.3): post(m, -0.3, z, H, 0.16, 'grey')
    m.light((-sg * 1.0, H - 0.2, W / 2), 6)


def linkway(m, L=6.0, W=3.5, H=3.1, extra=0):
    """One bay of the white covered linkway: portal frames, deep edge beam, ribbed mono-pitch roof."""
    m.tint = 0xfff4e8; m.bounce = 0.45
    Y = lambda z: H + 0.25 + (W - z) * 0.07
    paving(m, 0, L, 0.0, W)
    zf, zb = 0.2, W - 0.2
    for x in (0.0, L / 2):
        for z in (zf, zb): post(m, x, z, Y(z), 0.14 if extra == 5 else 0.26, 'white')
        m.use('white').beam((x, Y(-0.1) - 0.08, -0.1), (x, Y(W + 0.1) - 0.08, W + 0.1), 0.1, 0.16, (1, 0, 0), caps=True)
        if not m.far:
            m.beam((x, Y(zf) - 0.6, zf), (x, Y(zf + 0.5) - 0.14, zf + 0.5), 0.06, 0.06, (1, 0, 0))
            m.beam((x, Y(zb) - 0.6, zb), (x, Y(zb - 0.5) - 0.14, zb - 0.5), 0.06, 0.06, (1, 0, 0))
    # purlins and edge beams
    m.use('white2')
    for z in (zf, W / 2, zb): m.box(0, Y(z) - 0.12, z - 0.04, L, Y(z), z + 0.04, 'tlr')
    m.shape = lambda p, n: 0.35 if (p.y > H and (p.z < -0.05 or p.z > W + 0.05 or n.y > 0.5)) else 0.75 + 0.3 * math.cos((p.x / L) * 4 * math.pi + math.pi)
    fd = 0.1 if extra == 5 else 0.2
    m.use('white').box(0, Y(-0.15) - fd, -0.22, L, Y(-0.15) + 0.14, -0.1, 'lr')
    m.box(0, Y(W + 0.15) - fd, W + 0.1, L, Y(W + 0.15) + 0.14, W + 0.22, 'lr')
    if not m.far:
        m.use('white2').box(0, Y(-0.15) + 0.12, -0.25, L, Y(-0.15) + 0.17, -0.08, 'lr')
        m.use('reveal')
        for i in range(4): m.box(i * 1.5 + 0.7, Y(-0.15) - fd + 0.01, -0.226, i * 1.5 + 0.715, Y(-0.15) + 0.12, -0.22, 'k')
    m.use('soffit').grid((0, Y(-0.12), -0.12), (L, Y(-0.12), -0.12), (L, Y(W + 0.12), W + 0.12), (0, Y(W + 0.12), W + 0.12), (0, -1, 0), 0.75)
    m.use('sheet').grid((0, Y(-0.12) + 0.06, -0.12), (L, Y(-0.12) + 0.06, -0.12), (L, Y(W + 0.12) + 0.06, W + 0.12), (0, Y(W + 0.12) + 0.06, W + 0.12), UP, 3)
    if not m.far:
        for i in range(12):
            x = 0.25 + i * 0.5
            m.beam((x, Y(-0.1) + 0.08, -0.1), (x, Y(W + 0.1) + 0.08, W + 0.1), 0.04, 0.04, (1, 0, 0))
        m.use('grey').tube((L / 2 + 0.13, 0.1, zb + 0.05), (L / 2 + 0.13, Y(zb), zb + 0.05), 0.04, n=6)
    for x in (L * 0.25, L * 0.75): batten(m, x - 0.7, x + 0.7, Y(W / 2 + 0.3) - 0.05, W / 2 + 0.3, 'lamp', 12)
    if extra == 5:
        m.use('white2')
        for y in (0.95, 1.1): m.tube((0, y, zf + 0.13), (L, y, zf + 0.13), 0.03, n=6, seg=2)
    if extra == 2:
        bench(m, 0.6, 2.4, zb - 0.6); litter(m, 3.6, zb - 0.3, 'bin')
    if extra == 1:
        m.use('tactile').grid((0.3, 0.046, 0.1), (L - 0.3, 0.046, 0.1), (L - 0.3, 0.046, 0.6), (0.3, 0.046, 0.6), UP, 0.5)
    if extra in (3, 4):
        # kerbside stop: framed back screen, benches and a lit case
        m.use('grey2')
        for y in (0.3, 2.3): m.box(0.1, y, zb - 0.03, L - 0.1, y + 0.06, zb + 0.03)
        for i in range(5):
            x = 0.1 + i * (L - 0.2) / 4
            if not m.far: m.box(x - 0.03, 0.3, zb - 0.03, x + 0.03, 2.36, zb + 0.03, 'bt')
        m.use('glass').box(0.1, 0.36, zb - 0.01, L - 0.1, 2.3, zb + 0.01, 'bt')
        bench(m, 0.5, 2.6, zb - 0.7)
        if extra == 3: bench(m, 3.4, 5.5, zb - 0.7)
        else:
            case(m, 4.4, zb - 0.5, across=True, pic='info2'); litter(m, 3.5, zb - 0.4)
        m.use('tactile').grid((0.3, 0.046, 0.4), (L - 0.3, 0.046, 0.4), (L - 0.3, 0.046, 0.8), (0.3, 0.046, 0.8), UP, 0.5)


def linkcap(m, W=3.5, H=3.1):
    m.tint = 0xfff0dc; m.bounce = 0.4
    Y = lambda z: H + 0.25 + (W - z) * 0.07
    for z in (0.2, W - 0.2): post(m, 0, z, Y(z), 0.2, 'white')
    m.use('white').beam((0, Y(-0.22) - 0.03, -0.22), (0, Y(W + 0.22) - 0.03, W + 0.22), 0.12, 0.34, (1, 0, 0), caps=True)
    m.use('edge').box(-0.01, -0.4, 0, 0.01, 0.04, W, 'btfk')
    m.light((0, H - 0.3, W / 2), 4)


def spur(m, L=7.0, W=3.5):
    """Railed branch of the linkway out to the bus stop."""
    linkway(m, L, W, 3.1, 1)
    for z in (0.2, W - 0.2): rail(m, L - 0.4, 0.2, z, 'galv', 1.05)


def hoarding(m, L=6.0, H=4.2, extra=0):
    """Site hoarding on a steel frame, washed by cool work lights."""
    m.tint = 0xdde8ff; m.bounce = 0.2
    mat = ['hoard', 'hoard3', 'hoard'][extra]
    m.use('concrete').box(0, -0.4, -0.1, L, 0.3, 0.3, 'blr', step=1.5)
    m.use('hoard2').grid((0, 0.3, 0), (L, 0.3, 0), (L, 1.5, 0), (0, 1.5, 0), (0, 0, -1), 1.0)
    m.use(mat).grid((0, 1.5, 0), (L, 1.5, 0), (L, H, 0), (0, H, 0), (0, 0, -1), 0.75)
    m.use('grey2').box(0, H, -0.04, L, H + 0.08, 0.1, 'lr')
    m.box(0, 0.3, 0.08, L, H, 0.1, 'btflr')
    if not m.far:
        for i in range(5):
            x = i * 1.2
            m.use('grey2').box(x, 0.3, -0.025, x + 0.05, H, 0.0, 'kbt')
        m.use('grey').box(0, 1.47, -0.03, L, 1.53, 0, 'klr')
    for x in (1.5, 4.5):
        m.use('grey').beam((x, H - 0.1, 0.05), (x, H + 0.35, -0.7), 0.05, 0.05)
        m.use('dark').box(x - 0.18, H + 0.28, -0.85, x + 0.18, H + 0.4, -0.6)
        m.use('lampc').box(x - 0.15, H + 0.26, -0.82, x + 0.15, H + 0.28, -0.63, 't')
        m.light((x, H + 0.2, -0.75), 9, 7, (0, -1, 0.35), 1.2)
    if extra == 2: m.use('sign').pic('warn', (3.0, 2.1, -0.03), (-1, 0, 0), UP, 0.6, 0.6)


# ---------- planting ----------

def rnd_dir(r, up=0.0):
    while True:
        v = V3((r.uniform(-1, 1), r.uniform(-1, 1) + up, r.uniform(-1, 1)))
        if 0.05 < v.length < 1.2: return v.normalized()


def frame_of(n, r):
    t = n.cross(rnd_dir(r))
    if t.length < 1e-3: t = n.orthogonal()
    t.normalize(); return t, n.cross(t)


def mass(m, c, rad, n=8, k=5, rough=0.12, squash=1.0, boxy=0.0):
    """Lumpy opaque core of a shrub, textured from the leaf mass cell."""
    c, rad = V3(c), V3(rad)
    if m.far: n, k = 6, 3
    u0, v0, u1, v1 = cell('hedge', 6)
    off = V3((m.r.random() * 50, m.r.random() * 50, 0))
    G = []
    for j in range(k + 1):
        th = math.pi * (0.0 + 0.62 * j / k)
        row = []
        for i in range(n + 1):
            ph = 2 * math.pi * (i % n) / n
            d = V3((math.sin(th) * math.cos(ph), math.cos(th), math.sin(th) * math.sin(ph)))
            if boxy: d = V3([math.copysign(abs(q) ** (1 - boxy), q) for q in d]).normalized()
            q = 1 + rough * noise.noise(d * 2.2 + off)
            p = c + V3((d.x * rad.x, d.y * rad.y, d.z * rad.z)) * q
            row.append(m.vert(p, (d + UP * 0.3), (u0 + (u1 - u0) * i / n, v1 - (v1 - v0) * j / k * 0.8)))
        G.append(row)
    for j in range(k):
        for i in range(n):
            m.face([G[j][i], G[j][i + 1], G[j + 1][i + 1], G[j + 1][i]])


def shrub(m, c, rad, mats, core='mgreen', n=14, size=0.6, pic='leaf'):
    """Rounded shrub: core plus leaf cards over its shell."""
    c, rad = V3(c), V3(rad)
    m.use(core); mass(m, c, rad * 0.8)
    nrm = lambda p: ((p - c) + V3((0, rad.y * 0.6, 0))).normalized()
    if m.far: n, size = max(3, n // 4), size * 1.6
    for i in range(n):
        d = rnd_dir(m.r, 0.45)
        if d.y < -0.3: d.y = -d.y * 0.5
        p = c + V3((d.x * rad.x, d.y * rad.y, d.z * rad.z)) * m.r.uniform(0.75, 0.95)
        t, b = frame_of((d + rnd_dir(m.r) * 0.6).normalized(), m.r)
        s = size * m.r.uniform(0.8, 1.25)
        m.use(m.r.choice(mats)).card(pic, p, t, b, s, s, nrm)


def tuft(m, x, y, z, h, mat, pic='strap', w=None):
    """Crossed upright cards rooted at the ground."""
    w = w or h
    a0 = m.r.uniform(0, 3.14)
    base = V3((x, y - 0.05, z))
    nrm = lambda p: ((p - base) * V3((1.5, 0.6, 1.5)) + V3((0, 0.5, 0))).normalized()
    m.use(mat)
    for i in range(2 if m.far else 3):
        a = a0 + i * (1.57 if m.far else 1.047)
        R = V3((math.cos(a), 0, math.sin(a)))
        U = (UP + V3((-math.sin(a), 0, math.cos(a))) * m.r.uniform(-0.25, 0.25)).normalized()
        m.card(pic, base + U * h / 2, R, U, w, h, nrm)


def hedgeblock(m, x0, x1, z0, z1, y, h, mats=('red', 'wine', 'red2'), core='mred', dens=1.0):
    """Clipped hedge with rounded shoulders and a broken leafy skin."""
    u0, v0, u1, v1 = cell('hedge', 6)
    zc, hw = (z0 + z1) / 2, (z1 - z0) / 2
    r = min(0.3, hw * 0.6, h * 0.4)
    prof = [(-hw * 0.9, -0.05), (-hw, h * 0.5), (-hw * 0.97, h - r), (-hw + r, h), (hw - r, h), (hw * 0.97, h - r), (hw, h * 0.5), (hw * 0.9, -0.05)]
    if m.far: prof = [(-hw, -0.05), (-hw, h), (hw, h), (hw, -0.05)]
    N = max(1, round((x1 - x0) / (3 if m.far else 0.8)))
    off = m.r.random() * 40
    m.use(core)
    cols = []
    for i in range(N + 1):
        x = x0 + (x1 - x0) * i / N
        col = []
        for j, (pz, py) in enumerate(prof):
            q = noise.noise(V3((x * 0.9 + off, py * 1.5, pz * 1.5))) * 0.14
            nn = V3((0, max(0.0, (py - h * 0.4) / h) * 1.5 + 0.15, pz / hw)).normalized()
            col.append((V3((x, y + py + q, zc + pz * (1 + q))), nn))
        cols.append(col)
    for i in range(N):
        for j in range(len(prof) - 1):
            A, B, C, D = cols[i][j], cols[i + 1][j], cols[i + 1][j + 1], cols[i][j + 1]
            va = v0 + (v1 - v0) * j / len(prof); vb = v0 + (v1 - v0) * (j + 1) / len(prof)
            ua, ub = (u0, u0 + (u1 - u0) * min(1, (x1 - x0) / N / 1.2)) if i % 2 == 0 else (u1, u1 - (u1 - u0) * min(1, (x1 - x0) / N / 1.2))
            m.face([m.vert(A[0], A[1], (ua, va)), m.vert(D[0], D[1], (ua, vb)), m.vert(C[0], C[1], (ub, vb)), m.vert(B[0], B[1], (ub, va))])
    for i, s in ((0, -1), (N, 1)):
        I = [m.vert(p, (s, 0.3, 0), (u0 + (u1 - u0) * (p.z - z0) / (z1 - z0 + 1e-3) * 0.9 + 0.001, v0 + (v1 - v0) * max(0, min(1, (p.y - y) / h)) * 0.9)) for p, _ in cols[i]]
        m.face(I if s > 0 else I[::-1])
    nrm = lambda p: V3(((p.x - (x0 + x1) / 2) * 0.15, (p.y - y - h * 0.3) * 1.5 + 0.2, (p.z - zc) / hw)).normalized()
    L = x1 - x0
    n = int((L * (2 * h + 2 * hw)) * (1.2 if m.far else 8.0) * dens)
    for _ in range(n):
        x = m.r.uniform(x0, x1); t = m.r.random() * (2 * h + 2 * hw)
        if t < h: p, d = V3((x, y + t, z0)), V3((0, 0, -1))
        elif t < 2 * h: p, d = V3((x, y + t - h, z1)), V3((0, 0, 1))
        else: p, d = V3((x, y + h, z0 + t - 2 * h)), V3((0, 1, 0))
        if p.y < y + 0.15: p.y = y + 0.15
        a, b = frame_of((d + rnd_dir(m.r) * 0.7).normalized(), m.r)
        s = m.r.uniform(0.45, 0.7) * (1.7 if m.far else 1)
        m.use(m.r.choice(mats)).card('leaf', p + d * m.r.uniform(0.02, 0.12), a, b, s, s, nrm, both=not m.far)
    if not m.far:
        for x, s in ((x0, -1), (x1, 1)):
            for _ in range(5):
                p = V3((x, y + m.r.uniform(0.2, h), m.r.uniform(z0, z1)))
                a, b = frame_of((V3((s, 0, 0)) + rnd_dir(m.r) * 0.6).normalized(), m.r)
                m.use(m.r.choice(mats)).card('leaf', p, a, b, 0.5, 0.5, nrm)


def soilbed(m, L, W, y=0.12, edge=True):
    """Low mounded bed inside a slim granite edging."""
    m.use('soil')
    m.prism([(W - 0.08, y - 0.05), (W * 0.7, y + 0.1), (W * 0.3, y + 0.1), (0.08, y - 0.05)], 0, L, caps=False, closed=False, step=1.5)
    if edge:
        m.use('edge')
        m.prism([(0.12, y - 0.1), (0.12, y), (0.03, y), (0, y - 0.02), (0, -0.3)], 0, L, caps=False, closed=False, step=2)
        m.prism([(W, -0.3), (W, y - 0.02), (W - 0.03, y), (W - 0.12, y), (W - 0.12, y - 0.1)], 0, L, caps=False, closed=False, step=2)
    return y


def cover(m, x0, x1, z0, z1, y, mats, n=10, h=0.35):
    """Low ground cover."""
    for i in range(n if not m.far else max(2, n // 3)):
        x = x0 + (x1 - x0) * (i + m.r.random()) / (n if not m.far else max(2, n // 3)); z = m.r.uniform(z0, z1)
        c = V3((x, y, z)); s = m.r.uniform(0.7, 1.0) * (1.5 if m.far else 1)
        nrm = lambda p, c=c: ((p - c) + V3((0, 0.6, 0))).normalized()
        a = m.r.uniform(0, 3.14); R = V3((math.cos(a), 0, math.sin(a))); F = V3((R.z, 0, -R.x))
        mat = m.r.choice(mats)
        m.use(mat).card('cover', c + UP * h * 0.7, R, (F + UP * 0.3).normalized(), s, s, nrm, both=False)
        m.card('cover', c + UP * h * 0.5, R, (UP + F * 0.5).normalized(), s, h * 1.5, nrm)


def fanpalm(m, x=0.0, y=0.0, z=0.0, h=1.6, s=1.0):
    """Silver fan palm: stout trunk and a round crown of pleated fans."""
    m.use('trunk').tube((x, y - 0.1, z), (x, y + h, z), 0.2 * s, 0.16 * s, 8, seg=1.5)
    if not m.far: m.use('bark').tube((x, y + h - 0.5 * s, z), (x, y + h + 0.1, z), 0.17 * s, 0.3 * s, 7)
    top = V3((x, y + h, z))
    n = 8 if m.far else 18
    u0, v0, u1, v1 = cell('fan'); vm = v0 + (v1 - v0) * 0.45
    for i in range(n):
        a = i * 2.4; e = -0.35 + 1.75 * i / n
        d = V3((math.cos(a) * math.cos(e), math.sin(e), math.sin(a) * math.cos(e)))
        R = d.cross(UP).normalized()
        # roll each fan so the crown reads from the side
        roll = m.r.uniform(-0.7, 0.7)
        R = (R * math.cos(roll) + d.cross(R) * math.sin(roll)).normalized()
        L = 1.6 * s * m.r.uniform(0.85, 1.1)
        nrm = lambda p: ((p - top).normalized() + UP * 0.45).normalized()
        d2 = (d - UP * 0.4).normalized()
        mid = top + d * L * 0.45
        m.use('silver' if i % 3 else 'silver2')
        for (o, U, ln, va, vb) in ((top, d, L * 0.45, v0, vm), (mid, d2, L * 0.55, vm, v1)):
            I = [m.vert(o + R * (q * L / 2) + U * (w * ln), nrm(o + R * (q * L / 2) + U * (w * ln) + d * 0.1), (uu, vv)) for q, w, uu, vv in ((-1, 0, u0, va), (1, 0, u1, va), (1, 1, u1, vb), (-1, 1, u0, vb))]
            m.face(I); m.face(I[::-1])


def frond(m, top, a, e, L, mat, K=4, droop=0.8, wid=0.3):
    """Arching frond folded along its midrib."""
    u0, v0, u1, v1 = cell('frond'); um = (u0 + u1) / 2
    D = V3((math.cos(a), 0, math.sin(a))); R = D.cross(UP)
    m.use(mat); prev = None
    for j in range(K + 1):
        t = j / K
        p = top + D * (L * t * math.cos(e * 0.6)) + UP * (L * (math.sin(e) * t - droop * t * t))
        nn = (D * 0.7 + UP).normalized(); vv = v0 + (v1 - v0) * t
        w = L * wid
        if m.far: cur = (m.vert(p - R * w, nn, (u0, vv)), m.vert(p + R * w, nn, (u1, vv)))
        else: cur = (m.vert(p - R * w - UP * w * 0.45, (nn - R * 0.5).normalized(), (u0, vv)), m.vert(p, nn, (um, vv)), m.vert(p + R * w - UP * w * 0.45, (nn + R * 0.5).normalized(), (u1, vv)))
        if prev:
            for i in range(len(cur) - 1):
                q = [prev[i], prev[i + 1], cur[i + 1], cur[i]]; m.face(q); m.face(q[::-1])
        prev = cur


def featherpalm(m, x=0.0, y=0.0, z=0.0, h=1.2, s=1.0):
    """Clumping palm with arching fronds."""
    for k in range(3 if not m.far else 1):
        o = V3((x + m.r.uniform(-0.25, 0.25), y, z + m.r.uniform(-0.25, 0.25)))
        top = o + V3((m.r.uniform(-0.3, 0.3), h * m.r.uniform(0.6, 1.2), m.r.uniform(-0.3, 0.3)))
        m.use('trunk').tube(o, top, 0.05, 0.04, 5)
        for i in range(6):
            frond(m, top, i * 2.4 + k, m.r.uniform(0.5, 1.2), 1.5 * s * m.r.uniform(0.8, 1.15), m.r.choice(['green', 'green2', 'lime']), 2 if m.far else 3, 0.75, 0.25)


def tallpalm(m, h=6.0):
    """Slender foxtail palm of the kind planted behind the left verge."""
    lean = V3((0.25, 0, -0.15))
    top = V3((0, h, 0)) + lean
    m.use('trunk').tube((0, -0.2, 0), top, 0.17, 0.12, 8, seg=1.5)
    m.use('crown').tube(top - UP * 0.1, top + UP * 0.9, 0.14, 0.1, 7)
    c = top + UP * 0.8
    n = 8 if m.far else 16
    for i in range(n):
        e = 0.2 + 1.15 * (i / n)
        frond(m, c, i * 2.4, e, m.r.uniform(2.2, 2.8), m.r.choice(['green2', 'green2', 'green']), 3 if m.far else 5, 0.9, 0.36)


def topiary(m, x=0.0, y=0.0, z=0.0, h=1.7):
    """Clipped egg-shaped topiary."""
    c = V3((x, y + h * 0.5, z)); rad = V3((h * 0.36, h * 0.52, h * 0.36))
    m.use('mgreen'); mass(m, c, rad * 0.95, 10, 6, 0.05)
    shrub(m, c, rad, ['green2', 'green'], 'mgreen', 26, 0.45)


REDS = ['red', 'red', 'wine', 'red2']
GREENS = ['green', 'green2', 'green', 'olive']
MIXED = ['olive', 'green2', 'red2', 'green']


def bed(m, kind, L=6.0, W=2.6):
    """Six metres of layered verge planting, road side at z = 0."""
    y = soilbed(m, L, W)
    r = m.r
    if kind == 0:  # clipped dark red hedge behind low cover
        cover(m, 0.2, L - 0.2, 0.3, 0.7, y, MIXED, 12)
        hedgeblock(m, 0.25, L - 0.25, 0.85, 2.25, y, 0.9)
    elif kind == 1:  # ornamental grass and loose shrubs
        cover(m, 0.2, L - 0.2, 0.3, 0.8, y, ['green', 'olive'], 10)
        for i in range(10): tuft(m, 0.35 + i * 0.59, y, 1.1 + r.uniform(-0.2, 0.2), r.uniform(0.8, 1.1), 'straw', 'grass', 1.4)
        for i in range(4): shrub(m, (0.8 + i * 1.45, y + 0.35, 1.95), (0.75, 0.55, 0.55), REDS, 'mred', 10, 0.6, 'leaf2')
    elif kind == 2:  # red cordyline in front of loose green shrubs
        cover(m, 0.2, L - 0.2, 0.3, 0.8, y, MIXED, 12)
        hedgeblock(m, 0.2, L - 0.2, 0.8, 1.4, y, 0.5, ['red2', 'red', 'pink'], 'mred', 0.7)
        for i in range(6): tuft(m, 0.5 + i * 1.0, y + 0.2, 1.5 + r.uniform(-0.1, 0.2), r.uniform(0.8, 1.1), r.choice(['pink', 'red2']), 'strap', 1.2)
        for i in range(4): shrub(m, (0.8 + i * 1.45, y + 0.5, 2.05), (0.8, 0.65, 0.55), GREENS, 'mgreen', 12, 0.65, 'leaf2')
    elif kind == 3:  # olive-green hedge with a red block
        cover(m, 0.2, L - 0.2, 0.3, 0.7, y, ['red2', 'olive'], 10)
        hedgeblock(m, 0.2, 3.2, 0.85, 2.2, y, 0.8, ['olive', 'green2', 'green'], 'molive')
        hedgeblock(m, 3.4, L - 0.2, 0.9, 2.25, y, 1.0)
    elif kind == 4:  # palms among shrubs
        cover(m, 0.2, L - 0.2, 0.3, 0.8, y, MIXED, 12)
        hedgeblock(m, 0.2, L - 0.2, 0.8, 1.5, y, 0.6, REDS, 'mred', 0.7)
        for i in range(3): shrub(m, (1.0 + i * 2.0, y + 0.45, 2.0), (0.9, 0.6, 0.55), GREENS, 'mgreen', 8, 0.65, 'leaf2')
        fanpalm(m, 1.8, y, 1.9, 1.7, 1.0); featherpalm(m, 4.4, y, 1.9, 1.4, 1.0)
    elif kind == 5:  # topiary row
        hedgeblock(m, 0.2, L - 0.2, 0.4, 1.2, y, 0.7)
        for i in range(3): topiary(m, 1.0 + i * 2.0, y, 1.9, 1.7)
    elif kind == 6:  # narrow strip
        cover(m, 0.2, L - 0.2, 0.25, 0.5, y, MIXED, 10, 0.4)
        hedgeblock(m, 0.2, L - 0.2, 0.5, W - 0.2, y, 0.7, REDS, 'mred', 0.7)
    elif kind == 7:  # back tier: taller loose shrubs
        hedgeblock(m, 0.1, L - 0.1, 0.3, 1.3, y, 0.75, GREENS, 'mgreen', 0.6)
        for i in range(4): shrub(m, (0.75 + i * 1.5, y + 0.6, 1.8), (0.95, r.uniform(0.6, 0.8), 0.8), GREENS if i % 2 else REDS, 'mgreen' if i % 2 else 'mred', 12, 0.8, 'leaf2')
    elif kind == 9:  # loose mixed planting: grasses, broad leaves and shrubs
        cover(m, 0.1, L - 0.1, 0.3, 0.9, y, MIXED, 14, 0.45)
        for i in range(9): tuft(m, 0.4 + i * 0.65, y, 0.9 + r.uniform(-0.2, 0.3), r.uniform(0.8, 1.2), r.choice(['straw', 'olive', 'green']), 'grass', 1.4)
        for i in range(5): shrub(m, (0.6 + i * 1.2, y + 0.55, 1.8 + r.uniform(-0.2, 0.2)), (0.8, r.uniform(0.6, 0.85), 0.65), GREENS if i % 3 else REDS, 'mgreen' if i % 3 else 'mred', 10, 0.7, 'leaf2')
        for i in range(4): tuft(m, 0.9 + i * 1.4, y + 0.3, 1.3, r.uniform(1.0, 1.4), r.choice(['red2', 'green2']), 'strap', 1.3)
    elif kind == 8:  # long unbroken clipped hedge
        cover(m, 0.1, L - 0.1, 0.3, 0.6, y, MIXED, 10)
        hedgeblock(m, 0.0, L, 0.7, 2.3, y, 0.95)


def wall(m, L=6.0, H=1.3):
    """Low white boundary wall behind the verge, with coping and piers."""
    m.use('wall').box(0, -0.4, 0, L, H, 0.25, 'blr', step=1.0)
    m.use('coping').box(0, H, -0.04, L, H + 0.07, 0.29, 'lr')
    m.use('wall').box(-0.2, -0.4, -0.08, 0.2, H + 0.12, 0.33, 'b', 0.02)
    m.use('coping').box(-0.24, H + 0.12, -0.12, 0.24, H + 0.19, 0.37, bev=0.015)
    if not m.far:
        m.use('concrete').box(0.2, -0.4, -0.02, L, 0.25, 0.0, 'bklr')
        m.use('sign').pic('notice', (1.2, 0.8, -0.006), (-1, 0, 0), UP, 0.32, 0.32)


def planter(m, L=6.0, W=1.6, H=0.7):
    """Raised planter with pierced panels, as in front of the linkway."""
    m.use('plinth').box(0.05, -0.3, 0.05, L - 0.05, 0.1, W - 0.05, 'bt')
    m.use('concrete').box(0, 0.1, 0, L, H, W, 'bt', 0.02)
    m.use('coping')
    for (a, b, c, d) in ((-0.04, -0.04, L + 0.04, 0.16), (-0.04, W - 0.16, L + 0.04, W + 0.04), (-0.04, 0.16, 0.16, W - 0.16), (L - 0.16, 0.16, L + 0.04, W - 0.16)):
        m.box(a, H, b, c, H + 0.08, d, bev=0.015)
    if not m.far:
        m.use('plinth')
        for i in range(12):
            x = 0.35 + i * (L - 0.7) / 11
            m.box(x - 0.12, 0.28, -0.006, x + 0.12, 0.52, 0.0, 'k')
    m.use('soil').grid((0.16, H + 0.02, 0.16), (L - 0.16, H + 0.02, 0.16), (L - 0.16, H + 0.02, W - 0.16), (0.16, H + 0.02, W - 0.16), UP, 2)
    hedgeblock(m, 0.3, L - 0.3, 0.35, W - 0.35, H, 0.55, GREENS, 'mgreen', 0.8)
    for i in range(3): tuft(m, 1 + i * 2, H + 0.3, W / 2, 0.9, 'red2', 'strap', 1.2)


def raisedbed(m, L=6.0, W=2.6, H=0.45, extra=0):
    """Low granite-edged raised bed with loose planting, as along the hotel frontage."""
    r = m.r
    m.use('plinth').box(0, -0.4, 0.04, L, 0.08, W - 0.04, 'btlr')
    m.use('concrete').box(0, 0.08, 0, L, H, W, 'btlr', step=1.5)
    m.use('coping')
    for z in (-0.03, W - 0.2): m.box(0, H, z, L, H + 0.08, z + 0.23, 'lr', step=1.5)
    if not m.far:
        m.use('reveal')
        for i in range(4): m.box(i * 1.5 + 0.5, 0.1, -0.005, i * 1.5 + 0.515, H - 0.01, 0, 'k')
    y = H + 0.03
    m.use('soil').grid((0, y, 0.2), (L, y, 0.2), (L, y, W - 0.2), (0, y, W - 0.2), UP, 2)
    cover(m, 0.1, L - 0.1, 0.4, 0.9, y, MIXED, 12, 0.4)
    for i in range(8): tuft(m, 0.4 + i * 0.74, y, 0.9 + r.uniform(-0.15, 0.2), r.uniform(0.7, 1.0), r.choice(['straw', 'olive', 'green']), 'grass', 1.3)
    for i in range(4):
        red = (i + extra) % 3 == 0
        shrub(m, (0.75 + i * 1.5, y + 0.45, 1.75), (0.85, r.uniform(0.55, 0.8), 0.65), REDS if red else GREENS, 'mred' if red else 'mgreen', 10, 0.7, 'leaf2')
    if extra: featherpalm(m, 3.0, y, 1.7, 1.3, 1.1)
    else:
        for i in range(3): tuft(m, 1.2 + i * 1.8, y + 0.3, 1.3, 1.2, 'red2', 'strap', 1.3)


def raisedcap(m, W=2.6, H=0.45):
    m.use('concrete').box(-0.05, -0.4, 0, 0.05, H, W, 'btfk')
    m.use('coping').box(-0.08, H, -0.03, 0.08, H + 0.08, W + 0.03)


# name: (builder, length, tiled)
MODELS = {
    'canopy': (lambda m: canopy(m), 6, True), 'canopyb': (lambda m: canopy(m, extra=1), 6, True), 'canopyc': (lambda m: canopy(m, extra=2), 6, True),
    'canopy0': (lambda m: canopycap(m), 0, False), 'canopy1': (lambda m: canopycap(m, end=1), 0, False),
    'shelter': (lambda m: shelter(m), 5, True), 'shelterb': (lambda m: shelter(m, extra=1), 5, True), 'shelterc': (lambda m: shelter(m, extra=2), 5, True),
    'shelter0': (lambda m: sheltercap(m), 0, False), 'shelter1': (lambda m: sheltercap(m, end=1), 0, False),
    'link': (lambda m: linkway(m), 6, True), 'linkb': (lambda m: linkway(m, extra=1), 6, True), 'linkc': (lambda m: linkway(m, extra=2), 6, True),
    'linkd': (lambda m: linkway(m, extra=3), 6, True), 'linke': (lambda m: linkway(m, extra=4), 6, True),
    'linka': (lambda m: linkway(m, extra=5), 6, True), 'linkcap': (lambda m: linkcap(m), 0, False), 'spur': (lambda m: spur(m), 7, False),
    'hoard': (lambda m: hoarding(m), 6, True), 'hoardb': (lambda m: hoarding(m, extra=1), 6, True), 'hoardc': (lambda m: hoarding(m, extra=2), 6, True),
    'bollard': (lambda m: bollard(m), 0, False),
    'stop0': (lambda m: buspole(m, 'stop0'), 0, False), 'stop1': (lambda m: buspole(m, 'stop1'), 0, False),
    'stop2': (lambda m: buspole(m, 'stop2'), 0, False), 'stop3': (lambda m: buspole(m, 'stop3'), 0, False),
    'cabinet': (lambda m: cabinet(m), 0, False), 'cabinet2': (lambda m: cabinet(m, 0.7, 1.0, 0.4, 'cabinet2'), 0, False),
    'dir0': (lambda m: dirsign(m, 'dir0'), 0, False), 'dir1': (lambda m: dirsign(m, 'dir1'), 0, False),
    'dir2': (lambda m: dirsign(m, 'dir2', 2.2, 0.7, 2.4), 0, False),
    'keep': (lambda m: smallsign(m, 'keep'), 0, False), 'warn': (lambda m: smallsign(m, 'warn'), 0, False),
    'bin': (lambda m: litter(m, 0, 0, 'bin'), 0, False),
    'rail': (lambda m: rail(m), 4, True), 'guard': (lambda m: guardrail(m), 4, True), 'parapet': (lambda m: parapet(m), 4, True),
    'wall': (lambda m: wall(m), 6, True), 'raise': (lambda m: raisedbed(m), 6, True), 'raiseb': (lambda m: raisedbed(m, extra=1), 6, True), 'raisecap': (lambda m: raisedcap(m), 0, False), 'planter': (lambda m: planter(m), 6, False),
    'fanpalm': (lambda m: fanpalm(m, h=3.0, s=1.35), 0, False), 'fanpalm2': (lambda m: fanpalm(m, h=4.4, s=1.4), 0, False),
    'palm': (lambda m: tallpalm(m), 0, False), 'palm2': (lambda m: tallpalm(m, 4.6), 0, False),
    'topiary': (lambda m: topiary(m, h=1.9), 0, False),
    **{f'bed{i}': ((lambda i: lambda m: bed(m, i))(i), 6, False) for i in (0, 1, 2, 3, 4, 5, 7, 8, 9)},
    'bed6': (lambda m: bed(m, 6, 6.0, 1.4), 6, False),
}

# ---------- bake ----------

toB = lambda p: V3((p.x, -p.z, p.y))


def hemisphere(n=32):
    out = []
    for i in range(n):
        r = math.sqrt((i + 0.5) / n); a = i * 2.399963
        out.append((r * math.cos(a), r * math.sin(a), math.sqrt(1 - r * r)))
    return out


RAYS = hemisphere()
REACH = 2.5


def make(name, m):
    me = bpy.data.meshes.new(name)
    me.from_pydata([toB(v) for v in m.v], [], m.f)
    me.update()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def bake(m, L, tiled):
    """Occlusion and direct light from the model's own lamps, traced through Blender's BVH."""
    V, F = [], []
    shifts = [0.0, -L, L] if tiled else [0.0]
    solid = [f for f, mi in zip(m.f, m.m) if KIND[mi] not in (2, 4)]
    for dx in shifts:
        k = len(V); o = V3((dx, 0, 0)); V += [v + o for v in m.v]; F += [[k + i for i in f] for f in solid]
    k = len(V); V += [V3(p) for p in ((-30, -0.02, -30), (40, -0.02, -30), (40, -0.02, 30), (-30, -0.02, 30))]; F.append([k, k + 1, k + 2, k + 3])
    tree = BVHTree.FromPolygons(V, F)
    lights = [(p + V3((dx, 0, 0)), d, kk, r, math.cos(c)) for dx in shifts for (p, d, kk, r, c) in m.lights]
    nv = len(m.v)
    ao, li = [1.0] * nv, [0.0] * nv
    # inward nudge per vertex so samples at corners start clear of neighbours
    cen = [V3() for _ in range(nv)]; cnt = [0] * nv; kind = [0] * nv
    for f, mi in zip(m.f, m.m):
        c = sum((m.v[i] for i in f), V3()) / len(f)
        for i in f: cen[i] += c; cnt[i] += 1; kind[i] = KIND[mi]
    cache = {}
    for i in range(nv):
        if not cnt[i]: continue
        p, n, kd = m.v[i], m.n[i], kind[i]
        if kd == 2: continue
        key = (round(p.x, 2), round(p.y, 2), round(p.z, 2), round(n.x, 1), round(n.y, 1), round(n.z, 1), kd == 4)
        hit = cache.get(key)
        if hit: ao[i], li[i] = hit; continue
        d = cen[i] / cnt[i] - p; l = d.length
        q = p + d * (min(0.06, l * 0.5) / l if l > 1e-6 else 0)
        leafy = kd in (4, 5)
        o = q + n * (0.08 if leafy else 0.012)
        t = n.orthogonal().normalized(); bt = n.cross(t)
        occ = 0.0
        rays = RAYS[::2] if leafy else RAYS
        reach = 1.2 if leafy else REACH
        for x, y, z in rays:
            h = tree.ray_cast(o, t * x + bt * y + n * z, reach)
            if h[0] is not None: occ += 1.0 - (h[3] / reach) ** 1.5
        a = 1.0 - occ / len(rays)
        if leafy: a = (0.35 + 0.65 * a) * (0.5 + 0.5 * min(1, max(0, p.y / 1.1)))
        elif a < 0.3:
            c = cen[i] / cnt[i] + n * 0.02; occ2 = 0.0
            for x, y, z in RAYS[::2]:
                h = tree.ray_cast(c, t * x + bt * y + n * z, reach)
                if h[0] is not None: occ2 += 1.0 - (h[3] / reach) ** 1.5
            a = max(a, (1 - occ2 / (len(RAYS) / 2)) * 0.85)
        e = 0.0
        for (lp, ld, kk, r, cc) in lights:
            w = lp - o; d2 = w.length_squared
            if d2 > r * r: continue
            dist = math.sqrt(d2) + 1e-4; w = w / dist
            nd = n.dot(w)
            if leafy: nd = nd * 0.5 + 0.5
            cs = -w.dot(ld)
            fall = (1 - (d2 / (r * r)) ** 2) ** 2
            # light thrown back off the paving reaches soffits and undersides
            e += m.bounce * kk * fall / (d2 + 4.0) * (0.6 + 0.4 * max(0, -n.y) + 0.2 * (1 - abs(n.y)))
            if nd <= 0 or cs < cc: continue
            beam = min(1, (cs - cc) / 0.5)
            val = kk * nd * beam * fall / (d2 + 0.3)
            if val < 0.01: continue
            h = tree.ray_cast(o, w, max(0.0, dist - 0.12))
            if h[0] is None: e += val
        if m.shape: e *= m.shape(p, n)
        if m.wash: e += m.wash(p, n)
        cache[key] = (a, e); ao[i], li[i] = a, e
    return ao, li


def export(m, ao, li):
    """Weld identical corners and triangulate."""
    table, verts, idx = {}, [], []
    remap = [0] * len(m.v)
    for i, p in enumerate(m.v):
        n = m.n[i]; t = m.t[i]
        rec = (round(p.x, 4), round(p.y, 4), round(p.z, 4), round(n.x * 127), round(n.y * 127), round(n.z * 127),
               max(0, min(255, round(ao[i] * 255))), max(0, min(255, round(math.sqrt(min(li[i], 16) / 16) * 255))), round(t[0] * 65535), round(t[1] * 65535))
        remap[i] = rec
    for f, mi in zip(m.f, m.m):
        I = []
        for i in f:
            k = remap[i] + (mi,)
            j = table.get(k)
            if j is None: j = table[k] = len(verts); verts.append(k)
            I.append(j)
        for a in range(1, len(I) - 1):
            if len({I[0], I[a], I[a + 1]}) == 3: idx += [I[0], I[a], I[a + 1]]
    return verts, idx


def preview(name, m, ob, ao, li):
    me = ob.data
    col = me.color_attributes.new('c', 'FLOAT_COLOR', 'CORNER')
    cols = [v[1] for v in MATS.values()]
    for f, mi in zip(me.polygons, m.m):
        h = cols[mi]; c = [((h >> s) & 255) / 255 for s in (16, 8, 0)]
        for l in f.loop_indices:
            i = me.loops[l].vertex_index; k = (0.25 + 0.5 * ao[i]) * (0.6 + 0.4 * max(0, m.n[i].dot(V3((0.4, 0.8, -0.45))))) + min(1, li[i] * 0.3)
            col.data[l].color = (min(1, c[0] * k) ** 2, min(1, c[1] * k) ** 2, min(1, c[2] * k) ** 2, 1)
    sc = bpy.context.scene
    sc.render.engine = 'BLENDER_WORKBENCH'
    sc.display.shading.light = 'FLAT'; sc.display.shading.color_type = 'VERTEX'
    sc.render.resolution_x, sc.render.resolution_y = 480, 360
    lo = V3([min(v[a] for v in m.v) for a in range(3)]); hi = V3([max(v[a] for v in m.v) for a in range(3)])
    c = (lo + hi) / 2; r = (hi - lo).length
    cam = bpy.data.objects.get('cam')
    if not cam:
        cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
    eye = toB(c + V3((-0.7, 0.25, -1)).normalized() * r * 1.5)
    cam.location = eye; cam.rotation_euler = (toB(c) - eye).to_track_quat('-Z', 'Y').to_euler()
    sc.render.filepath = f'{PREVIEW}/{name}.png'
    bpy.ops.render.render(write_still=True)


def main():
    for o in list(bpy.data.objects): bpy.data.objects.remove(o)
    only = os.environ.get('ONLY')
    head, blob = {'mats': [[k, *v] for k, v in MATS.items()], 'models': {}}, bytearray()
    for si, (name, (fn, L, tiled)) in enumerate(MODELS.items()):
        if only and name not in only.split(','): continue
        for far in (False, True):
            m = M(far, 100 + si); fn(m)
            ob = make(name, m)
            ao, li = bake(m, L, tiled)
            if PREVIEW and not far: preview(name, m, ob, ao, li)
            verts, idx = export(m, ao, li)
            if len(verts) >= 65536: sys.exit(f'{name} too big')
            key = name + ('_far' if far else '')
            head['models'][key] = {'v': len(verts), 'i': len(idx), 'o': len(blob), 'len': L, 'tint': m.tint}
            for x, y, z, nx, ny, nz, a, l, u, v, mi in verts:
                blob += struct.pack('<3f3bBBB2xHH', x, y, z, nx, ny, nz, mi, a, l, u, v)
            blob += struct.pack(f'<{len(idx)}H', *idx)
            blob += b'\0' * (-len(blob) % 4)
            print(f'MODEL {key} verts {len(verts)} tris {len(idx) // 3} ao {sum(ao) / len(ao):.2f} light {sum(li) / len(li):.2f}/{max(li):.1f}', flush=True)
            me = ob.data; bpy.data.objects.remove(ob); bpy.data.meshes.remove(me)
    h = json.dumps(head).encode(); h += b' ' * (-len(h) % 4)
    os.makedirs(os.path.dirname(os.path.abspath(OUT)), exist_ok=True)
    with open(OUT, 'wb') as f: f.write(gzip.compress(struct.pack('<4sI', b'BFBK', len(h)) + h + bytes(blob), 9, mtime=0))
    print('WROTE', OUT, os.path.getsize(OUT))


main()
