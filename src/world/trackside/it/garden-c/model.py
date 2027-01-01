"""Blender models for the garden edges of supertree-loop: stone, timber, fittings and low planting.
python model.py ASSETS OUT.bin   (needs bpy 4.5)
Each model carries per-vertex occlusion cast against its own mesh. Coordinates: x along the path, y up, z away from the path.
"""
import bpy, bmesh, json, math, os, random, struct, sys
from mathutils import Vector as V, Matrix, noise
from mathutils.bvhtree import BVHTree

ASSETS, OUT = sys.argv[-2], sys.argv[-1]
ATLAS = ['hero-a/fine', 'hero-a/leaves', 'hero-c/city', 'palms/leaves', 'hero-c/leaves']
CELLS = {}
for i in (4, 3, 2):
    for k, c in json.load(open(f'{ASSETS}/vegetation/atlas/{ATLAS[i]}.json'))['cells'].items():
        CELLS[k] = CELLS[f'{i}:{k}'] = dict(c, layer=i)

SILVERY, BLADE, PLAIN, GLOW, WATER, SIGN = 9, 10, 11, 12, 13, 14
# Pixel rectangles in the 1024 px sign sheet drawn by signs.ts.
SIGNS = {'grove': (0, 768, 512, 256), 'grove1': (512, 768, 512, 256), 'way': (128, 0, 192, 512), 'map0': (320, 0, 352, 352), 'map1': (672, 0, 352, 352),
         'plaque': (0, 0, 128, 128),
         'dir0': (320, 352, 352, 96), 'dir1': (320, 448, 352, 96), 'dir2': (672, 352, 352, 96), 'dir3': (672, 448, 352, 96),
         'board0': (128, 544, 448, 224), 'board1': (576, 544, 448, 224),
         'grove2': (0, 1024, 1024, 256), 'grove3': (0, 1280, 1024, 256),
         'board2': (512, 1536, 448, 224),
         'banner0': (0, 1792, 512, 128), 'banner1': (0, 1920, 512, 128)}
CONC, SETTS, PEBBLE, GRASS, BARK, PALM, ROCK, MULCH = range(20, 28)
# kit.ts reads this list from the packed header.
SCANS = ['granite-grain', 'cast-stone', 'concrete', 'timber-grain', 'painted-metal', 'limestone', 'plaster-weathered', 'soil', 'steel-dark', 'bronze', 'gravel']
GRANITE, CAST, CONCRETE, WOOD, METAL, LIME, PLASTER, SOIL, STEEL, BRONZE, GRAVEL = range(40, 40 + len(SCANS))
UP = V((0, 1, 0))
R = random.Random(7)
U = R.uniform


def dirv(az, el): return V((math.cos(az) * math.cos(el), math.sin(el), math.sin(az) * math.cos(el)))
def sidev(az): return V((-math.sin(az), 0, math.cos(az)))
def sc(c, k): return tuple(x * k for x in c)
def jit(c, a=.12): return sc(c, U(1 - a, 1 + a))


class Model:
    def __init__(s, name):
        s.name = name; s.v = []; s.i = []; s.solid = []

    def vert(s, p, n, uv, mat, col, ao=1.0, tint=0):
        s.v.append([V(p), V(n).normalized(), uv, mat, col, ao, tint]); return len(s.v) - 1

    def tri(s, a, b, c): s.i += [a, b, c]

    def grid(s, i0, rows, cols, flip=False):
        for r in range(rows - 1):
            for c in range(cols - 1):
                a = i0 + r * cols + c; b = a + cols
                s.i += [a, a + 1, b + 1, a, b + 1, b] if flip else [a, b, b + 1, a, b + 1, a + 1]

    def mesh(s, bm, mat, col, tint=0, smooth=0.0, grain=0, uvs=1.0, xf=None):
        """Append a bmesh. `smooth` is the angle in radians under which edges shade smoothly; `grain` is the axis u follows."""
        if xf is not None: bmesh.ops.transform(bm, matrix=xf, verts=bm.verts)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.normal_update()
        off = (U(0, 5), U(0, 5)); cache = {}
        for f in bm.faces:
            fn = f.normal; ax = max(range(3), key=lambda k: abs(fn[k]))
            others = [k for k in range(3) if k != ax]
            ua = grain if grain in others else others[0]; va = others[1] if others[0] == ua else others[0]
            ids = []
            for l in f.loops:
                p = l.vert.co
                if smooth > 0:
                    n = V((0, 0, 0))
                    for g in l.vert.link_faces:
                        if g.normal.angle(fn, 0) < smooth: n += g.normal * g.calc_area()
                    n = n.normalized() if n.length > 1e-12 else fn
                else: n = fn
                key = (l.vert.index, ax, round(n.x, 2), round(n.y, 2), round(n.z, 2))
                if key not in cache: cache[key] = s.vert(p, n, (p[ua] * uvs + off[0], p[va] * uvs + off[1]), mat, col, 1, tint)
                ids.append(cache[key])
            for k in range(1, len(ids) - 1): s.tri(ids[0], ids[k], ids[k + 1])
        bm.free()


# ------------------------------------------------------------------ solids
def box(m, c, size, mat, col, bev=.015, seg=1, tint=0, rot=None, grain=None, drop=False):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, vec=V(size), verts=bm.verts)
    if bev > 0: bmesh.ops.bevel(bm, geom=list(bm.edges), offset=min(bev, min(size) * .3), segments=seg, affect='EDGES', profile=.5)
    if drop: bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.normal.y < -.9 or (drop == 2 and f.normal.z > .9)], context='FACES')
    xf = Matrix.Translation(V(c)) @ (rot or Matrix.Identity(4))
    m.mesh(bm, mat, col, tint, grain=grain if grain is not None else max(range(3), key=lambda k: size[k]), xf=xf)


def block(m, c, size, mat, col, ch=.02, tint=0, grain=0, rot=None, ends=True, back=False, under=False):
    """A block with chamfered front edges and only the faces a driver can see."""
    hx, hy, hz = size[0] / 2, size[1] / 2, size[2] / 2; ch = min(ch, hy * .6, hz * .6)
    prof = [(-hz, -hy), (-hz, hy - ch), (-hz + ch, hy), (hz - ch, hy), (hz, hy - ch), (hz, -hy)]
    off = (U(0, 5), U(0, 5)); C = V(c); M3 = rot.to_3x3() if rot else Matrix.Identity(3)
    W = lambda x, z, y: C + M3 @ V((x, y, z))
    segs = [(0, 1), (1, 2), (2, 3)] + ([(3, 4), (4, 5)] if back else []) + ([(5, 0)] if under else [])
    acc = 0
    for a, b in segs:
        (z0, y0), (z1, y1) = prof[a], prof[b]; L = math.hypot(z1 - z0, y1 - y0); n = M3 @ V((0, (z1 - z0) / L, -(y1 - y0) / L))
        i0 = len(m.v)
        for x in (-hx, hx):
            for (z, y), d in (((z0, y0), acc), ((z1, y1), acc + L)):
                uv = (x + off[0], d + off[1]) if grain == 0 else (d + off[0], x + off[1])
                m.vert(W(x, z, y), n, uv, mat, col, 1, tint)
        acc += L; m.grid(i0, 2, 2)
    if ends:
        for sg in (-1, 1):
            n = M3 @ V((sg, 0, 0)); ids = [m.vert(W(sg * hx, z, y), n, (z + off[0], y + off[1]), mat, col, 1, tint) for z, y in prof]
            for k in range(1, 5): m.tri(ids[0], ids[k], ids[k + 1])


def lathe(m, o, prof, mat, col, n=12, tint=0, xf=None, hard=True):
    """Turned profile of (radius, height), bottom to top."""
    o = V(o)
    for (r0, y0), (r1, y1) in zip(prof, prof[1:]):
        dr, dy = r1 - r0, y1 - y0; i0 = len(m.v)
        for r, y in ((r0, y0), (r1, y1)):
            for k in range(n + 1):
                a = k / n * math.tau; cs, sn = math.cos(a), math.sin(a)
                p = o + V((cs * r, y, sn * r)); nn = V((cs * dy, -dr, sn * dy))
                if xf is not None: p = xf @ p; nn = xf.to_3x3() @ nn
                m.vert(p, nn, (a * max(r0, r1), y), mat, col, 1, tint)
        m.grid(i0, 2, n + 1)


def tube(m, pts, rad, mat, col, n=6, tint=0, cap=False, ao=1.0):
    pts = [V(p) for p in pts]; side = None; acc = 0; i0 = len(m.v)
    for i, p in enumerate(pts):
        f = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        if i: acc += (p - pts[i - 1]).length
        side = (side - f * side.dot(f)).normalized() if side else f.cross(V((1, 0, 0)) if abs(f.y) > .95 else UP).normalized()
        up = f.cross(side); r = rad[i] if isinstance(rad, (list, tuple)) else rad
        for k in range(n + 1):
            a = k / n * math.tau; nn = side * math.cos(a) + up * math.sin(a)
            m.vert(p + nn * r, nn, (acc, k / n * r * 6.28), mat, col, ao, tint)
    m.grid(i0, len(pts), n + 1, True)
    if cap:
        c = m.vert(pts[-1], f, (0, 0), mat, col, ao, tint); b = i0 + (len(pts) - 1) * (n + 1)
        for k in range(n): m.tri(b + k + 1, b + k, c)


def decimate(bm, target):
    """Reduce a bmesh with Blender's collapse decimator."""
    me = bpy.data.meshes.new('t'); bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new('t', me); bpy.context.scene.collection.objects.link(ob)
    md = ob.modifiers.new('d', 'DECIMATE'); md.ratio = min(1, target / max(1, len(me.polygons) * 1.5))
    ev = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()); out = bmesh.new(); out.from_mesh(ev.to_mesh())
    ev.to_mesh_clear(); bpy.data.objects.remove(ob); bpy.data.meshes.remove(me)
    bmesh.ops.triangulate(out, faces=out.faces)
    return out


def boulder(m, c, size, col, tris=160, cuts=9, rough=.08, sub=3, tint=1):
    """Split granite: a hull cut by random planes, chipped with noise and decimated."""
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=1)
    for _ in range(cuts):
        n = V((U(-1, 1), U(-.3, 1), U(-1, 1))).normalized(); d = U(.55, .8)
        for v in bm.verts:
            e = v.co.dot(n) - d
            if e > 0: v.co -= n * e
    o = V((U(0, 50), U(0, 50), U(0, 50)))
    for v in bm.verts:
        q = v.co.copy(); v.co = q * (1 + rough * noise.fractal(q * 1.7 + o, 1, 2, 3) + rough * .5 * noise.noise(q * 5 + o))
        v.co = V((v.co.x * size[0], max(v.co.y, -.5) * size[1], v.co.z * size[2]))
    bm = decimate(bm, tris)
    m.mesh(bm, ROCK, col, tint, smooth=.4, uvs=.6, xf=Matrix.Translation(V(c)) @ Matrix.Rotation(U(0, 6.28), 4, 'Y'))


def scholar(m, c, h, r, col, tris=500):
    """Eroded limestone pillar with waists, overhangs and hollows."""
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=4, radius=1)
    o = V((U(0, 50), U(0, 50), U(0, 50))); ph = U(0, 6)
    for v in bm.verts:
        q = v.co.copy(); t = q.y * .5 + .5
        rad = r * (.55 + .5 * math.sin(t * 7 + ph) * .5 + .45 * t) * (1 - .5 * max(0, t - .85) * 6)
        a = math.atan2(q.z, q.x); ring = math.hypot(q.x, q.z)
        k = min(1, ring * 1.6)
        p = V((math.cos(a) * rad * k, t * h, math.sin(a) * rad * k * .7))
        n1 = noise.ridged_multi_fractal(p * 1.3 + o, 1, 2, 3, 1, 2)
        hole = max(0, noise.noise(p * 2.2 + o) - .15)
        s = 1 + .35 * (n1 - .8) - 1.6 * hole
        p.x = p.x * s + .25 * math.sin(t * 3 + ph) * t; p.z *= s; p.y += .12 * noise.noise(p * 3 + o) * t
        v.co = p
    bm = decimate(bm, tris)
    m.mesh(bm, ROCK, col, 1, smooth=.7, uvs=.5, xf=Matrix.Translation(V(c)))


def rockery(m, col):
    """A group of scholar rocks: one tall peak among lesser ones."""
    scholar(m, (0, -.2, 0), 3.4, .75, col, 420)
    for x, z, h, r in ((1.1, .2, 2.2, .6), (-1.0, -.1, 1.7, .55), (.5, -.7, 1.0, .5), (-.5, .6, 2.6, .5), (1.8, -.4, .9, .45)):
        scholar(m, (x, -.2, z), h, r, jit(col, .12), 200)


def boolean(bm, cutters):
    """Subtract cutter meshes with Blender's exact boolean."""
    def obj(b):
        me = bpy.data.meshes.new('b'); b.to_mesh(me); ob = bpy.data.objects.new('b', me); bpy.context.scene.collection.objects.link(ob); return ob
    ob = obj(bm); cs = []
    for cb in cutters:
        co = obj(cb); cs.append(co); md = ob.modifiers.new('c', 'BOOLEAN'); md.operation = 'DIFFERENCE'; md.solver = 'EXACT'; md.object = co
    ev = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()); out = bmesh.new(); out.from_mesh(ev.to_mesh()); ev.to_mesh_clear()
    for o in [ob] + cs: me = o.data; bpy.data.objects.remove(o); bpy.data.meshes.remove(me)
    bm.free(); return out


