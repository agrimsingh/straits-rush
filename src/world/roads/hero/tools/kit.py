"""Small modelling kit for the hero props. Coordinates are game space: Y up, front faces -Z."""
import math, random
from contextlib import contextmanager
from mathutils import Matrix, Vector
from mathutils.geometry import tessellate_polygon

LAYERS = ['paint', 'steel', 'iron', 'wood', 'concrete', 'granite', 'clay', 'soil', 'leaf', 'plastic', 'worn']
METRES = [1.6, 1.4, 0.6, 1.0, 2.0, 1.2, 0.9, 1.2, 0.9, 1.4, 3.0]
ATLAS = 15
# pixel rects in the 1024 atlas
RECTS = {'poster0': (0, 0, 320, 480), 'poster1': (320, 0, 320, 480), 'times': (640, 0, 384, 480), 'map': (0, 480, 384, 400),
         'fascia': (0, 896, 1024, 128), 'chevron': (384, 480, 512, 256), 'reflect': (384, 760, 512, 64)}


def lin(h):
    c = [((h >> s) & 255) / 255 for s in (16, 8, 0)]
    return tuple(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c)


class Mat:
    def __init__(self, layer, color, rough=0.0, metal=0.0, glow=0.0):
        """rough: offset added to the layer's roughness. glow: night emission."""
        self.layer = ATLAS if layer == 'atlas' else LAYERS.index(layer)
        self.color = lin(color); self.rough = rough; self.metal = metal; self.glow = glow

    def tint(self, k):
        m = Mat('paint', 0); m.__dict__.update(self.__dict__); m.color = tuple(min(1, c * k) for c in self.color); return m


def V(*a): return Vector(a if len(a) == 3 else a[0])


