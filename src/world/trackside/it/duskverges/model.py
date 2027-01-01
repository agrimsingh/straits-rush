"""Blender models for the planted verges of Maxwell Road: granite kerbs and seat walls, open steel rails,
clipped hedges and the mixed low planting of the beds. python model.py ASSETS OUT.bin   (needs bpy 4.5)
Each model carries per-vertex occlusion cast against its own mesh. Coordinates: x along the road, y up, z away from it.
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

BLADE, PLAIN, GLOW = 10, 11, 12
CONC, SETTS, PEBBLE, GRASS, BARK, PALM, ROCK, MULCH = range(20, 28)
# kit.ts reads this list from the packed header.
SCANS = ['granite-grain', 'cast-stone', 'concrete', 'painted-metal', 'brushed-metal', 'soil', 'shanghai-plaster']
GRANITE, CAST, CONCRETE, METAL, INOX, SOIL, PLASTER = range(40, 40 + len(SCANS))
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


def burgundy(name, h=.8):
    """A clump of upright burgundy straps."""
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
    """A fountain of strap leaves."""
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


# ------------------------------------------------------------------ stone and steel
STONE = (.5, .5, .5)   # tinted at placement
DARK = (.05, .052, .055)
WARM = (1.0, .8, .55)


def kerb(name, L=2.0, h=.2, w=.28):
    """Jointed granite kerb on a deep footing."""
    m = Model(name)
    for i in range(2): block(m, (L / 4 + i * L / 2, (h - .9) / 2, w / 2), (L / 2 - .012, h + .9, w), GRANITE, jit(STONE, .08), .025, 1, back=True)
    return m


def seatwall(name, L=2.4, h=.48, w=.5, lit=False):
    """Granite seat wall: a recessed plinth, jointed panels and a broad overhanging cap."""
    m = Model(name)
    block(m, (L / 2, (.08 - 1.2) / 2, w / 2 + .03), (L, 1.28, w - .12), CONCRETE, (.06, .06, .06), .005)
    for i in range(3): block(m, (L / 6 + i * L / 3, (h - .02) / 2, w / 2), (L / 3 - .014, h - .18, w - .08), GRANITE, jit(sc(STONE, .85), .1), .015, 1)
    for k in range(2): block(m, (L / 4 + k * L / 2, h - .05, w / 2), (L / 2 - .01, .1, w + .06), CAST, jit(sc(STONE, 1.12), .06), .025, 1, back=True, under=True)
    if lit: box(m, (L * .5, h - .2, .03), (.3, .035, .03), GLOW, sc(WARM, 1.6), 0)
    return m


def retain(name, L=2.4, h=.3, w=.3):
    """Low coursed retaining wall of the kerbside beds, with a flush coping."""
    m = Model(name)
    block(m, (L / 2, (h - 1.2) / 2 - .04, w / 2 + .02), (L, h + 1.12, w - .06), CONCRETE, (.06, .06, .06), .005)
    for c in range(2):
        ch = (h - .08) / 2; x = 0; first = .3 + c * .3
        while x < L - .01:
            b = min(first if x == 0 else .6, L - x)
            if L - x - b < .15: b = L - x
            block(m, (x + b / 2, c * ch + ch / 2, w / 2), (b - .012, ch - .01, w - .02), GRANITE, jit(sc(STONE, .9), .14), .012, 1)
            x += b
    for k in range(3): block(m, (L / 6 + k * L / 3, h - .04, w / 2), (L / 3 - .01, .08, w + .03), CAST, jit(sc(STONE, 1.08), .06), .015, 1, back=True)
    return m


def coursed(name, L=2.4, h=1.2, w=.3, cap=.08, over=.03):
    """Coursed granite face under a coping, for walls that hold raised ground. The top lies at h."""
    m = Model(name); n = 6; ch = (h - cap) / n
    block(m, (L / 2, (h - .3) / 2, w / 2 + .03), (L, h + .2, w - .08), CONCRETE, (.16, .155, .15), .005)
    for c in range(n):
        x = 0; first = .4 if c % 2 else .8
        while x < L - .01:
            b = min(first if x == 0 else .8, L - x)
            block(m, (x + b / 2, c * ch + ch / 2, w / 2), (b - .01, ch - .008, w - .03), GRANITE, jit(sc(STONE, .92), .08), .01, 1, ends=False)
            x += b
    for k in range(2): block(m, (L / 4 + k * L / 2, h - cap / 2, w / 2), (L / 2 - .01, cap, w + over), CAST, jit(sc(STONE, 1.1), .06), .02, 1, back=True, under=True)
    return m


def farwall(name, L, h, w, k=1.0):
    m = Model(name); block(m, (L / 2, (h - .9) / 2, w / 2), (L, h + .9, w), GRANITE, sc(STONE, k), .02, 1); return m


def rail(name, L=2.4, h=1.0, far=False):
    """Open steel pedestrian railing: round posts, a tube handrail and two slim rails."""
    m = Model(name); S = (.26, .27, .28); n = 4 if far else 6
    tube(m, [(.03, -.3, 0), (.03, h, 0)], .03, METAL, sc(S, .8), n)
    tube(m, [(0, h, 0), (L, h, 0)], .032, METAL, sc(S, 1.15), n)
    for y in ((.55,) if far else (.3, .65)): tube(m, [(0, y, 0), (L, y, 0)], .02, METAL, S, 4)
    return m


def bollard(name):
    """Granite bollard with a small warm slot, as at the corner of Peck Seah Street."""
    m = Model(name)
    lathe(m, (0, 0, 0), [(.16, -.3), (.16, .5), (.14, .53)], GRANITE, STONE, 10, 1)
    lathe(m, (0, 0, 0), [(.11, .52), (.11, .6)], GLOW, sc(WARM, 2.2), 10)
    lathe(m, (0, 0, 0), [(.11, .6), (.16, .61), (.16, .7), (.11, .76), (.001, .78)], GRANITE, sc(STONE, 1.1), 10, 1)
    return m


def spike(name):
    m = Model(name)
    tube(m, [(0, -.1, 0), (0, .12, 0)], .015, PLAIN, DARK, 3)
    a, b = V((0, .12, -.04)), V((0, .24, .07))
    tube(m, [a, b], [.045, .06], PLAIN, DARK, 6); tube(m, [b, b + (b - a).normalized() * .01], [.05, .001], GLOW, sc(WARM, 3), 6)
    return m


# ------------------------------------------------------------------ hedges and drifts
class Row(Plant):
    """Planting laid along x from 0 to L, centred on z = 0."""
    def __init__(s, name, L, h, w):
        super().__init__(name, (L / 2, h * .3, 0), .5, max(h, w)); s.L, s.h, s.w = L, h, w

    def nrm(s, p, own=None, k=.3):
        p = V(p); n = (V((0, (p.y - s.h * .25) / s.h, p.z / (s.w * .5))) + UP * s.lift).normalized()
        if own is not None:
            if own.dot(n) < 0: own = -own
            n = (n * (1 - k) + own * k).normalized()
        return n


def hedge(name, core, keys, fill, L=2.0, h=.7, w=.9, col=(1, 1, 1), tip=None, far=False):
    """A length of clipped hedge: a rounded core under close-set sprays. `tip` colours the top growth."""
    m = Row(name, L, h, w); cc = CELLS[core]
    prof = [(-.5, -.05), (-.5, .55), (-.46, .82), (-.34, .97), (0, 1.0), (.34, .97), (.46, .82), (.5, .55), (.5, -.05)]
    k = 1.0 if far else .9; nx = 2 if far else 4
    tone = lambda t: col if tip is None else tuple(a + (b - a) * max(0, (t - .6) / .4) for a, b in zip(col, tip))
    for i in range(nx):
        for j in range(len(prof) - 1):
            if far and j > 5: break
            ids = []
            for (a, b), (u, v) in zip(((0, 0), (1, 0), (1, 1), (0, 1)), ((.05, .05), (.95, .05), (.95, .95), (.05, .95))):
                z, y = prof[j + b]; p = V(((i + a) * L / nx, y * h * (k if y > 0 else 1), z * w * k))
                ids.append(m.vert(p, m.nrm(p), celluv(cc, u, v), cc['layer'], sc(tone(y), .95 if far else .72), .55 + .45 * max(0, y), 1))
            m.tri(ids[0], ids[1], ids[2]); m.tri(ids[0], ids[2], ids[3])
    if far:
        for i in range(3): m.card(fill, ((i + .5) * L / 3, h * .62, -w * .3), UP, (1, 0, U(-.5, .5)), h * .95, L / 2.4, sc(tone(.8), .95), 1)
        return m
    for i in range(4):
        m.card(fill, ((i + .5) * L / 4, h * .55, U(-.15, .1) * w), UP, (1, 0, U(-.7, .7)), h * 1.05, L / 3, sc(tone(.7), .85), 1)
    for i in range(40):
        j = U(0.6, 6.2); a = int(j); f = j - a
        z = prof[a][0] + (prof[a + 1][0] - prof[a][0]) * f; y = prof[a][1] + (prof[a + 1][1] - prof[a][1]) * f
        p = V((U(-.05, L + .05), y * h, z * w * 1.02))
        out = V((0, max(0, y - .6) * 2.5, z * 2)).normalized()
        d = (out * .45 + UP * .7 + V((U(-.7, .7), 0, U(-.2, .2)))).normalized()
        sd = d.cross(out + V((U(-.8, .8), U(-.3, .3), U(-.8, .8))))
        if sd.length < .01: sd = V((1, 0, 0))
        S = U(.3, .42); m.card(R.choice(keys), p - d * S * .45 - out * .05, d, sd, S, col=jit(tone(y), .22), tint=1)
    return m


def driftrow(name, fills, keys, L=2.0, h=.6, w=1.0, col=(1, 1, 1), head=None, far=False):
    """A massed drift of one kind of shrub, laid along the bed."""
    m = Row(name, L, h, w)
    n = 3 if far else 7
    # Taller drifts stack cards of one size, so that leaves keep their scale.
    tiers = 1 if far else max(1, round(h / .6))
    for t in range(tiers):
        for i in range(n):
            k = fills[(i + t) % len(fills)]; x = (i + .5 + .5 * (t % 2)) / n * L + U(-.1, .1); ch = h / tiers
            y = t * ch * .85 + ch * CELLS[k]['pivot'][1] * .95
            m.card(k, (x % L, y, U(-.25, .25) * w), UP, (1, 0, U(-1.1, 1.1)), ch * U(1.15, 1.3) * (1.1 if tiers > 1 else 1), min(max(w * .9, L / n * 1.8), ch * 1.5) if not far else max(w, L / n * 1.7), jit(sc(col, 1.0 if far else .92), .12), 1)
    if far: return m
    for i in range(int(44 * h / .6)):
        a = U(-2.2, 2.2); q = V((U(-.3, .3), math.cos(a), math.sin(a)))
        p = V((U(0, L), max(.12, h * (.45 + .55 * q.y) * U(.85, 1.05)), q.z * w * .5 * U(.8, 1.05)))
        d = (q * .6 + UP * .8 + V((U(-.5, .5), 0, U(-.4, .4)))).normalized(); sd = d.cross(q + V((U(-.7, .7), U(-.3, .3), U(-.7, .7))))
        if sd.length < .01: sd = V((1, 0, 0))
        S = U(.24, .34); m.card(R.choice(keys), p - d * S * .45, d, sd, S, col=jit(col, .25), tint=1)
    for i in range(26 if head else 0):
        a = U(-1.9, 1.2); p = V((U(0, L), h * (.5 + .55 * math.cos(a)), math.sin(a) * w * .55))
        m.card(head, p, (UP + V((0, 0, math.sin(a)))).normalized(), (1, 0, U(-.5, .5)), U(.12, .16), col=(1.1, 1.02, 1.0))
    return m


def spill(name, keys=('murraya0', 'tuft.green0', 'deep0'), fill='lod-cluster.murraya0', L=2.0, col=(1, 1, 1)):
    """Growth spilling over the coping of a wall, hanging from y = 0 toward -z."""
    m = Row(name, L, .5, .5)
    for i in range(6):
        m.card(fill, ((i + .5) * L / 6, .08, .06), (U(-.2, .2), 1, -.35), (1, 0, U(-.3, .3)), U(.38, .5), .6, jit(sc(col, 1.0), .12), 1)
    for i in range(22):
        p = V((U(0, L), U(.05, .2), U(-.02, .08)))
        d = V((U(-.7, .7), U(-1, -.1), -.5)).normalized()
        m.card(R.choice(keys), p, d, (1, U(-.5, .5), U(-.4, .4)), U(.26, .4), col=jit(sc(col, 1.1), .15), tint=1)
    return m


def canna(name, h=.8, col=(1, 1, 1), head='head.ixO', far=False):
    """Canna lilies of the kerbside bed: upright paddles under orange flower spikes."""
    m = Plant(name, (0, h * .2, 0), .6, .6)
    for i in range(3): m.card('lod-cluster.heli0' if i % 2 else 'lod-cluster.heli1', (0, 0, 0), UP, sidev(i * 1.05), h * 1.15, h * 1.0, jit(col), 1)
    if far: return m
    for i in range(9):
        az = i * 2.4; p = dirv(az, 0) * .15 + UP * h * U(.1, .4)
        leafs(m, '3:paddle0', p, az, U(.9, 1.35), h * U(.6, .85), h * .26, .6, jit((1.05, 1.12, .95), .15), 2, U(-.5, .5))
    for i in range(7):
        p = dirv(i * 2.4, 0) * U(.05, .3) + UP * h * U(.8, 1.1)
        for j in range(2): m.card(head, p + UP * j * .07, UP, sidev(i + j * 1.5), .15, col=(1.0, .9, .85))
    return m


def palm(name, h=7.0, far=False):
    """Slender palm of the group before the park."""
    top = V((.1, h, 0)); m = Plant(name, top - UP * .8, .5, 2.4)
    tube(m, [(0, -.4, 0), (.03, h * .5, 0), top], [.24, .19, .16], PALM, (.8, .78, .74), 5 if far else 8)
    tube(m, [top - UP * 1.1, top + UP * .1], [.18, .14], PLAIN, (.08, .11, .05), 5 if far else 8)
    n = 8 if far else 13
    for i in range(n):
        k = i / n; az = i * 2.4
        frond(m, top, az, 1.1 - 1.3 * k, U(2.3, 2.8), .7, 'royal0' if i % 2 else 'fox0', 1.0 + .5 * k, -.4, 2 if far else 4, jit((1.05, 1.1, .95), .12))
    return m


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
        if v[3] in (GLOW,): continue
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


G, Y, WINE = (1.0, 1.05, 1.0), (1.25, 1.18, .8), (1.3, 1.0, .85)
M = [kerb('kerb'), seatwall('seat'), retain('retain'), rail('rail'), rail('f_rail', far=True), bollard('bollard'), spike('spike'),
     coursed('tall'), coursed('tallseat', w=.5, cap=.1, over=.06), farwall('f_tall', 2.4, 1.2, .3), farwall('f_tallseat', 2.4, 1.2, .5),
     farwall('f_kerb', 2.0, .2, .28), farwall('f_seat', 2.4, .48, .5), farwall('f_retain', 2.4, .3, .3)]
HEDGES = {
    'hg': ('core.murraya', ['murraya0', 'murraya1', 'tuft.green0'], 'lod-cluster.murraya0', G, None),
    'hy': ('core.duranta', ['duranta0', 'duranta1', 'tuft.gold0', 'gold0'], 'lod-cluster.duranta0', (1.05, 1.08, .9), None),
    'ht': ('core.murraya', ['murraya0', 'phyl0', 'tuft.green0'], 'lod-cluster.phyl0', G, WINE),
    'hr': ('core.purple', ['purple0', 'tuft.red0'], 'lod-cluster.purple0', (1.15, 1.05, 1.1), None),
}
for k, (c, ks, f, col, tip) in HEDGES.items():
    M += [hedge(k, c, ks, f, col=col, tip=tip), hedge('f_' + k, c, ks, f, col=col, tip=tip, far=True)]
DRIFTS = {
    'dg': (['lod-cluster.deep0', 'lod-cluster.murraya0'], ['deep0', 'murraya0', 'tuft.green0'], G, None),
    'dy': (['lod-cluster.duranta0', 'lod-cluster.gold0', 'lod-cluster.murraya0'], ['duranta0', 'duranta1', 'tuft.gold0'], (1.0, 1.05, .95), None),
    'dr': (['lod-cluster.purple0'], ['purple0', 'tuft.red0'], (1.35, 1.15, 1.2), None),
    'do': (['lod-cluster.ixO0', 'lod-cluster.ixO0', 'lod-cluster.murraya0'], ['ixora0', 'ixora1', 'murraya1'], G, 'head.ixO'),
    'di': (['lod-cluster.ixR0', 'lod-cluster.ixR0', 'lod-cluster.deep0'], ['ixora0', 'deep0', 'ixora1'], G, 'head.ixR'),
    'dw': (['lod-cluster.murrayaW0', 'lod-cluster.deep0'], ['murrayaW0', 'murraya0'], G, None),
    'db': (['lod-cluster.broad0', 'lod-cluster.phyl0'], ['phyl0', 'phyl1', 'tuft.broad0'], G, None),
}
for k, (f, ks, col, hd) in DRIFTS.items():
    M += [driftrow(k, f, ks, col=col, head=hd), driftrow('f_' + k, f, ks, col=col, far=True), driftrow(k + '2', f, ks, h=1.1, w=1.1, col=col, head=hd)]
M += [spill('spill'), spill('spilly', ('duranta0', 'tuft.gold0', 'gold0'), 'lod-cluster.duranta0'),
      tuft('grass', .4, G), lily('lily', .5, G), lily('lilygold', .5, Y), cordyline('cordyline', .9), burgundy('burgundy'),
      fern('fern', .5), broad('philo', .6, ('split0', 'split1', 'heart0'), 9, fill='lod-cluster.heart0'), broad('alo', 1.0, ('alo0', 'alo1', 'heart0'), 10, fill='lod-cluster.alo0'),
      heliconia('heli', 1.1), canna('canna'), canna('f_canna', far=True), crinum('crinum'), drift('drift'),
      shrub('mound', .7, .7, ['tuft.deep0', 'tuft.green0', 'murraya0'], 34, .38, lump=.08, fill='lod-cluster.murraya0'),
      bush('bush'), bush('bushg', .75, 1.05, ('gold0', 'duranta0', 'tuft.gold0', 'murraya0'), ('lod-cluster.gold0', 'lod-cluster.duranta0', 'lod-cluster.deep0')),
      lady('lady', 1.5), palm('palm'), palm('f_palm', far=True),
      far('f_grass', ['turf0', 'turf1'], 1.2, .68, G, 2), far('f_grassg', ['turf0', 'turf1'], 1.2, .68, Y, 2),
      far('f_ti', ['lod-cluster.ti'], 1.0, 1.0, (1.2, 1.2, 1.2)), far('f_burg', ['lod-cluster.ti'], 1.3, .9, (1.25, 1.0, 1.15)),
      far('f_fern', ['lod-cluster.fern'], 1.1, .7, n=2), far('f_broad', ['lod-cluster.heart0'], 1.1, .9), far('f_alo', ['lod-cluster.alo0'], 1.5, 1.3),
      far('f_heli', ['lod-cluster.heli0', 'lod-cluster.heli1'], 1.1, 1.3), far('f_crinum', ['lod-cluster.strap'], 1.3, .9),
      far('f_mound', ['lod-cluster.murraya0', 'lod-cluster.deep0'], 1.5, .85),
      far('f_bush', ['lod-cluster.deep0', 'lod-cluster.murraya0'], 1.8, 1.3), far('f_bushg', ['lod-cluster.gold0', 'lod-cluster.deep0'], 1.7, 1.15),
      far('f_lady', ['lod-cluster1', 'fan0'], 1.5, 1.7, (1.0, 1.05, .95))]
pack(M)