def cyl(c, r, d):
    b = bmesh.new(); bmesh.ops.create_cone(b, cap_ends=True, segments=32, radius1=r, radius2=r, depth=d)
    bmesh.ops.translate(b, vec=V(c), verts=b.verts); return b


# ------------------------------------------------------------------ foliage
def celluv(c, u, v):
    a, b, d, e = c['rect']; return (a + (d - a) * u, b + (e - b) * v)


class Plant(Model):
    def __init__(s, name, centre=(0, 0, 0), lift=.6, rad=1.0):
        super().__init__(name); s.c = V(centre); s.lift = lift; s.rad = rad; s.leafy = True

    def nrm(s, p, own=None, k=.3):
        n = ((V(p) - s.c).normalized() + UP * s.lift).normalized()
        if own is not None:
            if own.dot(n) < 0: own = -own
            n = (n * (1 - k) + own * k).normalized()
        return n

    def card(s, key, p, d, side, L, W=None, col=(1, 1, 1), tint=0, ao=1.0):
        c = CELLS[key]; W = W or L * c['sizeM'][0] / c['sizeM'][1]
        d = V(d).normalized(); side = (V(side) - d * V(side).dot(d)).normalized(); p = V(p)
        pu, pv = c['pivot']; own = side.cross(d)
        pts = c.get('outline') or [(0, 0), (1, 0), (1, 1), (0, 1)]
        if len(pts) > 6: pts = [(0, 0), (1, 0), (1, 1), (0, 1)]
        i0 = len(s.v)
        for u, v in pts:
            q = p + side * ((u - pu) * W) + d * ((v - pv) * L)
            s.vert(q, s.nrm(q, own), celluv(c, u, v), c['layer'], col, ao, tint)
        for k in range(1, len(pts) - 1): s.tri(i0, i0 + k, i0 + k + 1)

    def strip(s, key, pts, side, W, col=(1, 1, 1), tint=0, half=False, fold=0.0):
        """Curved card along a path. `half` roots the card's left edge on the path, for one side of a frond."""
        c = CELLS[key]; i0 = len(s.v); n = len(pts)
        for i, p in enumerate(pts):
            t = i / (n - 1); f = (pts[min(i + 1, n - 1)] - pts[max(i - 1, 0)]).normalized()
            sd = (side - f * side.dot(f)).normalized(); own = sd.cross(f)
            if own.y < 0: own = -own
            w = W(t) if callable(W) else W
            a, b = (p, p + sd * w + own * fold * w) if half else (p - sd * w / 2, p + sd * w / 2)
            s.vert(a, s.nrm(a, own, .4), celluv(c, 0, t), c['layer'], col, 1, tint)
            s.vert(b, s.nrm(b, own, .4), celluv(c, 1, t), c['layer'], col, 1, tint)
        s.grid(i0, n, 2)

    def blade(s, pts, side, W, col, tint=1, tip=None):
        """Modelled strap leaf with a folded midrib."""
        i0 = len(s.v); n = len(pts)
        for i, p in enumerate(pts):
            t = i / (n - 1); f = (pts[min(i + 1, n - 1)] - pts[max(i - 1, 0)]).normalized()
            sd = (side - f * side.dot(f)).normalized(); own = sd.cross(f)
            if own.y < 0: own = -own
            w = W * (math.sin(min(1, .25 + t * .9) * math.pi) * .8 + .2) * (1 - t ** 3)
            cc = col if tip is None else tuple(a + (b - a) * t for a, b in zip(col, tip))
            for u, o in ((0, -1), (.5, 0), (1, 1)):
                q = p + sd * (o * w / 2) + own * (abs(o) * w * .18)
                s.vert(q, s.nrm(q, (own + sd * o * .5).normalized(), .45), (u, t), BLADE, cc, 1, tint)
        s.grid(i0, n, 3)


def arc(o, az, el, L, droop, n=4):
    p = V(o); pts = [p.copy()]
    for i in range(n):
        e = el - droop * (i + .5) / n; p = p + dirv(az, e) * (L / n); pts.append(p.copy())
    return pts


GREEN = (.075, .15, .035); LIMEY = (.16, .2, .04); DEEP = (.05, .11, .035); RED = (.2, .05, .04); GOLD = (.28, .22, .04); SILVER = (.17, .22, .2)


def leafs(m, key, o, az, el, L, W, droop, col, n=3, twist=0.0):
    """One textured leaf bent along an arc."""
    sd = sidev(az + twist) + UP * (twist * .8)
    m.strip(key, arc(o, az, el, L, droop, n), sd.normalized(), W, col, 1)


def tuft(name, h, col=(1, 1, 1), n=8, keys=('turf0', 'turf1'), w=1.5):
    """Grass clump: crossed sprays under a few arching straps."""
    m = Plant(name, (0, -h * .4, 0), .6, h)
    for i in range(4):
        az = i * .785 + U(0, .4); d = (UP + dirv(az + 1.57, 0) * U(-.25, .25)).normalized()
        m.card(keys[i % len(keys)], dirv(az, 0) * h * .1, d, sidev(az), h * U(1.05, 1.3), h * w * U(1.0, 1.3), jit(col, .12), 1)
    for i in range(n):
        az = i * 2.4 + U(-.3, .3)
        leafs(m, 'strap', dirv(az, 0) * h * .15, az, U(.9, 1.4), h * U(1.0, 1.5), h * .16, U(.8, 1.7), jit(col, .2), 3, U(-.5, .5))
    return m


def lily(name, h, col=(1, 1, 1), n=14, W=.2, key='strap'):
    m = Plant(name, (0, -h * .3, 0), .6, h)
    for i in range(2): m.card('lod-cluster.strap', (0, 0, 0), UP, sidev(i * 1.57 + .4), h * 1.15, h * 1.5, jit(col, .1), 1)
    for i in range(n):
        az = i * 2.4; el = 1.45 - .75 * i / n + U(-.1, .1)
        leafs(m, key, (0, .02, 0), az, el, h * U(1.1, 1.6), h * W * 1.3, U(1.0, 1.8), jit(col, .25), 3, U(-.4, .4))
    return m


def bromeliad(name, h, col, heart, bract='bract1'):
    m = Plant(name, (0, -h * .5, 0), .8, h)
    for i in range(13):
        az = i * 2.4; k = i / 13; el = 1.35 - .95 * k
        inner = k < .35
        leafs(m, heart if inner else 'paddle0', (0, .03, 0), az, el, h * (.8 + .7 * k), h * .42, .5 + .6 * k, jit((1.15, 1.05, .95) if inner else col, .15), 3)
    m.card(bract, (0, h * .25, 0), UP, sidev(.3), h * .55, col=(.7, .6, .6)); m.card(bract, (0, h * .25, 0), UP, sidev(1.9), h * .55, col=(.7, .6, .6))
    return m


def shrub(name, r, h, keys, n=26, size=.5, col=(1, 1, 1), core='core.murraya', lump=.25, flat=1.0, fill=None):
    c = V((0, h * .5, 0)); m = Plant(name, c - UP * h * .15, .45, r); o = V((U(0, 40), 0, 0))
    if core:
        bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=1, radius=1); cc = CELLS[core]
        for f in bm.faces:
            ids = []
            for j, v in enumerate(f.verts):
                q = v.co; k = .74 + lump * noise.noise(q * 1.5 + o)
                p = c + V((q.x * r * k, q.y * h * .5 * k, q.z * r * k * flat))
                ids.append(m.vert(p, m.nrm(p), celluv(cc, *[(.15, .15), (.85, .2), (.5, .85)][j]), cc['layer'], sc(col, .7), .8, 1))
            m.tri(*ids)
        bm.free()
    if fill:
        for i in range(3): m.card(fill, (0, h * (.5 if CELLS[fill]['pivot'][1] > .4 else .12), 0), UP, sidev(i * 1.047), h * 1.1, r * 2.2 * (.9 + flat * .1), sc(col, .85), 1)
    for i in range(n):
        y = 1 - 1.6 * (i + .5) / n; rr = math.sqrt(max(0, 1 - y * y)); a = i * 2.4
        q = V((math.cos(a) * rr, y, math.sin(a) * rr)); k = .82 + lump * noise.noise(q * 1.5 + o) + U(-.08, .08)
        p = c + V((q.x * r * k, q.y * h * .5 * k, q.z * r * k * flat)); p.y = max(p.y, size * .3)
        d = (q * .5 + UP * .8 + V((U(-.4, .4), 0, U(-.4, .4)))).normalized()
        sd = d.cross(q + V((U(-.6, .6), U(-.3, .3), U(-.6, .6))))
        if sd.length < .01: sd = V((1, 0, 0))
        L = size * U(.8, 1.25); m.card(R.choice(keys), p - d * L * .4, d, sd, L, col=jit(col, .28), tint=1)
    return m


def frond(m, o, az, el, L, W, key, droop=1.0, fold=.35, n=4, col=(1, 1, 1)):
    pts = arc(o, az, el, L, droop, n); w = lambda t: W * (.35 + .65 * math.sin(min(1, t * 1.1 + .1) * math.pi) ** .7 + .1)
    for sg in (1, -1): m.strip(key, pts, sidev(az) * sg, w, col, 1, True, fold)


def cycad(name, trunk, L, n=14):
    m = Plant(name, (0, trunk - L * .3, 0), .7, L)
    r = .16 + L * .05
    prof = [(r * 1.15, -.2)] + [(r * (1.08 if i % 2 else .95), trunk * i / 4) for i in range(1, 5)] + [(r * .5, trunk + .15)]
    lathe(m, (0, 0, 0), prof, PALM, (.9, .8, .7), 6)
    for i in range(n):
        k = i / n; az = i * 2.4; el = 1.25 - 1.05 * k + U(-.1, .1)
        frond(m, (math.cos(az) * r * .5, trunk + .1 - k * .12, math.sin(az) * r * .5), az, el, L * U(.85, 1.1), L * .26, 'mac' if i % 2 else 'fox1', .5 + .5 * k, .45, 3, jit((.95, 1.0, .85), .25))
    return m


def lady(name, h=1.6, n=11):
    """Rhapis: a dense clump of thin canes carrying small split fans."""
    m = Plant(name, (0, h * .3, 0), .4, .8)
    for i in range(3): m.card('lod-cluster.deep0', (0, h * .05, 0), UP, sidev(i * 1.05), h * .8, 1.3, (.7, .8, .65), 1)
    for i in range(n):
        az = i * 2.4; b = V((math.cos(az), 0, math.sin(az))) * U(.05, .5); H = h * U(.6, 1)
        top = b + V((math.cos(az) * .3, H, math.sin(az) * .3))
        if i % 3 == 0: tube(m, [b, top], .015, PLAIN, (.08, .07, .04), 3)
        for j in range(6):
            t = .25 + .75 * j / 5; p = b.lerp(top, t); a = az + U(-1.6, 1.6)
            d = dirv(a, U(-.1, .7)); q = p + d * .12
            m.card('fan0', q + d * .12, (d + UP * .3), sidev(a + U(-.7, .7)), U(.42, .58), col=jit((.95, 1.05, .9), .25), tint=1)
    return m


def dracaena(name, h=2.8, col=(1.15, 1.1, .8)):
    """Song of India: a full column of leaning stems clothed in rosettes of yellow-edged leaves."""
    m = Plant(name, (0, h * .35, 0), .45, 1.0)
    for i in range(3):
        for j in range(4): m.card('lod-cluster.gold0' if (i + j) % 3 else 'lod-cluster.deep0', dirv(i * 2.1 + j, 0) * .2 + UP * h * (.1 + j * .21), UP, sidev(i * 1.05 + j), h * .36, 1.5 - j * .15, sc(col, .85), 1)
    for i in range(8):
        az = i * .8 + U(0, .5); H = h * U(.6, 1); lean = U(.3, .75)
        at = lambda t: V((math.cos(az) * lean * t ** 1.3, H * t, math.sin(az) * lean * t ** 1.3))
        tube(m, [at(t) for t in (0, .5, 1)], [.035, .03, .02], BARK, (.8, .75, .65), 3)
        for j in range(10):
            p = at(.2 + .8 * j / 9); a = az + j * 2.4; d = dirv(a, U(.0, 1.0))
            m.card(R.choice(['spray', 'tuft.gold0', 'gold0', 'sprig.gold0']), p, d, sidev(a), U(.6, .8), U(.5, .65), jit(col, .22), 1)
    return m


def cordyline(name, h=1.0, key='ti', col=(1.2, 1.2, 1.2), fill='lod-cluster.ti'):
    m = Plant(name, (0, h * .4, 0), .5, .5)
    for i in range(2): m.card(fill, (0, h * .15, 0), UP, sidev(i * 1.57), h * .9, h * .9, col, 1)
    for i in range(3):
        az = i * 2.1; H = h * U(.6, 1); top = V((math.cos(az) * .15, H * .6, math.sin(az) * .15))
        tube(m, [(0, 0, 0), top], .02, PLAIN, (.1, .07, .05), 3)
        for j in range(6):
            a = j * 2.4 + i; k = j / 6
            leafs(m, key, top - UP * k * .3 * h, a, 1.3 - .9 * k, h * .6, h * .22, .7, jit(col, .2), 2, U(-.4, .4))
    return m