class Model:
    def __init__(self, lod=0):
        self.lod = lod
        self.P, self.N, self.UV, self.M, self.I = [], [], [], [], []
        self.xf = Matrix.Identity(4)
        self.rng = random.Random(11)

    @property
    def hi(self): return self.lod == 0

    def seg(self, n, lo=4): return n if self.hi else max(lo, n // 2)

    @contextmanager
    def at(self, x=0, y=0, z=0, ry=0.0, rx=0.0, rz=0.0, s=1.0):
        old = self.xf
        sc = Matrix.Diagonal((*(s if isinstance(s, tuple) else (s, s, s)), 1))
        self.xf = old @ Matrix.Translation((x, y, z)) @ Matrix.Rotation(ry, 4, 'Y') @ Matrix.Rotation(rx, 4, 'X') @ Matrix.Rotation(rz, 4, 'Z') @ sc
        try: yield self
        finally: self.xf = old

    def vert(self, p, n, uv, m):
        w = self.xf @ Vector(p)
        nn = (self.xf.to_3x3() @ Vector(n)).normalized()
        self.P.append(w); self.N.append(nn); self.UV.append(uv); self.M.append(m)
        return len(self.P) - 1

    def uv(self, p, n, m):
        k = 1 / METRES[m.layer if m.layer != ATLAS else 0]
        ax, ay, az = abs(n[0]), abs(n[1]), abs(n[2])
        if ay >= ax and ay >= az: return (p[0] * k, p[2] * k)
        if ax >= az: return (p[2] * k, p[1] * k)
        return (p[0] * k, p[1] * k)

    def tri(self, a, b, c):
        # keep winding consistent with the normals
        g = (self.P[b] - self.P[a]).cross(self.P[c] - self.P[a])
        if g.length_squared < 1e-14: return
        if g.dot(self.N[a] + self.N[b] + self.N[c]) < 0: b, c = c, b
        self.I += [a, b, c]

    def quad(self, a, b, c, d): self.tri(a, b, c); self.tri(a, c, d)

    def poly(self, pts, m, n=None, uvs=None):
        pts = [Vector(p) for p in pts]
        if n is None:
            n = Vector()
            for i in range(len(pts)):
                a, b = pts[i], pts[(i + 1) % len(pts)]
                n += Vector(((a.y - b.y) * (a.z + b.z), (a.z - b.z) * (a.x + b.x), (a.x - b.x) * (a.y + b.y)))
            if n.length < 1e-10: return
            n.normalize()
        ids = [self.vert(p, n, uvs[i] if uvs else self.uv(p, n, m), m) for i, p in enumerate(pts)]
        for i in range(1, len(ids) - 1): self.tri(ids[0], ids[i], ids[i + 1])

    def grid(self, o, u, v, m, n, step=0.8):
        """Flat quad subdivided so vertex occlusion has somewhere to live."""
        o, u, v = Vector(o), Vector(u), Vector(v)
        if not self.hi: step = 1e9
        nu, nv = max(1, min(16, round(u.length / step))), max(1, min(16, round(v.length / step)))
        g = [[self.vert(p, n, self.uv(p, n, m), m) for p in (o + u * (i / nu) + v * (j / nv) for i in range(nu + 1))] for j in range(nv + 1)]
        for j in range(nv):
            for i in range(nu): self.quad(g[j][i], g[j][i + 1], g[j + 1][i + 1], g[j + 1][i])

    def panel(self, rect, c, w, h, m, facing=(0, 0, -1)):
        """Atlas picture centred at c, facing `facing` (horizontal)."""
        f = Vector(facing).normalized(); up = Vector((0, 1, 0)); r = up.cross(f)
        x, y, pw, ph = RECTS[rect]
        u0, v0, u1, v1 = (x + 2) / 1024, (y + 2) / 1024, (x + pw - 2) / 1024, (y + ph - 2) / 1024
        c = Vector(c); r = r * (w / 2); up = up * (h / 2)
        self.poly([c - r - up, c + r - up, c + r + up, c - r + up], m, f, [(u0, v1), (u1, v1), (u1, v0), (u0, v0)])

    def box(self, c, s, m, b=0.01, step=1.0, bottom=True, top=True):
        """Box with chamfered edges. c centre, s full size."""
        cx, cy, cz = c; h = [s[0] / 2, s[1] / 2, s[2] / 2]
        b = min(b, min(h) * 0.45) if self.hi else 0
        C = Vector(c)
        for ax in range(3):
            for sg in (-1, 1):
                if ax == 1 and ((sg < 0 and not bottom) or (sg > 0 and not top)): continue
                a1, a2 = (ax + 1) % 3, (ax + 2) % 3
                n = Vector(); n[ax] = sg
                o = Vector(C); o[ax] += sg * h[ax]; o[a1] -= h[a1] - b; o[a2] -= h[a2] - b
                u = Vector(); u[a1] = 2 * (h[a1] - b); v = Vector(); v[a2] = 2 * (h[a2] - b)
                self.grid(o, u, v, m, n, step)
        if b <= 0: return
        for ax in range(3):
            a1, a2 = (ax + 1) % 3, (ax + 2) % 3
            for s1 in (-1, 1):
                for s2 in (-1, 1):
                    def P(e, d1, d2):
                        p = Vector(C); p[ax] += e * (h[ax] - b); p[a1] += s1 * (h[a1] - d1); p[a2] += s2 * (h[a2] - d2); return p
                    n = Vector(); n[a1] = s1; n[a2] = s2; n.normalize()
                    self.poly([P(-1, 0, b), P(1, 0, b), P(1, b, 0), P(-1, b, 0)], m, n)
        for sx in (-1, 1):
            for sy in (-1, 1):
                for sz in (-1, 1):
                    sg = (sx, sy, sz); pts = []
                    for ax in range(3):
                        pts.append(Vector([C[i] + sg[i] * (h[i] - (0 if i == ax else b)) for i in range(3)]))
                    self.poly(pts, m, Vector(sg).normalized())

    def lathe(self, prof, m, n=16, flute=0, crease=40, rect=None):
        """Revolve [(r, y), ...] listed bottom to top around Y."""
        n = self.seg(n)
        if flute and self.hi: n = flute * 3
        k = 1 / METRES[m.layer if m.layer != ATLAS else 0]
        rmax = max(p[0] for p in prof)
        segs = []
        for (r0, y0), (r1, y1) in zip(prof, prof[1:]):
            d = Vector((y1 - y0, r0 - r1))
            segs.append(d.normalized() if d.length > 1e-9 else Vector((1, 0)))
        lim = math.cos(math.radians(crease))
        acc = [0]
        for (r0, y0), (r1, y1) in zip(prof, prof[1:]): acc.append(acc[-1] + math.hypot(r1 - r0, y1 - y0))
        for i, sn in enumerate(segs):
            ends = []
            for e in (0, 1):
                j = i - 1 if e == 0 else i + 1
                nn = (sn + segs[j]).normalized() if 0 <= j < len(segs) and sn.dot(segs[j]) > lim else sn
                r, y = prof[i + e]; ring = []
                for q in range(n + 1):
                    a = 2 * math.pi * q / n; ca, sa = math.cos(a), math.sin(a)
                    rr, tw = r, 0.0
                    if flute and self.hi:
                        ph = q % 3
                        rr = r * (0.86 if ph == 0 else 1.0); tw = (0, -0.5, 0.5)[ph]
                    nx, nz = ca * math.cos(tw) - sa * math.sin(tw), sa * math.cos(tw) + ca * math.sin(tw)
                    if rect:
                        x, yy, w, h = RECTS[rect]
                        uv = ((x + 2 + (w - 4) * q / n) / 1024, (yy + 2 + (h - 4) * (1 - acc[i + e] / acc[-1])) / 1024)
                    else: uv = (a * rmax * k, acc[i + e] * k)
                    ring.append(self.vert((rr * ca, y, rr * sa), (nx * nn.x, nn.y, nz * nn.x), uv, m))
                ends.append(ring)
            for q in range(n): self.quad(ends[0][q], ends[0][q + 1], ends[1][q + 1], ends[1][q])

    def cyl(self, y0, y1, r, m, n=12, r1=None, cap=True):
        r1 = r if r1 is None else r1
        self.lathe([(r, y0), (r1, y1)] + ([(0, y1)] if cap else []), m, n)

    def ball(self, c, r, m, n=12, sy=1.0):
        rows = max(3, self.seg(n) // 2)
        with self.at(*c, s=(1, sy, 1)):
            self.lathe([(r * math.sin(math.pi * i / rows) if 0 < i < rows else 0, -r * math.cos(math.pi * i / rows)) for i in range(rows + 1)], m, n, crease=80)

    def tube(self, path, r, m, n=8, caps=False):
        """Sweep a circle (or (a, b) ellipse) along a path."""
        path = [Vector(p) for p in path]; n = self.seg(n, 3 if not isinstance(r, tuple) and r < 0.05 else 4)
        ra, rb = r if isinstance(r, tuple) else (r, r)
        k = 1 / METRES[m.layer if m.layer != ATLAS else 0]
        t0 = (path[1] - path[0]).normalized()
        side = t0.cross(Vector((0, 1, 0)) if abs(t0.y) < 0.9 else Vector((1, 0, 0))).normalized()
        prev = None; acc = 0; rings = []
        for i, p in enumerate(path):
            t = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized()
            side = (side - t * side.dot(t)).normalized(); up = t.cross(side)
            if i: acc += (p - path[i - 1]).length
            ring = []
            for q in range(n + 1):
                a = 2 * math.pi * q / n + (math.pi / 4 if n == 4 else 0)
                d = side * math.cos(a) + up * math.sin(a)
                ring.append(self.vert(p + side * (math.cos(a) * ra) + up * (math.sin(a) * rb), d, (a * ra * k, acc * k), m))
            if prev:
                for q in range(n): self.quad(prev[q], prev[q + 1], ring[q + 1], ring[q])
            prev = ring; rings.append((ring, t))
        if caps:
            for (ring, t), sg in ((rings[0], -1), (rings[-1], 1)):
                ids = []
                for q in ring[:n]:
                    self.P.append(self.P[q].copy()); self.N.append(self.xf.to_3x3() @ (t * sg)); self.UV.append((0, 0)); self.M.append(m); ids.append(len(self.P) - 1)
                for q in range(1, n - 1): self.tri(ids[0], ids[q], ids[q + 1])

    def prism(self, prof, x0, x1, m, caps=True, step=1.0):
        """Extrude a closed (z, y) profile along X."""
        area = sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(prof, prof[1:] + prof[:1]))
        if area < 0: prof = prof[::-1]
        for (z0, y0), (z1, y1) in zip(prof, prof[1:] + prof[:1]):
            n = Vector((0, -(z1 - z0), y1 - y0))
            if n.length < 1e-9: continue
            self.grid((x0, y0, z0), (x1 - x0, 0, 0), (0, y1 - y0, z1 - z0), m, n.normalized(), step)
        if caps:
            tris = tessellate_polygon([[Vector((z, y, 0)) for z, y in prof]])
            for x, sg in ((x0, -1), (x1, 1)):
                ids = [self.vert((x, y, z), (sg, 0, 0), self.uv((x, y, z), (1, 0, 0), m), m) for z, y in prof]
                for a, b, c in tris: self.tri(ids[a], ids[b], ids[c])

    def leaf(self, base, d, L, W, m, centre):
        base, d = Vector(base), Vector(d).normalized()
        out = (base - Vector(centre)).normalized()
        s = d.cross(out)
        s = s.normalized() if s.length > 1e-3 else Vector((1, 0, 0))
        up = s.cross(d)
        mid = base + d * (L * 0.5) + up * (L * 0.1); tip = base + d * L
        pts = [base, mid + s * W - up * (L * 0.08), tip, mid - s * W - up * (L * 0.08)]
        n = (out + up * 0.4 + Vector((0, 0.35, 0))).normalized()
        o = self.rng.random()
        ids = [self.vert(p, n, (o + a, o + b), m) for p, (a, b) in zip(pts, [(0, 0), (.06, .1), (0, .2), (-.06, .1)])]
        self.I += [ids[0], ids[1], ids[2], ids[0], ids[2], ids[3]]
        ids = [self.vert(p, n, (o, o), m) for p in pts]
        self.I += [ids[0], ids[2], ids[1], ids[0], ids[3], ids[2]]

    def shrub(self, c, rad, count, color=0x4f7a2c, L=0.16, flower=None, flat=0.75):
        """Leafy mound sitting on c. rad = (rx, ry, rz)."""
        c = Vector(c); rx, ry, rz = rad
        core = Mat('leaf', color).tint(0.6)
        with self.at(c.x, c.y, c.z, s=(rx * 0.86, ry * 0.86, rz * 0.86)):
            rows = 4 if self.hi else 3
            self.lathe([(math.cos(a) if i < rows else 0, math.sin(a) * (1 if i else 0) - (0.1 if i == 0 else 0)) for i, a in ((i, math.pi / 2 * i / rows) for i in range(rows + 1))], core, 10, crease=80)
        if not self.hi: return
        mats = [Mat('leaf', color).tint(k) for k in (0.75, 1.0, 1.3)]
        R = self.rng
        for i in range(count):
            a = R.random() * 6.283; e = math.asin(R.random() * 0.98)
            d = Vector((math.cos(e) * math.cos(a), math.sin(e), math.cos(e) * math.sin(a)))
            p = c + Vector((d.x * rx, d.y * ry, d.z * rz)) * (0.84 + R.random() * 0.14)
            j = Vector((R.uniform(-1, 1), R.uniform(-.6, .6), R.uniform(-1, 1)))
            j = (j - d * j.dot(d)).normalized()
            l = L * R.uniform(0.8, 1.3)
            ctr = c - Vector((0, ry * 0.4, 0))
            self.leaf(p - j * l * 0.5, j + d * 0.45, l, l * 0.36, mats[R.randrange(3)], ctr)
            if flower and i % 4 == 0:
                fm = Mat('plastic', flower, 0.2).tint(R.uniform(0.8, 1.2))
                q = p + d * l * 0.35
                self.leaf(q - j * l * 0.4, j + d * 0.2, l * 0.8, l * 0.4, fm, ctr)


def arc(c, r, a0, a1, n, plane='xy'):
    out = []
    for i in range(n + 1):
        a = a0 + (a1 - a0) * i / n; u, v = r * math.cos(a), r * math.sin(a)
        out.append((c[0] + u, c[1] + v, c[2]) if plane == 'xy' else (c[0], c[1] + v, c[2] + u) if plane == 'zy' else (c[0] + u, c[1], c[2] + v))
    return out


def bez(p0, p1, p2, n=6):
    p0, p1, p2 = Vector(p0), Vector(p1), Vector(p2)
    return [p0 * (1 - t) ** 2 + p1 * 2 * t * (1 - t) + p2 * t * t for t in (i / n for i in range(n + 1))]
