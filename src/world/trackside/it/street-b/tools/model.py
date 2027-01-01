"""Modelling helpers for the kit. Parts are bmesh solids in game axes (x along, y up, z toward the track)."""
import math, random
import bpy, bmesh
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree

PLASTIC, METAL, RUBBER, PRINT, CONCRETE, CLOTH, WIRE, LAMP, PAINT = range(9)
# kind: (roughness, metalness)
LOOK = {PLASTIC: (0.52, 0.0), METAL: (0.46, 0.75), RUBBER: (0.86, 0.0), PRINT: (0.55, 0.0), CONCRETE: (0.9, 0.0),
        CLOTH: (0.85, 0.0), WIRE: (0.5, 0.5), LAMP: (0.3, 0.0), PAINT: (0.6, 0.0)}
A, B = 1, 2          # tint slots
S0, S1, S2 = 4, 5, 6  # sign slots


def rgb(h):
    return ((h >> 16 & 255) / 255, (h >> 8 & 255) / 255, (h & 255) / 255)


class Part:
    def __init__(self, bm, kind, col, slot, sharp, rough, metal, ao):
        self.bm, self.kind, self.col, self.slot, self.sharp, self.rough, self.metal, self.ao = bm, kind, col, slot, sharp, rough, metal, ao


class Model:
    def __init__(self, name, length=0.0, lod=0, depth=0.5, tile=True):
        self.name, self.length, self.lod, self.depth, self.tile = name, length, lod, depth, tile
        self.parts = []
        self.xf = Matrix.Identity(4)
        self.rng = random.Random(name)

    @property
    def hi(self):
        return self.lod == 0

    def n(self, hi, lo):
        return hi if self.lod == 0 else lo

    def add(self, bm, kind=PLASTIC, col=0xffffff, slot=0, sharp=50, rough=None, metal=None, ao=1.0, recalc=True):
        if recalc:
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bmesh.ops.transform(bm, matrix=self.xf, verts=bm.verts)
        r, m = LOOK[kind]
        p = Part(bm, kind, rgb(col) if isinstance(col, int) else col, slot, sharp, r if rough is None else rough, m if metal is None else metal, ao)
        self.parts.append(p)
        return p

    # ------------------------------------------------------------ primitives
    def box(self, x0, y0, z0, x1, y1, z1, bev=0.0, seg=1, bottom=False, **k):
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1)
        for v in bm.verts:
            v.co = Vector(((x0 + x1) / 2 + v.co.x * (x1 - x0), (y0 + y1) / 2 + v.co.y * (y1 - y0), (z0 + z1) / 2 + v.co.z * (z1 - z0)))
        if bev > 0 and self.hi:
            b = min(bev, (x1 - x0) * 0.45, (y1 - y0) * 0.45, (z1 - z0) * 0.45)
            bmesh.ops.bevel(bm, geom=list(bm.edges), offset=b, segments=seg, profile=0.5, affect='EDGES')
        if not bottom:
            bm.normal_update()
            bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.normal.y < -0.99], context='FACES_ONLY')
            k['recalc'] = False
        k.setdefault('sharp', 50 if seg == 1 else 60)
        return self.add(bm, **k)

    def cbox(self, x, y, z, w, h, d, **k):
        return self.box(x - w / 2, y, z - d / 2, x + w / 2, y + h, z + d / 2, **k)

    def lathe(self, prof, x=0, y=0, z=0, seg=12, a0=0.0, a1=math.tau, cap=False, sx=1.0, sz=1.0, **k):
        """prof: [(r, y)] from bottom to top."""
        bm = bmesh.new()
        full = abs(a1 - a0 - math.tau) < 1e-6
        cnt = seg if full else seg + 1
        rings = []
        for r, h in prof:
            if r < 1e-5:
                rings.append([bm.verts.new((x, y + h, z))])
            else:
                rings.append([bm.verts.new((x + math.sin(a0 + (a1 - a0) * i / seg) * r * sx, y + h, z + math.cos(a0 + (a1 - a0) * i / seg) * r * sz)) for i in range(cnt)])
        for a, b in zip(rings, rings[1:]):
            for i in range(seg):
                j = (i + 1) % cnt
                if len(a) == 1: bm.faces.new((a[0], b[j], b[i]))
                elif len(b) == 1: bm.faces.new((a[i], a[j], b[0]))
                else: bm.faces.new((a[i], a[j], b[j], b[i]))
        if cap and len(rings[-1]) > 1: bm.faces.new(rings[-1])
        k.setdefault('sharp', 70)
        return self.add(bm, recalc=False, **k)

    def tube(self, pts, r, seg=6, caps=False, closed=False, **k):
        pts = [Vector(p) for p in pts]
        bm = bmesh.new()
        rings = []
        n = len(pts)
        t0 = (pts[1] - pts[0]).normalized()
        up = Vector((0, 0, 1)) if abs(t0.z) < 0.9 else Vector((1, 0, 0))
        nrm = t0.cross(up).normalized()
        for i, p in enumerate(pts):
            if closed: t = (pts[(i + 1) % n] - pts[i - 1]).normalized()
            elif i == 0: t = t0
            elif i == n - 1: t = (p - pts[i - 1]).normalized()
            else: t = ((p - pts[i - 1]).normalized() + (pts[i + 1] - p).normalized()).normalized()
            nrm = (nrm - t * nrm.dot(t)).normalized()
            bn = t.cross(nrm)
            rr = r[i] if isinstance(r, (list, tuple)) else r
            rings.append([bm.verts.new(p + (nrm * math.cos(a) + bn * math.sin(a)) * rr) for a in (math.tau * (s + 0.5) / seg for s in range(seg))])
        for i in range(n if closed else n - 1):
            a, b = rings[i], rings[(i + 1) % n]
            for s in range(seg):
                q = (s + 1) % seg
                bm.faces.new((a[s], a[q], b[q], b[s]))
        if caps and not closed:
            bm.faces.new(rings[0][::-1]); bm.faces.new(rings[-1])
        k.setdefault('sharp', 100 if seg <= 4 else 80)
        return self.add(bm, recalc=False, **k)

    def rod(self, a, b, r, seg=6, **k):
        return self.tube([a, b], r, seg, **k)

    def bar(self, a, b, w, **k):
        """Thin member: two crossed double-sided strips."""
        a, b = Vector(a), Vector(b); t = (b - a).normalized()
        u = t.cross(Vector((0, 0, 1)) if abs(t.z) < 0.9 else Vector((1, 0, 0))).normalized() * w / 2
        v = t.cross(u).normalized() * w / 2
        bm = bmesh.new()
        for o in (u, v):
            for s in (1, -1):
                q = [bm.verts.new(p) for p in (a - o * s, a + o * s, b + o * s, b - o * s)]
                bm.faces.new(q)
        k.setdefault('kind', WIRE)
        return self.add(bm, recalc=False, **k)

    def extrude(self, prof, x0, x1, bev=0.0, caps=True, seg=1, **k):
        """prof: closed [(z, y)] outline swept along x."""
        bm = bmesh.new()
        a = [bm.verts.new((x0, y, z)) for z, y in prof]
        b = [bm.verts.new((x1, y, z)) for z, y in prof]
        n = len(prof)
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new((a[i], a[j], b[j], b[i]))
        fa = bm.faces.new(a); fb = bm.faces.new(b[::-1])
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        if bev > 0 and self.hi:
            bmesh.ops.bevel(bm, geom=list(fa.edges) + list(fb.edges), offset=bev, segments=seg, profile=0.5, affect='EDGES')
        bm.normal_update()
        lo = min(y for _, y in prof)
        dead = [f for f in bm.faces if f.normal.y < -0.99 and f.calc_center_median().y < lo + 1e-3]
        if not caps: dead += [f for f in bm.faces if abs(f.normal.x) > 0.99 and f not in dead]
        bmesh.ops.delete(bm, geom=dead, context='FACES_ONLY')
        return self.add(bm, recalc=False, **k)

    def prism(self, outline, z0, z1, bev=0.0, **k):
        """outline: closed [(x, y)] swept along z."""
        bm = bmesh.new()
        a = [bm.verts.new((x, y, z0)) for x, y in outline]
        b = [bm.verts.new((x, y, z1)) for x, y in outline]
        n = len(outline)
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new((a[i], a[j], b[j], b[i]))
        bm.faces.new(a); bm.faces.new(b[::-1])
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        if bev > 0 and self.hi:
            bmesh.ops.bevel(bm, geom=[e for e in bm.edges if e.calc_face_angle(0) > 0.7], offset=bev, segments=1, profile=0.5, affect='EDGES')
        return self.add(bm, recalc=False, **k)

    def grid(self, nu, nv, f, back=False, **k):
        """f(u, v) -> point. Front faces +z when u runs +x and v runs +y."""
        bm = bmesh.new(); uv = bm.loops.layers.uv.new('uv')
        vs = [[bm.verts.new(f(i / nu, j / nv)) for i in range(nu + 1)] for j in range(nv + 1)]
        for j in range(nv):
            for i in range(nu):
                c = [(i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)]
                if back: c = c[::-1]
                face = bm.faces.new([vs[q][p] for p, q in c])
                for l, (p, q) in zip(face.loops, c):
                    l[uv].uv = ((1 - p / nu) if back else p / nu, q / nv)
        k.setdefault('sharp', 80)
        return self.add(bm, recalc=False, **k)

    def panel(self, x0, y0, x1, y1, z, slot=S0, back=False, **k):
        k.setdefault('kind', PRINT)
        return self.grid(1, 1, lambda u, v: (x0 + (x1 - x0) * u, y0 + (y1 - y0) * v, z), back=back, slot=slot, **k)

    def quad(self, pts, **k):
        bm = bmesh.new(); uv = bm.loops.layers.uv.new('uv')
        f = bm.faces.new([bm.verts.new(p) for p in pts])
        for l, c in zip(f.loops, ((0, 0), (1, 0), (1, 1), (0, 1))): l[uv].uv = c
        return self.add(bm, recalc=False, **k)

    def at(self, x=0, y=0, z=0, ry=0.0, rx=0.0, rz=0.0):
        m = self

        class Ctx:
            def __enter__(s):
                s.old = m.xf
                m.xf = m.xf @ Matrix.Translation((x, y, z)) @ Matrix.Rotation(ry, 4, 'Y') @ Matrix.Rotation(rx, 4, 'X') @ Matrix.Rotation(rz, 4, 'Z')
            def __exit__(s, *a): m.xf = s.old
        return Ctx()

    # ------------------------------------------------------------ output
    def mesh(self, part):
        me = bpy.data.meshes.new(self.name)
        part.bm.to_mesh(me)
        for p in me.polygons: p.use_smooth = True
        me.set_sharp_from_angle(angle=math.radians(part.sharp))
        me.calc_loop_triangles()
        return me

    def bake(self, rays=40, reach=0.9, ground=True):
        """Triangles with smooth normals and ray-cast occlusion from the part, its neighbours and the ground."""
        verts, polys = [], []
        offs = (-self.length, 0, self.length) if self.tile and self.length else (0,)
        for p in self.parts:
            if p.kind == WIRE: continue
            p.bm.verts.index_update()
            for o in offs:
                base = len(verts)
                verts += [v.co + Vector((o, 0, 0)) for v in p.bm.verts]
                polys += [[base + v.index for v in f.verts] for f in p.bm.faces]
        bvh = BVHTree.FromPolygons(verts, polys) if polys else None
        dirs = []
        for i in range(rays):
            u = (i + 0.5) / rays; a = i * 2.39996; r = math.sqrt(u)
            dirs.append((r * math.cos(a), r * math.sin(a), math.sqrt(1 - u)))
        cache = {}

        def occ(p, n):
            key = (round(p.x, 3), round(p.y, 3), round(p.z, 3), round(n.x, 1), round(n.y, 1), round(n.z, 1))
            if key in cache: return cache[key]
            t = n.orthogonal().normalized(); b = n.cross(t)
            o = p + n * 0.006; hit = 0.0
            for dx, dy, dz in dirs:
                d = t * dx + b * dy + n * dz
                dist = reach
                if ground and d.y < -1e-3 and o.y > 0: dist = min(dist, -o.y / d.y)
                if bvh:
                    h = bvh.ray_cast(o, d, dist)
                    if h[0] is not None: dist = h[3]
                if dist < reach: hit += 1 - (dist / reach) ** 1.5
            cache[key] = 1 - hit / rays
            return cache[key]

        out = {'pos': [], 'nrm': [], 'uv': [], 'col': [], 'mat': [], 'idx': []}
        for p in self.parts:
            me = self.mesh(p)
            uvl = me.uv_layers.active.data if me.uv_layers.active else None
            cn = me.corner_normals
            seen = {}
            for tri in me.loop_triangles:
                fn = tri.normal
                ax = max(range(3), key=lambda i: abs(fn[i]))
                for li in tri.loops:
                    co = me.vertices[me.loops[li].vertex_index].co
                    n = Vector(cn[li].vector)
                    if p.slot >= S0 and uvl: uv = tuple(uvl[li].uv)
                    else: uv = (co.z, co.y) if ax == 0 else (co.x, co.z) if ax == 1 else (co.x, co.y)
                    key = (me.loops[li].vertex_index, round(n.x, 2), round(n.y, 2), round(n.z, 2), round(uv[0], 3), round(uv[1], 3))
                    i = seen.get(key)
                    if i is None:
                        i = seen[key] = len(out['pos'])
                        if p.kind == WIRE: ao = 0.9
                        elif p.slot >= S0 or p.kind == CLOTH:
                            # Printed sheets span whole faces, so sample across the face.
                            ao = sum(occ(co.lerp(tri.center, t) + n * 0.01, n) for t in (0.25, 0.6)) / 2
                            ao = max(ao, 0.55)
                        else:
                            # Sample slightly inside the face so corners on a floor aren't fully buried.
                            c = co.lerp(tri.center, min(0.3, 0.02 / max(1e-4, (tri.center - co).length)))
                            ao = occ(c, n)
                            if p.kind == METAL: ao = 0.55 + 0.45 * ao
                        ao = max(0.0, min(1.0, ao * p.ao))
                        out['pos'].append(tuple(co)); out['nrm'].append(tuple(n)); out['uv'].append(uv)
                        out['col'].append((*p.col, ao)); out['mat'].append((p.kind, p.rough, p.metal, p.slot))
                    out['idx'].append(i)
            bpy.data.meshes.remove(me)
        return out