def fern(name, h=.6, n=9, key=('fern', 'fern1'), col=(1, 1, 1)):
    m = Plant(name, (0, -h * .3, 0), .7, h)
    for i in range(2): m.card('lod-cluster.fern', (0, 0, 0), UP, sidev(i * 1.57), h * 1.1, h * 1.6, col, 1)
    for i in range(n):
        az = i * 2.4; k = i / n
        m.strip(R.choice(key), arc((0, .02, 0), az, 1.3 - .8 * k, h * U(1.2, 1.6), 1.3, 3), sidev(az), h * .5, jit(col, .15), 1)
    return m


def broad(name, h=1.0, keys=('alo0', 'alo1'), n=9, col=(1, 1, 1), fill=None):
    m = Plant(name, (0, h * .2, 0), .7, h)
    for i in range(2 if fill else 0): m.card(fill, (0, 0, 0), UP, sidev(i * 1.57), h * 1.1, h * 1.3, sc(col, .9), 1)
    for i in range(n):
        az = i * 2.4; p = dirv(az, U(.7, 1.3)) * h * U(.5, .9)
        tube(m, [(0, 0, 0), p], .015, PLAIN, (.08, .12, .04), 3)
        m.card(R.choice(keys), p, dirv(az, U(-.2, .7)), sidev(az), h * U(.6, .85), col=jit(col, .12), tint=1)
    return m


def heliconia(name, h=1.5):
    m = Plant(name, (0, h * .3, 0), .6, h)
    for i in range(3): m.card('lod-cluster.heli0' if i % 2 else 'lod-cluster.heli1', (0, 0, 0), UP, sidev(i * 1.05), h * 1.15, h * .9, jit((.9, 1, .9)), 1)
    for i in range(6):
        az = i * 2.4; p = dirv(az, 1.2) * h * U(.4, .7)
        tube(m, [(0, 0, 0), p], .015, PLAIN, (.08, .12, .04), 3)
        leafs(m, '3:paddle0', p, az, U(.6, 1.1), h * .7, h * .25, .8, jit((1.1, 1.15, 1)), 3, U(-.4, .4))
    return m


def fanpalm(name, trunk, L, col, n=22, mat=None):
    """Young fan palm: a short stout trunk under a ball of stiff, tilted fans."""
    m = Plant(name, (0, trunk, 0), .35, L); r = .2
    lathe(m, (0, 0, 0), [(r * 1.4, -.2), (r * 1.1, .3), (r, trunk * .7), (r * 1.25, trunk), (r * .6, trunk + .25)], PALM, (.8, .75, .7), 8)
    for i in range(n):
        k = i / n; az = i * 2.4; el = 1.35 - 1.8 * k + U(-.1, .1)
        o = V((0, trunk + .1, 0)); d = dirv(az, el); p = o + d * L * .6
        tube(m, [o, p], [.035, .02], PLAIN, (.12, .12, .1), 3)
        c = CELLS['fan0']; i0 = len(m.v); sd = sidev(az); up = sd.cross(d).normalized()
        if up.y < 0: up = -up
        tw = U(-.8, .8); sd2 = (sd * math.cos(tw) + up * math.sin(tw)).normalized(); up2 = sd2.cross(d).normalized()
        if up2.y < 0: up2 = -up2
        tilt = (d + up2 * .45).normalized(); S = L * U(.95, 1.15); cc = jit(col, .15)
        for j in range(3):
            for q in range(3):
                u, v = q / 2, j / 2
                pos = p + sd2 * ((u - .5) * S) + tilt * ((v - .4) * S) - up2 * (abs(u - .5) * .35 * S + (v - .4) ** 2 * .4 * S)
                m.vert(pos, m.nrm(pos, up2, .4), celluv(c, u, v), mat or c['layer'], sc(cc, .65 + .55 * v), 1, 1)
        m.grid(i0, 3, 3)
    return m


def cane(name, h=3.0, n=5):
    """Clumping palm: slim dark stems curving out under arching fronds, with younger fronds at the foot."""
    m = Plant(name, (0, h * .5, 0), .5, 1.4)
    for i in range(n):
        az = i * 2.4 + U(-.3, .3); H = h * U(.5, 1); sp = .3 + 1.1 * (1 - H / h)
        at = lambda t: V((math.cos(az) * (.1 + sp * t ** 1.5), H * t - .2 * (1 - t), math.sin(az) * (.1 + sp * t ** 1.5)))
        tube(m, [at(t) for t in (0, .35, .7, 1)], [.06, .05, .045, .04], PALM, (.3, .28, .24), 5)
        for j in range(7): frond(m, at(1), az + j * .9 + U(0, .5), U(.1, 1.15), U(1.1, 1.6), .34, 'cane' if j % 2 else 'alex', 1.3, -.3, 3, jit((.88, .95, .82), .25))
    for j in range(6): frond(m, (0, .3, 0), j * 1.05 + U(0, .4), U(.9, 1.3), U(1.1, 1.5), .3, 'cane', 1.1, -.3, 3, jit((.95, 1.05, .9)))
    return m


def coco(name, h=4.6, lean=1.2):
    """Young leaning coconut palm; leans toward -z."""
    top = V((0, h, -lean)); m = Plant(name, top - UP * .8, .5, 2.5)
    pts = [V((0, h * t - .3 * (1 - t), -lean * t ** 1.6)) for t in (0, .2, .4, .6, .8, 1)]
    tube(m, pts, [.22, .17, .15, .14, .13, .15], PALM, (.85, .8, .75), 7)
    for i in range(22):
        k = i / 22; az = i * 2.4
        frond(m, top, az, 1.15 - 1.5 * k, U(2.3, 2.9), .75, 'coco0' if i % 2 else 'coco1', 1.1 + .6 * k, -.5, 4, jit((1.15, 1.15, 1.0), .12))
    return m


def frangipani(name, h=3.0):
    m = Plant(name, (0, h * .6, 0), .6, 1.5)
    def branch(p, d, L, r, depth):
        e = p + d * L; mid = p.lerp(e, .5) + UP * .08
        tube(m, [p, mid, e], [r, r * .85, r * .7], BARK, (.62, .6, .58), 5 if depth < 2 else 4)
        if depth < 3:
            for k in range(3 if depth == 0 else 2):
                az = math.atan2(d.z, d.x) + k * 2.1 + U(-.6, .6) + depth
                branch(e, (d + dirv(az, .4) * 1.0).normalized(), L * .72, r * .7, depth + 1)
        else:
            a = U(0, 6)
            m.card('ros0', e + UP * .05, dirv(a, .3), sidev(a), .75, col=jit((1.05, 1.1, 1)), tint=1)
            for j in range(3): m.card('side0', e - UP * .12, (UP + dirv(a + j * 2.1, 0) * .5), sidev(a + j * 2.1), .55, col=jit((1.05, 1.1, 1)), tint=1)
            m.card('lod-cluster1', e - UP * .25, UP, sidev(a), .7, col=jit((.9, .95, .9)), tint=1)
            m.card('bloom1', e + UP * .15, dirv(a, 1.0), sidev(a), .32, col=(.7, .7, .66))
    branch(V((0, -.2, 0)), V((.1, 1, -.25)).normalized(), h * .4, .11, 0)
    return m


def bamboo(name, h=4.0):
    m = Plant(name, (0, h * .5, 0), .4, 1)
    for i in range(10):
        az = i * 2.4; H = h * U(.7, 1); b = V((math.cos(az) * .35, 0, math.sin(az) * .35)); top = b + V((math.cos(az) * .7, H, math.sin(az) * .7))
        tube(m, [b, b.lerp(top, .6), top], [.035, .03, .012], PLAIN, jit((.14, .13, .06), .2), 4)
        for j in range(6):
            p = b.lerp(top, .45 + j * .11); a = az + U(-1, 1)
            m.card('spray' if j % 2 else 'twig.phyl0', p, dirv(a, U(-.6, .3)), sidev(a), .9, .7, jit((1.15, 1.2, .85)), 1)
    return m


# ------------------------------------------------------------------ hardscape
STONE = (.5, .5, .5)   # tinted at placement
TIMBER = (.5, .5, .5)
DARK = (.045, .046, .05)
WARM = (1.0, .78, .5)


def kerb(name, L=2.0, h=.16, w=.25):
    m = Model(name)
    for i in range(2): block(m, (L / 4 + i * L / 2, (h - .6) / 2, w / 2), (L / 2 - .012, h + .6, w), CAST, jit(STONE, .1), .025, 1, back=True)
    return m


def channel(name, L=2.0):
    """Stone-lined drain beside a low kerb."""
    m = kerb(name, L, .16, .2)
    block(m, (L / 2, -.04, .42), (L, .1, .44), CONCRETE, (.1, .1, .095), .005, ends=False)
    for i in range(4): block(m, (.25 + i * .5, .04, .72), (.48, .24, .2), GRANITE, jit(STONE, .15), .03, 1)
    return m


def wall(name, L=2.4, h=.5, courses=3, cap=True, wood=False):
    """Coursed stone retaining wall with an overhanging coping."""
    m = Model(name); ch = (h - .1) / courses
    block(m, (L / 2, (h - .1 - 1.5) / 2, .2), (L, h - .1 + 1.5, .3), PLAIN, (.04, .04, .04), .005)
    for c in range(courses):
        x = 0; first = U(.25, .6)
        while x < L - .01:
            w = min(first if x == 0 else U(.4, .8), L - x)
            if L - x - w < .2: w = L - x
            block(m, (x + w / 2, c * ch + ch / 2, .17 + U(-.02, .02)), (w - .015, ch - .012, .3), GRANITE, jit(STONE, .2), .02, 1, rot=Matrix.Rotation(U(-.03, .03), 4, 'Y'))
            x += w
    if cap:
        if wood:
            for k in range(4): block(m, (L / 2, h - .05, .02 + k * .115), (L - .01, .07, .1), WOOD, jit(TIMBER, .12), .012, 2, back=True)
        else:
            for k in range(2): block(m, (L / 4 + k * L / 2, h - .05, .2), (L / 2 - .01, .1, .5), CAST, jit(sc(STONE, 1.15), .06), .02, 1, back=True, under=True)
    return m


def rubble(name, L=2.4, h=.5):
    """Dry-laid wall of split fieldstone holding a bank."""
    m = Model(name)
    block(m, (L / 2, (h - 1.2) / 2 - .05, .25), (L, h + 1.1, .35), PLAIN, (.03, .03, .03), .01)
    for c, (y, s) in enumerate(((.12, .24), (.36, .2))):
        x = U(0, .2)
        while x < L:
            w = U(.28, .45)
            boulder(m, (x + w / 2, y * h / .5, .15 + c * .12), (w * .62, s * .62 * h / .5, .26), jit(STONE, .25), 36, 6, .1, 2)
            x += w
    return m


def slatwall(name, L=2.4, h=.5):
    """Planter faced with spaced hardwood battens under a timber seat."""
    m = Model(name)
    block(m, (L / 2, (h - 1.5) / 2 - .05, .22), (L, h + 1.4, .3), PLAIN, (.03, .025, .02), .005)
    n = 4; bh = (h - .16) / n
    for k in range(n): block(m, (L / 2, .08 + bh * (k + .5), .05), (L - .01, bh - .025, .05), WOOD, jit(TIMBER, .15), .01, 2, under=True)
    for k in range(4): block(m, (L / 2, h - .04, .03 + k * .12), (L - .01, .06, .105), WOOD, jit(TIMBER, .12), .012, 2, back=True)
    box(m, (L / 2, .03, .06), (L * .5, .025, .02), GLOW, sc(WARM, 2.0), 0)
    return m


def sleeper(name, L=2.4):
    """Stacked timber sleepers edging a bed."""
    m = Model(name)
    for c in range(2):
        cut = U(.8, 1.6)
        for a, b in ((0, cut), (cut, L)):
            block(m, ((a + b) / 2, .1 + c * .2 - .05, .13 + c * .04), (b - a - .015, .2 if c else .3, .22), WOOD, jit(TIMBER, .18), .025, 2, back=True)
    return m


def fence(name, L=2.4, h=.95):
    """Timber post-and-rail fence."""
    m = Model(name)
    box(m, (.06, (h - .4) / 2, .1), (.12, h + .4, .12), WOOD, jit(TIMBER), .015, 1, 2, grain=1, drop=1)
    block(m, (.06, h + .02, .1), (.15, .04, .15), WOOD, jit(TIMBER), .015, 2, back=True)
    block(m, (L / 2, h - .08, .1), (L, .07, .16), WOOD, jit(TIMBER), .015, 2, ends=False, back=True, under=True)
    for y in (.35, .62): block(m, (L / 2, y, .1), (L, .09, .045), WOOD, jit(TIMBER), .01, 2, ends=False, back=True)
    return m


def balustrade(name, L=2.4, h=1.0):
    """Steel balustrade with a timber handrail and tensioned wires."""
    m = Model(name)
    box(m, (.03, h / 2, 0), (.07, h, .1), METAL, (.2, .21, .22), 0)
    block(m, (L / 2, h, 0), (L, .08, .18), WOOD, sc(TIMBER, 1.3), .02, 2, ends=False, back=True, under=True)
    for k in range(1, 12): box(m, (k * L / 12, h / 2, 0), (.025, h, .025), PLAIN, (.16, .17, .18), 0)
    box(m, (L / 2, .12, 0), (L, .05, .05), PLAIN, (.16, .17, .18), 0)
    return m


def pier(name):
    """Stone pier that ends a wall run, capped and carrying a small lantern."""
    m = Model(name)
    box(m, (0, .05, 0), (.5, 1.3, .5), GRANITE, STONE, .03, 1, 1, drop=1)
    box(m, (0, .75, 0), (.6, .1, .6), CAST, sc(STONE, 1.15), .025, 1, 1)
    box(m, (0, .9, 0), (.2, .2, .2), GLOW, sc(WARM, 2.4), 0)
    box(m, (0, 1.03, 0), (.3, .06, .3), METAL, DARK, .015)
    for x in (-.1, .1):
        for z in (-.1, .1): box(m, (x, .9, z), (.03, .2, .03), PLAIN, DARK, 0)
    return m


def swan(name, h=5.6):
    """Dark swan-neck lamp pole; the arm reaches toward -z."""
    m = Model(name)
    pts = [(0, -.3, 0), (0, h - 1.4, 0)] + [(0, h - 1.4 + 1.3 * math.sin(a), -1.3 + 1.3 * math.cos(a)) for a in (.3, .6, .9, 1.2, 1.57)] + [(0, h - .12, -1.9)]
    tube(m, pts, [.1, .07, .065, .06, .055, .05, .05, .045], METAL, DARK, 8)
    lathe(m, (0, 0, 0), [(.16, -.3), (.16, .5), (.1, .6)], METAL, DARK, 8)
    lathe(m, (0, h - .2, -2.1), [(.001, -.02), (.2, 0), (.26, .06), (.15, .16), (.001, .2)], METAL, DARK, 10)
    lathe(m, (0, h - .2, -2.1), [(.001, -.05), (.17, -.01)], GLOW, sc(WARM, 4), 10)
    return m


def deck(name, L=2.4, D=3.0):
    """Timber viewing deck."""
    m = Model(name)
    block(m, (L / 2, -.8, D / 2), (L, 1.5, D), PLAIN, (.04, .03, .025), .01, back=True)
    for k in range(12): block(m, (L / 2, -.03, .12 + k * .25), (L - .01, .06, .23), WOOD, jit(TIMBER, .15), .01, 2)
    block(m, (L / 2, -.15, .02), (L, .25, .06), WOOD, sc(TIMBER, .8), .01, 2)
    return m


def pool(name):
    """Stone-edged basin for scholar rocks."""
    m = Model(name); N = 18
    rim = [V((math.cos(a) * 2.6 * (1 + .1 * math.sin(3 * a)), 0, math.sin(a) * 1.5 * (1 + .12 * math.cos(2 * a)))) for a in [i / N * math.tau for i in range(N)]]
    c = m.vert((0, .12, 0), UP, (0, 0), WATER, (1, 1, 1))
    ids = [m.vert(p + UP * .12, UP, (p.x, p.z), WATER, (1, 1, 1)) for p in rim]
    for i in range(N): m.tri(c, ids[i], ids[(i + 1) % N])
    for i in range(N):
        a, b = rim[i], rim[(i + 1) % N]; d = b - a; mid = (a + b) / 2
        ang = math.atan2(-d.z, d.x)
        block(m, (mid.x, .0, mid.z), (d.length + .06, .5, .32), GRANITE, jit(STONE, .2), .04, 1, rot=Matrix.Rotation(ang, 4, 'Y'), back=True)
    return m


def bollard(name, col=DARK):
    m = Model(name)
    lathe(m, (0, 0, 0), [(.14, -.2), (.14, .04), (.11, .06), (.11, .66), (.08, .68)], METAL, col, 10)
    lathe(m, (0, 0, 0), [(.082, .67), (.082, .8)], GLOW, sc(WARM, 3.2), 10)
    for k in range(3):
        a = k * 2.094; box(m, (math.cos(a) * .095, .74, math.sin(a) * .095), (.03, .14, .03), METAL, col, 0, rot=Matrix.Rotation(-a, 4, 'Y'))
    lathe(m, (0, 0, 0), [(.08, .79), (.14, .8), (.14, .84), (.1, .9), (.001, .93)], METAL, col, 10)
    return m


def spike(name):
    m = Model(name)
    tube(m, [(0, -.1, 0), (0, .15, 0)], .015, PLAIN, DARK, 3)
    a, b = V((0, .15, -.05)), V((0, .3, .08))
    tube(m, [a, b], [.05, .065], PLAIN, DARK, 6); tube(m, [b, b + (b - a).normalized() * .01], [.055, .001], GLOW, sc(WARM, 4), 6)
    return m


def bench(name):
    """Slatted timber bench on white tubular frames, facing the path."""
    m = Model(name)
    for k in range(5): box(m, (0, .45 - .01 * k, -.22 + k * .1), (1.9, .04, .085), WOOD, jit(TIMBER), .01, 1, 2, grain=0)
    for k in range(4): box(m, (0, .58 + k * .1, .26 + k * .03), (1.9, .085, .035), WOOD, jit(TIMBER), .01, 1, 2, grain=0, rot=Matrix.Rotation(.28, 4, 'X'))
    for x in (-.8, .8):
        tube(m, [(x, 0, -.2), (x, .42, -.2), (x, .4, .22), (x, .95, .38)], .025, METAL, (.6, .6, .58), 6)
        tube(m, [(x, 0, .25), (x, .41, .2)], .025, METAL, (.6, .6, .58), 6)
        tube(m, [(x, .42, -.18), (x, .62, -.2), (x, .66, -.12), (x, .66, .28)], .022, METAL, (.6, .6, .58), 6)
    return m


def curvebench(name):
    """Curved hardwood bench on a stone plinth, as at the foot of the conservatories."""
    m = Model(name); N = 10; rad = 6
    P = lambda i, o, y: V((math.sin((i / N - .5) * .7) * (rad + o), y, (rad + o) * math.cos((i / N - .5) * .7) - rad + .5))
    def sweep(o0, o1, y0, y1, mat, col, tint):
        prof = [(o0, y0), (o0, y1 - .01), (o0 + .01, y1), (o1 - .01, y1), (o1, y1 - .01), (o1, y0)]
        for (a, b), (c, d) in zip(prof, prof[1:]):
            i0 = len(m.v); L = math.hypot(c - a, d - b); no, ny = -(d - b) / L, (c - a) / L
            for i in range(N + 1):
                out = (P(i, 1, 0) - P(i, 0, 0)).normalized(); n = out * no + UP * ny
                m.vert(P(i, a, b), n, (i * .42, 0), mat, col, 1, tint); m.vert(P(i, c, d), n, (i * .42, L), mat, col, 1, tint)
            m.grid(i0, N + 1, 2)
        for i, sg in ((0, -1), (N, 1)):
            n = (P(min(N, i + 1), 0, 0) - P(max(0, i - 1), 0, 0)).normalized() * sg
            ids = [m.vert(P(i, o, y), n, (o, y), mat, col, 1, tint) for o, y in prof]
            for k in range(1, 5): m.tri(ids[0], ids[k], ids[k + 1])
    sweep(.08, .45, -.3, .36, CAST, STONE, 1)
    for k in range(5): sweep(k * .115, k * .115 + .1, .38, .45, WOOD, jit(TIMBER), 2)
    sweep(.06, .1, .3, .33, GLOW, sc(WARM, 1.2), 0)
    return m


def sign(m, key, c, w, h, lit=1.0, back=False, tilt=0.0):
    """A face of the sign sheet centred on c, facing -z (or +z)."""
    x, y, pw, ph = SIGNS[key]; u0, u1, v0, v1 = x / 1024, (x + pw) / 1024, 1 - (y + ph) / 2048, 1 - y / 2048
    sg = 1 if back else -1  # seen from -z, the viewer's right is -x
    up = V((0, math.cos(tilt), -sg * math.sin(tilt))); n = V((0, math.sin(tilt), sg * math.cos(tilt)))
    rt = V((sg, 0, 0)) * (w / 2); up = up * (h / 2); c = V(c); i0 = len(m.v)
    for p, uv in ((c - rt - up, (u0, v0)), (c + rt - up, (u1, v0)), (c + rt + up, (u1, v1)), (c - rt + up, (u0, v1))):
        m.vert(p, n, uv, SIGN, (lit, lit, lit))
    m.tri(i0, i0 + 1, i0 + 2); m.tri(i0, i0 + 2, i0 + 3)


def totem(name, key='info', w=.62, h=2.6):
    """Dark wayfinding monolith with lit lettering, facing -z."""
    m = Model(name)
    bm = bmesh.new(); a = w / 2; prof = [(-a, 0), (a, 0), (a, h - .35), (a - .22, h), (-a, h)]
    f = bm.faces.new([bm.verts.new((x, y, -.09)) for x, y in prof])
    r = bmesh.ops.extrude_face_region(bm, geom=[f]); bmesh.ops.translate(bm, vec=(0, 0, .18), verts=[g for g in r['geom'] if isinstance(g, bmesh.types.BMVert)])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bmesh.ops.bevel(bm, geom=list(bm.edges), offset=.015, segments=1, affect='EDGES')
    m.mesh(bm, BRONZE, (.06, .055, .055))
    box(m, (0, -.1, 0), (w + .2, .5, .36), GRANITE, STONE, .02, 1, 1, drop=1)
    x, y, pw, ph = SIGNS[key]; sw = w - .16; sh = min(h - .6, sw * ph / pw); sw = sh * pw / ph
    sign(m, key, (0, h - .3 - sh / 2, -.095), sw, sh, 1.2); sign(m, key, (0, h - .3 - sh / 2, .095), sw, sh, .8, True)
    return m


def mapboard(name, key):
    """Plum map board on a stone foot."""
    m = Model(name)
    box(m, (0, 1.25, 0), (1.5, 2.1, .16), METAL, (.09, .04, .1), .03)
    box(m, (0, -.05, 0), (1.7, .6, .4), GRANITE, STONE, .03, 1, 1, drop=1)
    box(m, (0, 2.33, -.03), (1.6, .07, .26), METAL, DARK, .015)
    sign(m, key, (0, 1.5, -.085), 1.3, 1.3, .5)
    return m


def signpost(name, keys):
    m = Model(name)
    tube(m, [(0, -.4, 0), (0, 2.9, 0)], [.05, .045], METAL, DARK, 8, cap=True)
    for i, k in enumerate(keys):
        y = 2.65 - i * .36; x = .55 if i % 2 == 0 else -.55
        box(m, (x, y, 0), (1.1, .3, .05), METAL, (.03, .05, .12), .01)
        sign(m, k, (x, y, -.03), 1.04, .285, .6); sign(m, k, (x, y, .03), 1.04, .285, .5, True)
    return m


def namewall(name, key):
    """Low stone wall carrying the garden's name."""
    m = Model(name)
    box(m, (0, .15, 0), (2.6, 1.1, .4), GRANITE, STONE, .03, 1, 1, drop=1)
    box(m, (0, .74, 0), (2.7, .08, .5), CAST, sc(STONE, 1.1), .02, 1, 1)
    box(m, (0, .42, -.2), (2.1, .52, .03), METAL, DARK, 0)
    sign(m, key, (0, .42, -.22), 2.0, .5, .6)
    return m


def plaque(name, key):
    """Slanted lectern plaque on a timber post."""
    m = Model(name)
    box(m, (0, .3, 0), (.12, 1.2, .12), WOOD, TIMBER, .015, 1, 2, grain=1)
    box(m, (0, .95, 0), (.7, .5, .05), METAL, DARK, .01, rot=Matrix.Rotation(.7, 4, 'X'))
    sign(m, key, (0, .95 + math.sin(.7) * .03, -math.cos(.7) * .03), .62, .16, .5, tilt=.7)
    return m


def steps(name):
    """Shallow wide steps of a side path climbing away from the track."""
    m = Model(name)
    for i in range(4):
        y = .1 + i * .14
        block(m, (0, y - .5, .6 + i * 1.1), (2.0, 1.0, 1.12), CAST, jit(STONE, .06), .02, 1)
        block(m, (0, y + .002, .1 + i * 1.1), (2.0, .01, .08), PLAIN, (.08, .075, .07), .002)
    return m


def seat(name):
    """Rounded cast-stone seat."""
    m = Model(name); bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=18, v_segments=9, radius=1)
    for v in bm.verts: v.co = V((v.co.x * .75, min(.8, max(-.5, v.co.y)) * .36 + .16, v.co.z * .5))
    m.mesh(bm, CAST, STONE, 1, smooth=1.2); return m


def ring(name, r=1.8, h=.22):
    """Round island bed held by a ring of kerb stones."""
    m = Model(name); N = 16
    for i in range(N):
        a = (i + .5) / N * math.tau; L = math.tau * r / N
        block(m, (math.cos(a) * r, h / 2 - .2, math.sin(a) * r), (L - .01, h + .4, .22), CAST, jit(STONE, .1), .025, 1, rot=Matrix.Rotation(-a - math.pi / 2, 4, 'Y'), back=True)
    c = m.vert((0, h + .18, 0), UP, (0, 0), MULCH, (1.2, 1.1, 1), .7)
    ids = [m.vert((math.cos(i / N * math.tau) * r, h - .04, math.sin(i / N * math.tau) * r), (math.cos(i / N * math.tau) * .3, 1, math.sin(i / N * math.tau) * .3), (math.cos(i / N * math.tau) * r * .6, math.sin(i / N * math.tau) * r * .6), MULCH, (1.2, 1.1, 1), .6) for i in range(N)]
    for i in range(N): m.tri(c, ids[i], ids[(i + 1) % N])
    return m


def lowrail(name, L=2.4, h=.6):
    """Low timber garden rail."""
    m = Model(name)
    box(m, (.05, (h - .4) / 2, .05), (.1, h + .4, .1), WOOD, jit(TIMBER), .012, 1, 2, grain=1, drop=1)
    block(m, (L / 2, h - .06, .05), (L, .07, .1), WOOD, jit(TIMBER), .012, 2, ends=False, back=True, under=True)
    block(m, (L / 2, h * .45, .05), (L, .06, .05), WOOD, jit(TIMBER), .01, 2, ends=False, back=True)
    return m


def moongate(name):
    """White garden wall with a round gate, maroon reveal, round windows and a tiled coping. Faces -z."""
    m = Model(name); W, H, T = 3.6, 3.6, .4
    bm = bmesh.new()
    prof = [(-W, -.3), (W, -.3), (W, 2.2), (2.2, 2.2), (1.9, 2.5), (1.7, 3.0), (1.2, 3.45), (.5, H), (-.5, H), (-1.2, 3.45), (-1.7, 3.0), (-1.9, 2.5), (-2.2, 2.2), (-W, 2.2)]
    f = bm.faces.new([bm.verts.new((x, y, -T / 2)) for x, y in prof])
    r = bmesh.ops.extrude_face_region(bm, geom=[f]); bmesh.ops.translate(bm, vec=(0, 0, T), verts=[g for g in r['geom'] if isinstance(g, bmesh.types.BMVert)])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm = boolean(bm, [cyl((0, 1.35, 0), 1.3, 2), cyl((-2.8, 1.35, 0), .5, 2), cyl((2.8, 1.35, 0), .5, 2)])
    bmesh.ops.triangulate(bm, faces=bm.faces)
    m.mesh(bm, PLASTER, (.62, .6, .56))
    for cx, cy, rr, w in ((0, 1.35, 1.3, .14), (-2.8, 1.35, .5, .08), (2.8, 1.35, .5, .08)):
        xf = Matrix.Translation((cx, cy, 0)) @ Matrix.Rotation(math.pi / 2, 4, 'X')
        lathe(m, (0, 0, 0), [(rr + w, -T / 2), (rr + w, -T / 2 - .04), (rr - .02, -T / 2 - .04), (rr - .02, T / 2 + .04), (rr + w, T / 2 + .04), (rr + w, T / 2)], PLASTER, (.25, .04, .035), 32, xf=xf)
    top = prof[2:]
    for (x0, y0), (x1, y1) in zip(top, top[1:]):
        L = math.hypot(x1 - x0, y1 - y0); a = math.atan2(y1 - y0, x1 - x0)
        box(m, ((x0 + x1) / 2, (y0 + y1) / 2 + .06, 0), (L + .12, .14, T + .3), CONCRETE, (.1, .1, .11), .03, 1, rot=Matrix.Rotation(a, 4, 'Z'))
    for x in (-2.4, 2.4): box(m, (x, .15, 0), (2.5, .5, T + .08), GRANITE, (.3, .3, .3), .02)
    return m


def rockgroup(name, n, big, col=(.5, .5, .5)):
    m = Model(name)
    boulder(m, (0, big * .25, 0), (big, big * .8, big * .75), jit(col), 150)
    for i in range(n - 1):
        s = big * U(.4, .7); a = (i % 2) * math.pi + U(-.7, .7)
        boulder(m, (math.cos(a) * big * (1.1 + .5 * (i // 2)), s * .2, math.sin(a) * big * .6), (s, s * .75, s * .8), jit(col, .2), 70)
    return m


def bank(name, L=4.0):
    """A run of large split boulders holding back a planted bank; the face looks toward -z."""
    m = Model(name); x = -L / 2
    while x < L / 2 - .3:
        s = U(.55, .8)
        boulder(m, (x + s * .7, s * .4, U(-.1, .1)), (s * 1.0, s * U(.85, 1.1), s * .8), jit(STONE, .2), 100, 11, .07, 3)
        if R.random() < .8: boulder(m, (x + s * .2, s * 1.0, .7), (s * .95, s * .7, s * .7), jit(STONE, .2), 60, 9, .07, 3)
        x += s * 1.35
    return m


def board(name, key):
    """Stacked direction board on two dark posts, facing -z."""
    m = Model(name)
    for x in (-.85, .85): box(m, (x, 1.2, 0), (.1, 3.2, .1), METAL, DARK, .01, drop=1)
    box(m, (0, 2.25, 0), (1.8, 1.0, .08), METAL, (.03, .04, .09), .015)
    sign(m, key, (0, 2.25, -.045), 1.72, .86, 1.0); sign(m, key, (0, 2.25, .045), 1.72, .86, .7, True)
    return m


def steelrail(name, L=2.4, h=.95):
    """Dark steel garden railing with a timber cap."""
    m = Model(name)
    box(m, (.04, (h - .4) / 2, .05), (.08, h + .4, .08), METAL, DARK, 0, drop=1)
    block(m, (L / 2, h, .05), (L, .06, .14), WOOD, jit(TIMBER), .015, 2, ends=False, back=True, under=True)
    for y in (.25, .5, .72): box(m, (L / 2, y, .05), (L, .035, .035), PLAIN, (.12, .12, .13), 0)
    return m


def bromclump(name, h=.5):
    """A low mass of olive and bronze bromeliads for an uplit island bed."""
    m = Plant(name, (0, -h * .6, 0), .8, 1.0)
    for i in range(3): m.card('lod-cluster.strap', (0, 0, 0), UP, sidev(i * 1.05), h * 1.1, 1.5, (1.1, 1.0, .75), 1)
    for c in range(6):
        o = dirv(c * 1.05, 0) * (.5 if c else 0); tone = [(1.25, 1.05, .65), (1.0, 1.05, .8), (1.3, .95, .6)][c % 3]
        for i in range(11):
            az = i * 2.4 + c; k = i / 11
            key = 'ti' if (c % 2 and i < 5) else ('paddle1' if i % 2 else 'paddle0')
            leafs(m, key, o, az, 1.35 - .85 * k, h * U(.9, 1.3), h * .3, .5 + .6 * k, jit((1.15, 1.0, .85) if key == 'ti' else tone, .2), 2, U(-.4, .4))
    return m


# ------------------------------------------------------------------ south carousel
PLUM = (.075, .04, .1)


def traveller(name, h=3.6, trunk=.9, n=15, far=False):
    """Traveller's palm: stalks fanning in one plane, each carrying a long paddle. The fan lies along x."""
    m = Plant(name, (0, trunk + .2, .0), .5, 1.6)
    tube(m, [(0, -.3, 0), (0, trunk * .5, 0), (0, trunk + .2, 0)], [.2, .17, .2], PALM, (.35, .33, .3), 5 if far else 8)
    L = h - trunk
    for i in range(n):
        k = i / (n - 1) * 2 - 1; a = k * 1.0 + U(-.08, .08); sg = 1 if k > 0 else -1
        z = (i % 3 - 1) * .25 + U(-.1, .1); d = V((math.sin(a), math.cos(a), z * .6)).normalized()
        o = V((k * .22, trunk - abs(k) * .3, z * .4))
        stalk = L * (.42 + .08 * (1 - abs(k))) * U(.85, 1.15); blade = L * (.55 + .06 * (1 - abs(k))) * U(.8, 1.1)
        e = o + d * stalk
        tube(m, [o, o.lerp(e, .5) + UP * .04, e + d * .12], [.05, .038, .025], PLAIN, jit((.07, .085, .045), .25), 3 if far else 4)
        pts = [e.copy()]
        for j in range(5):
            b = a + sg * (.2 + .7 * abs(k)) * (j + .5) / 5
            pts.append(pts[-1] + V((math.sin(b), math.cos(b), z)).normalized() * (blade / 5))
        tw = U(-.9, .9); side = V((math.cos(a), -math.sin(a), 0)) * math.cos(tw) + V((0, 0, 1)) * math.sin(tw)
        i0 = len(m.v); tone = jit((.85, .95, .85), .25)
        m.strip(['3:paddle0', '3:paddle1', '3:paddle2'][i % 3], pts, side.normalized(), blade * (.4 if far else .28), tone, 1)
        for q, v in enumerate(m.v[i0:]): v[4] = sc(tone, (.7 + .4 * (q // 2) / 5) * U(.9, 1.1))
    return m


def rhapis(name, h=2.3, n=16):
    """Lady palm clump: bare fibrous canes below, a full crown of split fans above."""
    m = Plant(name, (0, h * .45, 0), .4, 1.0)
    for i in range(3): m.card('lod-cluster.deep0', (0, h * .62, 0), UP, sidev(i * 1.05), h * .55, 1.5, (.6, .72, .55), 1)
    for i in range(n):
        az = i * 2.4; r = .12 + .4 * math.sqrt(i / n); b = V((math.cos(az) * r, -.1, math.sin(az) * r)); H = h * U(.62, 1) * (1 - .2 * i / n)
        top = b + V((math.cos(az) * (.15 + r * .6), H, math.sin(az) * (.15 + r * .6)))
        tube(m, [b, b.lerp(top, .5), top], [.022, .02, .015], PLAIN, jit((.07, .055, .04), .3), 3)
        for j in range(6):
            t = .45 + .55 * j / 5; p = b.lerp(top, t); a = az + (j % 2) * 1.8 + U(-1, 1)
            d = dirv(a, U(-.25, .75)); q = p + d * .22
            m.card('fan0', q, (d + UP * .35), sidev(a + U(-.8, .8)), U(.55, .75), col=jit((.95, 1.08, .9), .25), tint=1)
    return m


def oilpalm(name, trunk=.6, L=1.9, n=22):
    """Young oil palm: a squat rough trunk under a loose fountain of arching fronds."""
    m = Plant(name, (0, trunk - .1, 0), .5, L * .7)
    prof = [(.28, -.3)] + [(.3 if i % 2 else .25, trunk * i / 5) for i in range(1, 6)] + [(.12, trunk + .25)]
    lathe(m, (0, 0, 0), prof, PALM, (.4, .37, .33), 7)
    for i in range(n):
        k = i / n; az = i * 2.4 + U(-.25, .25); el = 1.3 - 1.15 * k + U(-.15, .15)
        tone = sc((.85, .92, .78), U(.6, 1.1) * (1.05 - .3 * k))
        frond(m, (math.cos(az) * .16, trunk + .15 - k * .2, math.sin(az) * .16), az, el, L * U(.7, 1.1), L * U(.17, .22), ['fox0', 'royal0', 'alex', 'fox1'][i % 4], U(.9, 1.3) + .8 * k, U(.2, .5), 5, tone)
    return m


def feather(name, h=4.2):
    """Slender feather palm, straight trunk."""
    top = V((.15, h, 0)); m = Plant(name, top - UP * .6, .5, 2.2)
    tube(m, [(0, -.3, 0), (.03, h * .4, 0), (.1, h * .8, 0), top], [.2, .15, .13, .13], PALM, (.7, .66, .6), 7)
    tube(m, [top - UP * .9, top + UP * .1], [.14, .12], PLAIN, (.08, .11, .05), 7)
    for i in range(13):
        k = i / 13; az = i * 2.4
        frond(m, top, az, 1.1 - 1.3 * k, U(2.0, 2.5), .6, 'alex' if i % 2 else 'fox0', 1.0 + .5 * k, -.4, 4, jit((1.05, 1.1, .95), .12))
    return m


def flowers(name, r=.55, h=.6, key='lod-cluster.ixP0', head='head.ixP', n=30):
    """Low flowering shrub."""
    m = shrub(name, r, h, ['murraya0', 'tuft.green0', 'deep0'], n, .34, lump=.2)
    for i in range(5):
        a = i * 1.26; m.card(key, (math.cos(a) * r * .45, h * .55, math.sin(a) * r * .45), UP, sidev(a), h * .95, r * 1.3, (.85, .8, .8), 1)
    for i in range(10):
        a = i * 2.4; y = U(.45, .95); p = V((math.cos(a) * r * .85 * (1.3 - y * .6), h * y, math.sin(a) * r * .85 * (1.3 - y * .6)))
        m.card(head, p, dirv(a, .8), sidev(a), .16, col=(.75, .7, .7))
    return m


def ember(name, h=.55):
    """Mass of orange and red bromeliads, as in the uplit island beds south of the grove."""
    m = Plant(name, (0, -h * .7, 0), .8, 1.0)
    for i in range(3): m.card('lod-cluster.strap', (0, 0, 0), UP, sidev(i * 1.05), h * 1.0, 1.6, (1.3, 1.0, .6), 1)
    for c in range(7):
        o = dirv(c * 1.05, 0) * (.55 if c else 0)
        for i in range(10):
            az = i * 2.4 + c; k = i / 10
            key = 'ti' if i < 6 and c % 3 else 'paddle0'
            col = (1.7, 1.5, .9) if key == 'ti' else (1.6, 1.15, .5)
            if c % 3 == 1 and i < 4: col = (1.9, 2.0, .8)
            leafs(m, key, o, az, 1.35 - .8 * k, h * U(.9, 1.35), h * .3, .4 + .6 * k, jit(col, .2), 2, U(-.4, .4))
    return m


def topiary(name, h=2.6, w=3.2):
    """Clipped fig arch of the Web of Life, spanning x."""
    m = Plant(name, (0, h * .4, 0), .5, 1.2); N = 26
    for i in range(N + 1):
        a = math.pi * i / N; c = V((-math.cos(a) * w / 2, math.sin(a) * h - .1, 0)); th = .55 - .15 * math.sin(a)
        for j in range(7):
            b = j * 2.4 + i; q = V((math.cos(a) * -math.cos(b), math.sin(a) * math.cos(b), math.sin(b)))
            p = c + q * th * .75
            d = (q * .6 + UP * .6 + V((U(-.4, .4), 0, U(-.4, .4)))).normalized(); sd = d.cross(q + V((U(-.5, .5), U(-.3, .3), U(-.5, .5))))
            if sd.length < .01: sd = V((1, 0, 0))
            m.card(R.choice(['tuft.deep0', 'tuft.green0', 'murraya0']), p - d * .15, d, sd, .42, col=jit((.95, 1.05, .95), .2), tint=1)
        if i % 3 == 0: m.card('lod-cluster.deep0', c, UP, (1, 0, 0) if i % 2 else (0, 0, 1), th * 2.1, th * 2.1, (.7, .8, .7), 1)
    return m


def pebble(name, size, col):
    """Smooth pebble-shaped seat of polished cast stone."""
    m = Model(name); bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=20, v_segments=10, radius=1)
    ph = U(0, 6)
    for v in bm.verts:
        q = v.co.copy(); a = math.atan2(q.z, q.x); k = 1 + .07 * math.sin(2 * a + ph) + .04 * math.sin(3 * a)
        y = q.y * (1 if q.y > 0 else .8)
        v.co = V((q.x * size[0] * k, max(-.12, (y * .62 + .5) * size[1]), q.z * size[2] * k))
    m.mesh(bm, CAST, col, 0, smooth=1.3); return m


def strip_(name, L=2.0, w=1.0, h=.1):
    """Pale stone strip of laid slabs behind a low kerb."""
    m = Model(name)
    for i in range(2): block(m, (L / 4 + i * L / 2, (h - .8) / 2, .12), (L / 2 - .01, h + .8, .24), GRANITE, jit(STONE, .08), .02, 1)
    for i in range(4):
        for j in range(2):
            d = (w - .24) / 2
            block(m, (L / 8 + i * L / 4, h - .1, .24 + d * (j + .5)), (L / 4 - .012, .2, d - .012), LIME, jit((.42, .38, .31), .12), .008)
    return m


def apron(name, L=2.0, w=2.4, h=.08):
    """Paved bay beside the path."""
    m = Model(name)
    block(m, (L / 2, (h - 1.2) / 2 - .02, w / 2), (L, h + 1.2, w), CONCRETE, (.12, .12, .115), .01, back=True)
    for i in range(3):
        for j in range(4): block(m, (L / 6 + i * L / 3, h - .05, w / 8 + j * w / 4), (L / 3 - .012, .1, w / 4 - .012), GRANITE, jit(sc(STONE, .8), .12), .008)
    return m


def seatwall(name, L=2.4, h=.46, wood=False):
    """Low cast-stone seat wall: a recessed plinth, jointed panels and a broad overhanging cap."""
    m = Model(name)
    block(m, (L / 2, (.1 - 1.6) / 2, .26), (L, 1.7, .36), CONCRETE, (.05, .05, .05), .005)
    for i in range(2): block(m, (L / 4 + i * L / 2, (.1 + h - .1) / 2, .24), (L / 2 - .015, h - .2, .4), GRANITE, jit(sc(STONE, .8), .1), .015, 1)
    if wood:
        for k in range(4): block(m, (L / 2, h - .05, .06 + k * .125), (L - .01, .08, .11), WOOD, jit(TIMBER, .12), .012, 2, back=True, under=True)
    else:
        for k in range(2): block(m, (L / 4 + k * L / 2, h - .05, .25), (L / 2 - .01, .1, .54), CAST, jit(sc(STONE, 1.1), .06), .025, 1, back=True, under=True)
    return m


def marker(name):
    """Small recessed marker light for a wall face."""
    m = Model(name)
    box(m, (0, 0, 0), (.34, .09, .03), METAL, DARK, 0)
    box(m, (0, 0, -.016), (.28, .045, .01), GLOW, sc(WARM, 2.6), 0)
    return m


def inox(name, L=2.0, h=1.0):
    """Stainless balustrade: round posts, a tube handrail and slim infill bars."""
    m = Model(name); S = (.3, .31, .32)
    tube(m, [(.03, -.2, 0), (.03, h, 0)], .03, METAL, S, 6)
    tube(m, [(0, h, 0), (L, h, 0)], .035, METAL, sc(S, 1.2), 6)
    tube(m, [(0, .15, 0), (L, .15, 0)], .02, METAL, S, 4)
    for k in range(1, 10): box(m, (k * L / 10, (h + .15) / 2, 0), (.022, h - .15, .022), PLAIN, sc(S, .7), 0)
    box(m, (.03, .01, 0), (.14, .03, .14), METAL, S, 0)
    return m


def pairrail(name, L=2.4, h=.9):
    """Timber railing of paired uprights under a single handrail, as on the path south of the grove."""
    m = Model(name)
    for x in (.08, .3, 1.28, 1.5): box(m, (x, (h - .4) / 2, .05), (.09, h + .4, .07), WOOD, jit(TIMBER), .01, 1, 2, grain=1, drop=1)
    block(m, (L / 2, h, .05), (L, .07, .14), WOOD, jit(TIMBER), .015, 2, ends=False, back=True, under=True)
    block(m, (L / 2, .3, .05), (L, .06, .05), WOOD, jit(TIMBER), .01, 2, ends=False, back=True)
    return m


def island(name, r=1.7, h=.14, rim=1.0):
    """Round island bed ringed by a flush apron of pale paving."""
    m = Model(name); N = 28
    lathe(m, (0, 0, 0), [(r + rim, -.8), (r + rim, .04), (r, .05)], CAST, sc(STONE, .75), N, 1)
    for i in range(20):
        a = (i + .5) / 20 * math.tau; L = math.tau * r / 20
        block(m, (math.cos(a) * r, h / 2 - .1, math.sin(a) * r), (L - .01, h + .2, .16), CAST, jit(STONE, .1), .02, 1, rot=Matrix.Rotation(-a - math.pi / 2, 4, 'Y'), back=True)
    dome(m, r, r, h - .03, .22)
    return m


def dome(m, rx, rz, y, rise, N=20):
    i0 = len(m.v)
    for f in (1, .7, .35, .02):
        for i in range(N + 1):
            a = i / N * math.tau; x, z = math.cos(a) * rx * f, math.sin(a) * rz * f
            m.vert((x, y + rise * (1 - f * f), z), (math.cos(a) * f * .4, 1, math.sin(a) * f * .4), (x * .6, z * .6), MULCH, (1.2, 1.1, 1), .7)
    m.grid(i0, 4, N + 1)


def oval(name, rx=3.2, rz=1.7, h=.48, wood=True, rimlit=True):
    """Curved raised planter with a dark wall, a broad seat and small marker lights around the rim."""
    m = Model(name); N = 32
    def P(i, o, y):
        a = i / N * math.tau; return V((math.cos(a) * (rx + o), y, math.sin(a) * (rz + o)))
    def sweep(o0, o1, y0, y1, mat, col, tint, under=False):
        prof = [(o0, y0), (o0, y1 - .015), (o0 - .015, y1), (o1 + .015, y1), (o1, y1 - .015), (o1, y0)]
        if under: prof.append((o0, y0))
        for (a, b), (c, d) in zip(prof, prof[1:]):
            i0 = len(m.v); L = math.hypot(c - a, d - b); no, ny = (d - b) / L, -(c - a) / L
            for i in range(N + 1):
                t = i / N * math.tau; out = V((math.cos(t) / rx, 0, math.sin(t) / rz)).normalized(); n = out * no + UP * ny
                m.vert(P(i, a, b), n, (i * .5, 0), mat, col, 1, tint); m.vert(P(i, c, d), n, (i * .5, L), mat, col, 1, tint)
            m.grid(i0, N + 1, 2)
    sweep(-.1, -.4, -1.0, .1, CONCRETE, (.05, .05, .05), 0)
    sweep(-.04, -.4, .1, h - .08, GRANITE, sc(STONE, .6), 1)
    if wood:
        for k in range(4): sweep(.04 - k * .12, -.065 - k * .12, h - .08, h, WOOD, jit(TIMBER), 2, True)
    else: sweep(.04, -.45, h - .1, h, CAST, STONE, 1, True)
    if rimlit:
        for i in range(0, N, 4):
            a = (i + .5) / N * math.tau; p = P(i + .5, -.03, h - .2)
            box(m, p, (.22, .05, .03), GLOW, sc(WARM, 2.4), 0, rot=Matrix.Rotation(-math.atan2(math.sin(a) / rz, math.cos(a) / rx) - math.pi / 2, 4, 'Y'))
    dome(m, rx - .4, rz - .4, h - .06, .2)
    return m


def grovesign(name, key='grove'):
    """Low plum plinth carrying the garden's name in large white letters, facing -z."""
    m = Model(name)
    box(m, (0, -.15, 0), (3.1, 1.5, .5), METAL, sc(PLUM, .7), .02, drop=1)
    box(m, (0, 1.05, .05), (3.0, 1.5, .16), METAL, sc(PLUM, .7), .02)
    sign(m, key, (0, 1.08, -.04), 2.8, 1.4, .75)
    return m


def finger(name, keys):
    """Purple finger signpost."""
    m = Model(name)
    tube(m, [(0, -.4, 0), (0, 3.0, 0)], [.05, .045], METAL, PLUM, 8, cap=True)
    for i, k in enumerate(keys):
        y = 2.8 - i * .34; x = .55 if i % 2 == 0 else -.55
        box(m, (x, y, 0), (1.1, .3, .05), METAL, PLUM, .01)
        sign(m, k, (x, y, -.03), 1.04, .285, .7); sign(m, k, (x, y, .03), 1.04, .285, .5, True)
    return m


def curtain(m, o, along, out, L, cnt, far=False):
    """Trailing stems hanging over a deck edge from `o` along `along`, spilling toward `out`."""
    o, along, out = V(o), V(along), V(out); ph = U(0, 6)
    for i in range(cnt):
        x = (i + U(0, 1)) / cnt * L; ln = (1.2 + .45 * math.sin(x * 1.7 + ph)) * U(.7, 1.5)
        b = o + along * x + out * .25; tone = jit((1.2, 1.3, .9), .3)
        sd = (along + out * U(-.7, .7)).normalized()
        m.strip('spray' if i % 2 else 'fern', [b, b + out * .1 - UP * ln * .5, b + out * .08 + along * U(-.1, .1) - UP * ln], sd, .5 if far else .3, tone, 1)
        if far: continue
        y = U(0, .2)
        while y < ln:
            p = b + out * U(.05, .2) + along * U(-.1, .1) - UP * y
            m.card(R.choice(['murraya0', 'phyl0', 'tuft.green0', 'tuft.gold0', 'deep0']), p, (-UP + along * U(-.5, .5) + out * .2), sd, U(.35, .5) * (1 - .4 * y / ln), col=jit(tone, .2), tint=1)
            y += .28
    for i in range(int(L * (2 if far else 7))):
        p = o + along * U(0, L) + out * U(-.8, .3) - UP * U(0, .5); a = U(0, 6.28)
        m.card(R.choice(['lod-cluster.murraya0', 'lod-cluster.gold0'] if far else ['murraya0', 'phyl0', 'tuft.gold0', 'gold0', 'boug0']), p, (UP + dirv(a, 0) * .8), sidev(a), .9 if far else .65, col=jit((1.2, 1.25, .95), .2), tint=1)


def panel(m, x0, x1, y0, y1, z, mat, col, nx=10, ny=6):
    """A subdivided wall facing -z, so baked light pools on it."""
    i0 = len(m.v)
    for i in range(nx + 1):
        for j in range(ny + 1):
            x, y = x0 + (x1 - x0) * i / nx, y0 + (y1 - y0) * j / ny
            m.vert((x, y, z), (0, 0, -1), (x, y), mat, col)
    m.grid(i0, nx + 1, ny + 1)


def colonnade(name, L=5.0, H=3.3, D=3.4, far=False):
    """One bay of the raised deck on round columns, hung with trailing plants. Runs along x, opens toward -z."""
    m = Plant(name, (L / 2, H - .5, 2.0), .3, 1.5); C = (.2, .195, .18)
    lathe(m, (L / 2, 0, .5), [(.36, -1.5), (.36, .6), (.36, 1.4), (.36, 2.2), (.36, H - .15), (.42, H)], CONCRETE, C, 8 if far else 16)
    block(m, (L / 2, H + .4, D / 2), (L, .8, D + .3), CONCRETE, sc(C, .8), .04, ends=False, under=True)
    block(m, (L / 2, H + .85, .1), (L, .12, .5), CONCRETE, C, .02, ends=False)
    panel(m, 0, L, -.5, H, D, CONCRETE, (.07, .068, .062), 4 if far else 10, 3 if far else 7)
    for k in range(5): block(m, (L / 2, .45, D - .6 + k * .1), (L * .7, .05, .085), WOOD, jit(TIMBER), .01, 2)
    block(m, (L / 2, .2, D - .4), (L * .6, .45, .3), CONCRETE, (.06, .06, .055), .01)
    block(m, (L / 2, -.6, D / 2 - .2), (L, 1.3, D + .6), CAST, (.12, .115, .11), .01, ends=False)
    if not far:
        for k in range(4): block(m, ((k + .5) * L / 4, 1.9, D - .04), (L / 4 - .3, 1.5, .08), PLASTER, jit((.09, .085, .078), .15), .03)
        for x in (L * .12, L * .88): lathe(m, (x, H - .02, 2.0), [(.28, 0), (.2, -.02)], GLOW, sc(WARM, 2.5), 12)
    curtain(m, (0, H + .95, -.1), (1, 0, 0), (0, 0, -1), L, 18 if far else 52, far)
    return m


def colend(name, H=3.3, D=3.4):
    """End wall closing a run of colonnade."""
    m = Plant(name, (1.5, H - .5, D / 2), .3, 1.5)
    box(m, (0, H + .4, D / 2), (.2, .8, D + .3), CONCRETE, (.16, .155, .145), .03)
    lathe(m, (.4, 0, .5), [(.36, -1.5), (.36, 1.5), (.36, H)], CONCRETE, (.2, .195, .18), 12)
    box(m, (.4, (H - 1) / 2, D - .6), (.4, H + 1, 1.2), CONCRETE, (.1, .098, .09), .02)
    curtain(m, (-.1, H + .95, -.1), (0, 0, 1), (-1, 0, 0), D, 26)
    return m


def lectern(name):
    """Slanted interpretive plaque on a dark post."""
    m = Model(name)
    box(m, (0, .3, 0), (.08, 1.2, .08), METAL, DARK, .01)
    box(m, (0, .95, 0), (.75, .55, .05), METAL, PLUM, .01, rot=Matrix.Rotation(.7, 4, 'X'))
    sign(m, 'plaque', (0, .95 + math.sin(.7) * .03, -math.cos(.7) * .03), .66, .46, .5, tilt=.7)
    return m


# ------------------------------------------------------------------ shore promenade
def seatrun(name, L=2.4, h=.46, w=.5, lit=True, foot=2.6):
    """Cast-stone planter wall on a deep footing: a recessed plinth, jointed panels and an overhanging cap."""
    m = Model(name)
    block(m, (L / 2, (.1 - foot) / 2, w / 2 + .04), (L, foot + .1, w - .12), CONCRETE, (.05, .05, .05), .005)
    y0 = .1 if h > .4 else .04
    for i in range(3): block(m, (L / 6 + i * L / 3, (y0 + h - .1) / 2, w / 2), (L / 3 - .015, h - .1 - y0, w - .08), GRANITE, jit(sc(STONE, .8), .12), .015, 1)
    for k in range(2): block(m, (L / 4 + k * L / 2, h - .05, w / 2), (L / 2 - .01, .1, w + .06), CAST, jit(sc(STONE, 1.1), .08), .025, 1, back=True, under=True)
    if lit: box(m, (L * .5, (y0 + h - .1) / 2, .03), (.36, .04, .03), GLOW, sc(WARM, 2.0), 0)
    return m


def paving(name, L=2.0, w=1.0, h=.08):
    """Pale strip of laid stone slabs behind a flush kerb, with a deep face."""
    m = Model(name)
    block(m, (L / 2, (h - 2.6) / 2 - .03, w / 2), (L, h + 2.54, w - .02), CONCRETE, (.1, .1, .095), .005, back=True)
    for i in range(2): block(m, (L / 4 + i * L / 2, h - .12, .11), (L / 2 - .01, .26, .22), GRANITE, jit(STONE, .08), .02, 1)
    for i in range(2):
        for j in range(2):
            d = (w - .22) / 2
            block(m, (L / 4 + i * L / 2, h - .06, .22 + d * (j + .5)), (L / 2 - .012, .12, d - .012), LIME, jit((.36, .33, .28), .1), .008)
    return m


def cablerail(name, L=2.4, h=1.0):
    """Promenade balustrade: dark posts, tensioned cables and a broad handrail with a small light under it."""
    m = Model(name); S = (.12, .125, .13)
    box(m, (.04, h / 2, .06), (.08, h, .1), METAL, S, 0)
    block(m, (L / 2, h, .06), (L, .06, .1), METAL, (.28, .29, .3), .015, ends=False, back=True, under=True)
    for k in range(4): box(m, (L / 2, .2 + k * (h - .3) / 4, .06), (L, .028, .028), PLAIN, (.22, .225, .23), 0)
    box(m, (L / 2, h - .055, .03), (.4, .025, .04), GLOW, sc(WARM, 2.0), 0)
    return m


def rollbench(name, L=3.0):
    """Hardwood bench of separate slats rolled over a dark frame, as at the foot of the conservatories. Faces -z."""
    m = Model(name); N = 6; rad = 9
    P = lambda i, o, y: V((math.sin((i / N - .5) * L / rad) * (rad + o), y, (rad + o) * math.cos((i / N - .5) * L / rad) - rad))

    def band(a, b, c, d, mat, col, tint, v0=0.0):
        ln = math.hypot(c - a, d - b); no, ny = -(d - b) / ln, (c - a) / ln; i0 = len(m.v)
        for i in range(N + 1):
            out = (P(i, 1, 0) - P(i, 0, 0)).normalized(); n = out * no + UP * ny
            m.vert(P(i, a, b), n, (i * .5 + v0, v0), mat, col, 1, tint); m.vert(P(i, c, d), n, (i * .5 + v0, v0 + ln), mat, col, 1, tint)
        m.grid(i0, N + 1, 2)

    def roll(prof):
        for (a, b), (c, d) in zip(prof, prof[1:]):
            ln = math.hypot(c - a, d - b); no, ny = -(d - b) / ln, (c - a) / ln
            band(a - no * .03, b - ny * .03, c - no * .03, d - ny * .03, PLAIN, (.02, .018, .016), 0)
            g = .012 / ln
            band(a + (c - a) * g, b + (d - b) * g, c - (c - a) * g, d - (d - b) * g, WOOD, jit(TIMBER, .16), 2, U(0, 4))
        for i, sg in ((0, -1), (N, 1)):
            n = (P(min(N, i + 1), 0, 0) - P(max(0, i - 1), 0, 0)).normalized() * sg
            for (a, b), (c, d) in zip(prof, prof[1:]):
                ln = math.hypot(c - a, d - b); no, ny = -(d - b) / ln * .05, (c - a) / ln * .05; i0 = len(m.v)
                for o, y in ((a, b), (c, d), (c - no, d - ny), (a - no, b - ny)): m.vert(P(i, o, y), n, (o, y), WOOD, sc(TIMBER, .8), 1, 2)
                m.tri(i0, i0 + 1, i0 + 2); m.tri(i0, i0 + 2, i0 + 3)
    roll([(.06, .08), (.0, .18), (-.02, .29), (.02, .39), (.1, .46), (.21, .48), (.32, .47), (.43, .46), (.54, .45)])
    roll([(.56, .5), (.6, .6), (.63, .7), (.68, .8), (.76, .87), (.86, .88), (.94, .82), (.97, .72)])
    for i in (.6, N / 2, N - .6):
        for o, top in ((.15, .42), (.5, .42), (.75, .8)):
            tube(m, [P(i, o, -.2), P(i, o, top)], .025, METAL, (.12, .12, .125), 4)
    band(.1, .1, .1, .13, GLOW, sc(WARM, 1.3), 0)
    return m


def banner(name, key):
    """Event banner tied to a rail, facing -z."""
    m = Model(name)
    sign(m, key, (0, 0, 0), 1.8, .45, .4); sign(m, key, (0, 0, .01), 1.8, .45, .25, True)
    return m


def namesign(name, key, w=2.0):
    """Low monument sign: a dark panel set into a jointed stone wall under a timber cap, facing -z."""
    m = Model(name); h = w / 4; y = .62; W = w + .36; top = y + h / 2 + .1
    box(m, (0, -.45, 0), (W - .1, 1.1, .3), CONCRETE, (.06, .06, .06), 0, drop=1)
    for i in range(4): box(m, ((i - 1.5) * W / 4, (top + .1) / 2, 0), (W / 4 - .012, top - .1, .4), GRANITE, jit(sc(STONE, .85), .1), .015, 1, 1, drop=1)
    box(m, (0, y, -.2), (w + .08, h + .08, .05), METAL, (.03, .03, .035), .01)
    sign(m, key, (0, y, -.23), w, h, .55)
    for k in range(3): box(m, (0, top + .04, (k - 1) * .17), (W + .1, .08, .155), WOOD, jit(TIMBER, .14), .015, 1, 2)
    return m


def treepit(name, r=1.4, h=.3):
    """Round kerbed tree pit set in paving."""
    m = Model(name); N = 18
    for i in range(N):
        a = (i + .5) / N * math.tau; L = math.tau * r / N
        block(m, (math.cos(a) * r, h / 2 - .2, math.sin(a) * r), (L - .01, h + .4, .3), CAST, jit(STONE, .1), .03, 1, rot=Matrix.Rotation(-a - math.pi / 2, 4, 'Y'), back=True)
    dome(m, r - .1, r - .1, h - .06, .12)
    return m


def burgundy(name, h=.8):
    """A clump of upright burgundy straps, as behind the low cover of the shore beds."""
    m = Plant(name, (0, -h * .2, 0), .6, .7); tone = (1.35, 1.1, 1.25)
    for i in range(3): m.card('lod-cluster.ti', (0, 0, 0), UP, sidev(i * 1.05), h * .95, 1.1, sc(tone, .8), 1)
    for c in range(3):
        o = dirv(c * 2.1, 0) * .28
        for i in range(11):
            az = i * 2.4 + c; k = i / 11
            leafs(m, 'ti', o, az, 1.5 - .6 * k + U(-.1, .1), h * U(.85, 1.25), h * .2, .3 + .7 * k, jit(tone, .22), 2, U(-.5, .5))
    return m


def drift(name, h=.5, col=(1, 1, 1), keys=('turf0', 'turf1'), fill='lod-cluster.strap'):
    """A wide patch of strappy ground cover."""
    m = Plant(name, (0, -h * .6, 0), .8, 1.0)
    for i in range(3): m.card(fill, (0, 0, 0), UP, sidev(i * 1.05), h * 1.2, 1.6, jit(col, .1), 1)
    for i in range(6):
        az = i * 1.05 + U(0, .4); m.card(keys[i % len(keys)], dirv(az, 0) * .5, (UP + dirv(az, 0) * .3), sidev(az), h * U(1.0, 1.3), h * 2.0, jit(col, .2), 1)
    for i in range(10):
        az = i * 2.4; leafs(m, 'strap', dirv(az, 0) * .4, az, U(1.0, 1.45), h * U(1.3, 1.8), h * .2, U(.8, 1.5), jit(col, .25), 2, U(-.5, .5))
    return m


def crinum(name, h=.7, col=(1, 1, 1), key='strap', fill='lod-cluster.strap'):
    """A fountain of strap leaves, as in the uplit beds beside the conservatories."""
    m = Plant(name, (0, -h * .3, 0), .6, h)
    for i in range(3): m.card(fill, (0, 0, 0), UP, sidev(i * 1.05), h * 1.1, h * 1.4, sc(col, .85), 1)
    for i in range(18):
        az = i * 2.4; k = i / 18
        leafs(m, key, dirv(az, 0) * .1, az, 1.5 - .7 * k + U(-.1, .1), h * U(1.1, 1.5), h * .16, .7 + 1.0 * k, jit(col, .25), 3, U(-.5, .5))
    return m


def bush(name, r=.8, h=1.2, keys=('deep0', 'murraya0', 'tuft.green0', 'phyl0'), fills=('lod-cluster.deep0', 'lod-cluster.murraya0'), col=(1, 1, 1), n=32):
    """A full, loose shrub mass built from cluster cards under finer sprays."""
    m = Plant(name, (0, h * .3, 0), .5, r)
    for i in range(5):
        a = i * 1.26; k = fills[i % len(fills)]
        m.card(k, dirv(a, 0) * r * .35 + UP * (h * CELLS[k]['pivot'][1] * .85), (UP + dirv(a, 0) * .2), sidev(a + .8), h * U(.85, 1.05), r * 1.5, jit(sc(col, .85), .2), 1)
    for i in range(n):
        y = 1 - 1.5 * (i + .5) / n; rr = math.sqrt(max(0, 1 - y * y)); a = i * 2.4
        q = V((math.cos(a) * rr, y, math.sin(a) * rr)); k = U(.75, 1.05)
        p = V((q.x * r * k, max(.15, h * .5 + q.y * h * .5 * k), q.z * r * k))
        d = (q * .6 + UP * .8 + V((U(-.4, .4), 0, U(-.4, .4)))).normalized(); sd = d.cross(q + V((U(-.6, .6), U(-.3, .3), U(-.6, .6))))
        if sd.length < .01: sd = V((1, 0, 0))
        L = U(.42, .6); m.card(R.choice(keys), p - d * L * .4, d, sd, L, col=jit(col, .3), tint=1)
    return m


def farrail(name, L, h, col, tint=0, mat=PLAIN):
    m = Model(name)
    box(m, (.05, h / 2, .05), (.08, h, .08), mat, col, 0, tint=tint)
    for y in (h, h * .45): box(m, (L / 2, y, .05), (L, .07, .08), mat, col, 0, tint=tint)
    return m


# ------------------------------------------------------------------ bake and pack
def bake_ao(m):
    leafy = getattr(m, 'leafy', False)
    vs = [v[0] for v in m.v]; n0 = len(vs)
    vs += [V((-20, 0, -20)), V((20, 0, -20)), V((20, 0, 20)), V((-20, 0, 20))]
    polys = [tuple(m.i[k:k + 3]) for k in range(0, len(m.i), 3)] + [(n0, n0 + 1, n0 + 2, n0 + 3)]
    tree = BVHTree.FromPolygons(vs, polys)
    K = 14 if leafy else 20
    dirs = []
    for k in range(K):
        r = math.sqrt((k + .5) / K); a = k * 2.39996; dirs.append(V((r * math.cos(a), r * math.sin(a), math.sqrt(1 - r * r))))
    reach = max(.5, m.rad * 1.2) if leafy else .9
    memo = {}
    for v in m.v:
        if v[3] in (GLOW, WATER, SIGN): continue
        p, n = v[0], v[1]
        key = (round(p.x, 2), round(p.y, 2), round(p.z, 2), round(n.x, 1), round(n.y, 1), round(n.z, 1))
        if key not in memo:
            q = V((0, 0, 1)).rotation_difference(n); o = p + n * (.06 if leafy else .012); hit = 0
            for d in dirs:
                loc, _, _, dist = tree.ray_cast(o, q @ d, reach)
                if loc is not None: hit += 1 - dist / reach * .7
            memo[key] = 1 - hit / K
        a = memo[key]
        v[5] *= (.25 + .75 * a ** .8) if leafy else (.3 + .7 * a)


def pack(models):
    head, blob = [], bytearray()
    for m in models:
        bake_ao(m); assert len(m.v) < 65535, m.name
        off = len(blob)
        for p, n, uv, mat, col, ao, tint in m.v:
            k = 255 / (8 if mat == GLOW else 2)
            blob += struct.pack('<3hBB3bB2f4B', *[max(-32767, min(32767, round(c * 2000))) for c in p], mat, round(max(0, min(1, ao)) * 255),
                                *[round(c * 127) for c in n], 0, uv[0], uv[1], *[max(0, min(255, round(c * k))) for c in col], tint)
        blob += struct.pack(f'<{len(m.i)}H', *m.i)
        if len(m.i) % 2: blob += b'\0\0'
        head.append(dict(n=m.name, o=off, v=len(m.v), i=len(m.i)))
        print(m.name, len(m.i) // 3)
    j = json.dumps(dict(scans=SCANS, models=head)).encode(); j += b' ' * (-len(j) % 4)
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    open(OUT, 'wb').write(struct.pack('<I', len(j)) + j + blob)
    print('bytes', len(blob))


def far(name, keys, w, h, col=(1, 1, 1), n=3):
    m = Plant(name, (0, h * .3, 0), .5, h)
    for i in range(n):
        k = keys[i % len(keys)]; a = i * math.pi / n
        m.card(k, (0, h * CELLS[k]['pivot'][1] * .9, 0), UP, sidev(a), h, w, col, 1)
    return m


def farpalm(name, trunk, L, col, mat=None):
    m = Plant(name, (0, trunk, 0), .4, L)
    tube(m, [(0, -.2, 0), (0, trunk, 0)], .2, PALM, (1, .95, .9), 4)
    i0 = len(m.v)
    for i in range(6):
        a = i * 1.05; m.card('fan0', V((0, trunk, 0)) + dirv(a, .5 if i % 2 else -.1) * L * .8, dirv(a, .9 if i % 2 else .2), sidev(a + .6), L * 1.3, col=col, tint=1)
    if mat:
        for v in m.v[i0:]: v[3] = mat
    return m


def farcycad(name, trunk, L):
    m = Plant(name, (0, trunk - L * .3, 0), .7, L)
    if trunk > .5: tube(m, [(0, -.2, 0), (0, trunk, 0)], .2, PALM, (.9, .8, .7), 4)
    for i in range(6): frond(m, (0, trunk, 0), i * 1.05, .9 - .12 * i, L, L * .3, 'fox1', .8, .4, 2, (1.1, 1.15, .95))
    return m


def farwall(name, L, h, w, mat, tint, col=STONE):
    m = Model(name); block(m, (L / 2, (h - .8) / 2, w / 2), (L, h + .8, w), mat, col, .02, tint); return m


def farfence(name, L=2.4, h=.95):
    m = Model(name)
    box(m, (.06, h / 2, .1), (.12, h, .12), WOOD, TIMBER, 0, tint=2)
    for y in (h - .08, .5): box(m, (L / 2, y, .1), (L, .09, .1), WOOD, TIMBER, 0, tint=2)
    return m


def farrock(name, s):
    m = Model(name); boulder(m, (0, s * .25, 0), (s * 1.3, s * .8, s * .75), STONE, 30, 6, .08, 2); return m


M = []
# stone, timber and steel
for i, s in enumerate([(.55, .45, .45), (.8, .6, .6), (.4, .3, .35)]):
    m = Model(f'rock{i}'); boulder(m, (0, s[1] * .3, 0), s, STONE, 140); M.append(m)
M += [rockgroup('rocks0', 4, .8), rockgroup('rocks2', 3, .65)]
M += [kerb('kerb', 2, .18, .3), kerb('kerblo', 2, .1, .25), strip_('strip'), apron('apron'), seatwall('seatwall', 2.4, .55), seatwall('seatwood', 2.4, .55, wood=True), seatwall('walllo', 2.4, .32),
      marker('marker'), inox('inox'), pairrail('pairrail'), steelrail('steelrail'), lowrail('lowrail'),
      bollard('bollard'), bollard('bollardg', (.16, .165, .17)), spike('spike'), bench('bench'), curvebench('curvebench'),
      totem('way', 'way', 1.05, 2.8), board('board0', 'board0'), board('board1', 'board1'), mapboard('map0', 'map0'), mapboard('map1', 'map1'),
      finger('post0', ['dir0', 'dir1', 'dir2']), finger('post1', ['dir3', 'dir2', 'dir1']), lectern('lectern'),
      grovesign('grove'), grovesign('grove1', 'grove1'),
      pebble('peb0', (.95, .62, .7), (.24, .24, .235)), pebble('peb1', (.85, .58, .65), (.12, .125, .13)), pebble('peb2', (.8, .55, .6), (.32, .315, .3)),
      island('island'), oval('oval'), oval('ovalstone', 3.0, 1.6, .45, False), colonnade('col'), colonnade('f_col', far=True), colend('colend')]
# planting
G, Y, S = (1.0, 1.05, 1.0), (1.3, 1.2, .75), (1.15, 1.25, 1.5)
M += [tuft('grass', .4, G), tuft('goldgrass', .4, Y), tuft('mondo', .28, (.8, .9, .85), 6),
      lily('lily', .5, G), lily('lilygold', .5, Y),
      bromeliad('brom', .36, (1.15, 1.1, .85), 'paddle1', 'bract0'), bromeliad('bromred', .36, (1.0, 1.0, .85), 'ti'),
      cordyline('cordyline', .9), cordyline('cordygold', .9, 'paddle0', Y, 'lod-cluster.strap'),
      fern('fern', .5), broad('philo', .6, ('split0', 'split1', 'heart0'), 9), broad('alo', 1.1, ('alo0', 'alo1', 'heart0'), 10, fill='lod-cluster.alo0'),
      heliconia('heli', 1.3),
      shrub('shrub', .6, .9, ['deep0', 'murraya0', 'tuft.green0'], 40, .4),
      shrub('shrubgold', .55, .8, ['gold0', 'duranta0', 'duranta1'], 36, .38, core='core.duranta'),
      shrub('shrubred', .5, .55, ['purple0', 'tuft.red0'], 30, .36, core='core.purple'),
      shrub('ixora', .5, .7, ['ixora0', 'ixora1', 'murraya1'], 32, .38, core='core.ixora'),
      flowers('pink', .55, .6), flowers('redfl', .5, .6, 'lod-cluster.ixR0', 'head.ixR'),
      shrub('mound', .7, .7, ['tuft.deep0', 'tuft.green0', 'murraya0'], 40, .36, lump=.05),
      shrub('hedge', .9, 1.5, ['deep0', 'murraya0', 'phyl0'], 60, .5, flat=.8),
      cycad('cycad', .3, 1.0, 13), cycad('bigcycad', 1.0, 1.4, 16), lady('lady'), rhapis('rhapis'), rhapis('rhapis2', 2.6, 18),
      traveller('traveller'), traveller('f_traveller', n=10, far=True), traveller('traveller2', 3.2, .8, 13), oilpalm('oilpalm'), feather('feather'),
      cane('cane', 2.8), frangipani('frangi'), bromclump('bromclump'), ember('ember'), topiary('topiary')]
# distant stand-ins
M += [far('f_grass', ['turf0', 'turf1'], 1.2, .68, G, 2), far('f_grassg', ['turf0', 'turf1'], 1.2, .68, Y, 2),
      far('f_shrub', ['lod-cluster.deep0', 'lod-cluster.murraya0'], 1.4, 1.05),
      far('f_gold', ['lod-cluster.gold0', 'lod-cluster.duranta0'], 1.3, .95), far('f_red', ['lod-cluster.purple0'], 1.2, .7), far('f_ti', ['lod-cluster.ti'], 1.0, 1.0, (1.2, 1.2, 1.2)),
      far('f_ixora', ['lod-cluster.ixO0'], 1.2, .85), far('f_pink', ['lod-cluster.ixP0'], 1.2, .75, (.85, .8, .8)), far('f_redfl', ['lod-cluster.ixR0'], 1.1, .75, (.85, .8, .8)),
      far('f_hedge', ['lod-cluster.deep0'], 2.0, 1.7), far('f_fern', ['lod-cluster.fern'], 1.1, .7, n=2), far('f_broad', ['lod-cluster.heart0'], 1.1, .9),
      far('f_alo', ['lod-cluster.alo0'], 1.6, 1.4), far('f_heli', ['lod-cluster.heli0', 'lod-cluster.heli1'], 1.2, 1.5),
      far('f_lady', ['lod-cluster1', 'fan0'], 1.6, 1.8, (1.0, 1.05, .95)),
      farcycad('f_cycad', .3, 1.0), farcycad('f_bigcycad', 1.0, 1.4), farcycad('f_oil', .6, 1.9),
      farwall('f_wall', 2.4, .46, .5, GRANITE, 1), farwall('f_wood', 2.4, .46, .5, WOOD, 2, TIMBER),
      farrail('f_inox', 2.0, 1.0, (.25, .26, .27)), farrail('f_rail', 2.4, .9, TIMBER, 2, WOOD), farrock('f_rock', .8)]
# shore promenade
M += [seatrun('sealo', h=.34, w=.4, lit=False), seatrun('sea', h=.48),
      paving('paving'), cablerail('searail'), rollbench('rollbench'), treepit('treepit'),
      namesign('name2', 'grove2'), namesign('name3', 'grove3'), board('board2', 'board2'),
      banner('banner0', 'banner0'), banner('banner1', 'banner1'),
      farrail('f_sea', 2.4, 1.0, (.2, .17, .14)), farwall('f_pave', 2.0, .08, 1.0, LIME, 0, (.36, .33, .28))]
M += [bush('bush'), bush('bushg', .75, 1.05, ('gold0', 'duranta0', 'tuft.gold0', 'murraya0'), ('lod-cluster.gold0', 'lod-cluster.duranta0', 'lod-cluster.deep0')),
      crinum('crinum'), crinum('crinumg', .7, Y),
      cycad('cycad2', .55, 1.15, 14), farcycad('f_cycad2', .55, 1.15),
      far('f_bush', ['lod-cluster.deep0', 'lod-cluster.murraya0'], 1.8, 1.3), far('f_bushg', ['lod-cluster.gold0', 'lod-cluster.deep0'], 1.7, 1.15),
      far('f_crinum', ['lod-cluster.strap'], 1.3, .9), far('f_crinumg', ['lod-cluster.strap'], 1.3, .9, Y),
      far('f_burg', ['lod-cluster.ti'], 1.3, .9, (1.25, 1.0, 1.15)),
      burgundy('burgundy'), drift('drift')]
pack(M)
