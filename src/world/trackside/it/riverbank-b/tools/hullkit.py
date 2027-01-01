"""Modelling helpers for the moored fleet. Game axes: x to starboard, y up, bow toward -z, waterline at y = 0."""
import math, random
from contextlib import contextmanager
import bmesh
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree

# Surface kinds read by ../shader.ts.
PAINT, HULL, WOOD, DECK, STEEL, RUBBER, CLOTH, GLASS, LAMP, RUST, WEAVE, CONC, MARK, RAIL, SHEET = range(15)
LOOK = {PAINT: (0.55, 0), HULL: (0.5, 0), WOOD: (0.5, 0), DECK: (0.75, 0), STEEL: (0.4, 0.6), RUBBER: (0.8, 0), CLOTH: (0.85, 0),
        GLASS: (0.12, 0.3), LAMP: (0.5, 0), RUST: (0.7, 0.1), WEAVE: (0.85, 0), CONC: (0.9, 0), MARK: (0.55, 0), RAIL: (0.5, 0), SHEET: (0.6, 0.3)}
# Tint slots filled per placed copy.
TA, TB, TC = 1, 2, 3
UP = Vector((0, 1, 0))


def rgb(h):
    return h if isinstance(h, tuple) else ((h >> 16 & 255) / 255, (h >> 8 & 255) / 255, (h & 255) / 255)


def tone(h, k):
    return tuple(min(1.0, c * k) for c in rgb(h))


def lerp(a, b, t): return a + (b - a) * t
def clamp(x, a=0.0, b=1.0): return max(a, min(b, x))
def sm(a, b, x):
    t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t)


class S:
    """A surface: kind, colour, tint slot and extras."""
    def __init__(self, kind, col=0xffffff, slot=0, rough=None, metal=None, par=0.0, ao=1.0, thin=False):
        r, m = LOOK[kind]
        self.kind, self.col, self.slot, self.par, self.ao, self.thin = kind, rgb(col), slot, par, ao, thin
        self.rough = r if rough is None else rough
        self.metal = m if metal is None else metal

    def k(self, f):
        s = S(self.kind, tone(self.col, f), self.slot, self.rough, self.metal, self.par, self.ao, self.thin); return s

    def w(self, **kw):
        s = self.k(1)
        for a, b in kw.items(): setattr(s, a, rgb(b) if a == 'col' else b)
        return s


class Model:
    def __init__(self, name, lod=0):
        self.name, self.lod = name, lod
        self.pos, self.nrm, self.uv, self.surf, self.idx = [], [], [], [], []
        self.xf = Matrix.Identity(4)
        self.rng = random.Random(name)
        self.occ = []  # extra occluders for baking only

    @property
    def hi(self): return self.lod == 0
    @property
    def mid(self): return self.lod <= 1
    @property
    def lo(self): return self.lod == 2
    def n(self, a, b, c=None):
        return (a, b, b if c is None else c)[self.lod]
    def jit(self, s, a=0.08): return s.k(1 + (self.rng.random() * 2 - 1) * a)

    @contextmanager
    def at(self, x=0, y=0, z=0, ry=0.0, rx=0.0, rz=0.0, s=1.0):
        old = self.xf
        self.xf = old @ Matrix.Translation((x, y, z)) @ Matrix.Rotation(ry, 4, 'Y') @ Matrix.Rotation(rx, 4, 'X') @ Matrix.Rotation(rz, 4, 'Z') @ Matrix.Scale(s, 4)
        try: yield
        finally: self.xf = old

    # ------------------------------------------------------------ emission
    def v(self, p, n, uv, s):
        p = self.xf @ Vector(p); n = (self.xf.to_3x3() @ Vector(n)).normalized()
        self.pos.append(p); self.nrm.append(n); self.uv.append(uv); self.surf.append(s)
        return len(self.pos) - 1

    def tri(self, a, b, c): self.idx += (a, b, c)

    def face(self, pts, s, out=None, uv=None, two=False):
        """Flat polygon. `out` fixes the facing."""
        P = [Vector(p) for p in pts]
        n = Vector()
        for i in range(len(P)):
            a, b = P[i], P[(i + 1) % len(P)]
            n += Vector(((a.y - b.y) * (a.z + b.z), (a.z - b.z) * (a.x + b.x), (a.x - b.x) * (a.y + b.y)))
        if n.length < 1e-10: return
        n.normalize()
        U = list(uv) if uv else [self.auto(p, n) for p in P]
        if out is not None and n.dot(Vector(out)) < 0: P.reverse(); U.reverse(); n = -n
        for sg in ((1, -1) if two else (1,)):
            base = len(self.pos)
            for p, u in zip(P, U): self.v(p, n * sg, u, s)
            for i in range(1, len(P) - 1):
                if sg > 0: self.tri(base, base + i, base + i + 1)
                else: self.tri(base, base + i + 1, base + i)

    @staticmethod
    def auto(p, n, along=None):
        ax = max(range(3), key=lambda i: abs(n[i]))
        if along is not None and along != ax:
            o = 3 - ax - along
            return (p[along], p[o])
        return (p.z, p.y) if ax == 0 else (p.z, p.x) if ax == 1 else (p.x, p.y)

    def grid(self, nu, nv, f, s, out=None, uv=None, two=False, flat=False):
        """Smooth sheet over f(u, v). `uv(u, v)` in metres or 0..1."""
        P = [[Vector(f(i / nu, j / nv)) for i in range(nu + 1)] for j in range(nv + 1)]
        if uv is None:
            cu = [0.0]; cv = [0.0]
            for i in range(nu): cu.append(cu[-1] + (P[nv // 2][i + 1] - P[nv // 2][i]).length)
            for j in range(nv): cv.append(cv[-1] + (P[j + 1][nu // 2] - P[j][nu // 2]).length)
            uv = lambda u, v: (cu[round(u * nu)], cv[round(v * nv)])
        def nrm(i, j):
            a = P[j][min(nu, i + 1)] - P[j][max(0, i - 1)]; b = P[min(nv, j + 1)][i] - P[max(0, j - 1)][i]
            n = a.cross(b)
            if n.length < 1e-9:
                a = P[nv // 2][min(nu, i + 1)] - P[nv // 2][max(0, i - 1)]; b = P[min(nv, j + 1)][nu // 2] - P[max(0, j - 1)][nu // 2]; n = a.cross(b)
            return n.normalized()
        flip = False
        if out is not None:
            c = P[nv // 2][nu // 2]
            o = Vector(out(c)) if callable(out) else Vector(out)
            acc = Vector()
            for j in range(nv + 1):
                for i in range(nu + 1): acc += nrm(i, j)
            flip = acc.dot(o) < 0
        for sg in ((-1 if flip else 1),) + (((1 if flip else -1),) if two else ()):
            if flat:
                for j in range(nv):
                    for i in range(nu):
                        q = [(i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)]
                        if sg < 0: q.reverse()
                        self.face([P[b][a] for a, b in q], s, uv=[uv(a / nu, b / nv) for a, b in q])
                continue
            base = len(self.pos)
            for j in range(nv + 1):
                for i in range(nu + 1): self.v(P[j][i], nrm(i, j) * sg, uv(i / nu, j / nv), s)
            for j in range(nv):
                for i in range(nu):
                    k = base + j * (nu + 1) + i; w = nu + 1
                    if sg > 0: self.idx += (k, k + 1, k + w + 1, k, k + w + 1, k + w)
                    else: self.idx += (k, k + w + 1, k + 1, k, k + w, k + w + 1)

    def quad(self, a, b, c, d, s, out=None, div=0.0, uv=None, two=False):
        """Quad, split into cells of about `div` metres so baked occlusion has vertices to live on."""
        A, B, C, D = map(Vector, (a, b, c, d))
        if div <= 0 or self.lo: return self.face((A, B, C, D), s, out, uv, two)
        if self.lod == 1: div *= 2.2
        lu, lv = (B - A).length, (D - A).length
        nu, nv = max(1, round(lu / div)), max(1, round(lv / div))
        if nu == 1 and nv == 1: return self.face((A, B, C, D), s, out, uv, two)
        n = (B - A).cross(D - A).normalized()
        f = lambda u, v: A.lerp(B, u).lerp(D.lerp(C, u), v)
        if uv:
            g = lambda u, v: tuple(lerp(lerp(uv[0][k], uv[1][k], u), lerp(uv[3][k], uv[2][k], u), v) for k in (0, 1))
        else: g = lambda u, v: self.auto(f(u, v), n)
        self.grid(nu, nv, f, s, out, g, two)

    def box(self, x0, y0, z0, x1, y1, z1, s, bev=0.0, skip='b', div=0.0, along=None):
        """Axis box. skip: faces left out (b bottom, t top, l -x, r +x, f -z, k +z)."""
        x0, x1 = min(x0, x1), max(x0, x1); y0, y1 = min(y0, y1), max(y0, y1); z0, z1 = min(z0, z1), max(z0, z1)
        ext = (x1 - x0, y1 - y0, z1 - z0)
        if along is None: along = max(range(3), key=lambda i: ext[i])
        if bev > 0 and self.hi:
            b = min(bev, min(ext) * 0.4)
            bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
            for v in bm.verts: v.co = Vector(((x0 + x1) / 2 + v.co.x * ext[0], (y0 + y1) / 2 + v.co.y * ext[1], (z0 + z1) / 2 + v.co.z * ext[2]))
            bmesh.ops.bevel(bm, geom=list(bm.edges), offset=b, segments=1, profile=0.5, affect='EDGES')
            bm.normal_update()
            dirs = {'b': (0, -1, 0), 't': (0, 1, 0), 'l': (-1, 0, 0), 'r': (1, 0, 0), 'f': (0, 0, -1), 'k': (0, 0, 1)}
            for fc in bm.faces:
                if any(fc.normal.dot(Vector(dirs[c])) > 0.99 for c in skip): continue
                P = [v.co.copy() for v in fc.verts]
                U = [self.auto(p, fc.normal, along) for p in P]
                if div and len(P) == 4: self.quad(*P, s, div=div, uv=U)
                else: self.face(P, s, uv=U)
            bm.free(); return
        F = {'b': ((x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1)), 't': ((x0, y1, z1), (x1, y1, z1), (x1, y1, z0), (x0, y1, z0)),
             'l': ((x0, y0, z0), (x0, y0, z1), (x0, y1, z1), (x0, y1, z0)), 'r': ((x1, y0, z1), (x1, y0, z0), (x1, y1, z0), (x1, y1, z1)),
             'f': ((x1, y0, z0), (x0, y0, z0), (x0, y1, z0), (x1, y1, z0)), 'k': ((x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1))}
        N = {'b': (0, -1, 0), 't': (0, 1, 0), 'l': (-1, 0, 0), 'r': (1, 0, 0), 'f': (0, 0, -1), 'k': (0, 0, 1)}
        for c, q in F.items():
            if c in skip: continue
            U = [self.auto(Vector(p), Vector(N[c]), along) for p in q]
            self.quad(*q, s, out=N[c], div=div, uv=U)

    def cbox(self, x, y, z, w, h, d, s, **k):
        """Box standing on y."""
        self.box(x - w / 2, y, z - d / 2, x + w / 2, y + h, z + d / 2, s, **k)

    def beam(self, a, b, w, s, h=None, up=(0, 1, 0), caps=False, seg=0):
        """Rectangular member from a to b."""
        A, B = Vector(a), Vector(b); t = B - A; L = t.length
        if L < 1e-5: return
        t.normalize(); h = w if h is None else h
        u = Vector(up)
        if abs(t.dot(u)) > 0.98: u = Vector((1, 0, 0)) if abs(t.x) < 0.9 else Vector((0, 0, 1))
        r = t.cross(u).normalized(); u = r.cross(t)
        C = [(-r * w / 2 - u * h / 2), (r * w / 2 - u * h / 2), (r * w / 2 + u * h / 2), (-r * w / 2 + u * h / 2)]
        if self.lod and (s.thin or (self.lo and w < 0.2 and h < 0.2)):
            # Two crossed cards stand in for slender members at a distance.
            for d in (r * max(w, 0.03) / 2, u * max(h, 0.03) / 2):
                o = d.cross(t)
                self.face((A - d, A + d, B + d, B - d), s, out=o, two=True)
            return
        n = max(1, seg)
        for i in range(4):
            c0, c1 = C[i], C[(i + 1) % 4]; wd = (c1 - c0).length
            for k in range(n):
                p, q = A + t * (L * k / n), A + t * (L * (k + 1) / n)
                self.face((p + c0, p + c1, q + c1, q + c0), s, out=c0 + c1, uv=((L * k / n, 0), (L * k / n, wd), (L * (k + 1) / n, wd), (L * (k + 1) / n, 0)))
        if caps:
            self.face([A + c for c in C], s, out=-t); self.face([B + c for c in C], s, out=t)

    def tube(self, pts, r, s, seg=6, caps=False, closed=False, sx=1.0):
        P = [Vector(p) for p in pts]; n = len(P)
        if self.lod == 1: seg = max(3, min(seg, 4))
        if self.lod == 2: seg = 3
        t0 = (P[1] - P[0]).normalized()
        up = Vector((0, 1, 0)) if abs(t0.y) < 0.9 else Vector((1, 0, 0))
        nr = t0.cross(up).normalized()
        base = len(self.pos); acc = 0.0
        for i, p in enumerate(P):
            if closed: t = (P[(i + 1) % n] - P[i - 1]).normalized()
            elif i == 0: t = t0
            elif i == n - 1: t = (p - P[i - 1]).normalized()
            else: t = ((p - P[i - 1]).normalized() + (P[i + 1] - p).normalized()).normalized()
            nr = (nr - t * nr.dot(t)).normalized(); bn = t.cross(nr)
            rr = r[i] if isinstance(r, (list, tuple)) else r
            if i: acc += (p - P[i - 1]).length
            for k in range(seg + 1):
                a = math.tau * (k % seg) / seg; d = nr * math.cos(a) + bn * math.sin(a)
                self.v(p + d * rr, d, (acc, a * rr), s)
        W = seg + 1
        for i in range(n if closed else n - 1):
            j = (i + 1) % n
            for k in range(seg):
                a, b, c, d = base + i * W + k, base + i * W + k + 1, base + j * W + k + 1, base + j * W + k
                self.idx += (a, b, c, a, c, d)
        if caps and not closed:
            r0 = r[0] if isinstance(r, (list, tuple)) else r; r1 = r[-1] if isinstance(r, (list, tuple)) else r
            for i, t in ((0, -t0), (n - 1, (P[-1] - P[-2]).normalized())):
                c = self.v(P[i], t, (0, 0), s)
                for k in range(seg):
                    a, b = base + i * W + k, base + i * W + k + 1
                    if i == 0: self.tri(c, b, a)
                    else: self.tri(c, a, b)

    def rod(self, a, b, r, s, seg=6, caps=False, r1=None):
        self.tube([a, b], [r, r if r1 is None else r1], s, seg, caps)

    def rope(self, a, b, sag, r, s, n=6):
        A, B = Vector(a), Vector(b); n = self.n(n, 3, 1)
        self.tube([A.lerp(B, i / n) - UP * (sag * 4 * (i / n) * (1 - i / n)) for i in range(n + 1)], r, s, 3)

    def lathe(self, prof, x, y, z, s, seg=10, sx=1.0, sz=1.0, sharp=True):
        """prof [(r, h)] from the bottom up. Bands keep crisp edges when sharp."""
        seg = self.n(seg, max(5, seg // 2 + 1), 4)
        def ring(r, h, nr, nh):
            b = len(self.pos)
            for i in range(seg + 1):
                a = math.tau * (i % seg) / seg; c, d = math.sin(a), math.cos(a)
                self.v((x + c * r * sx, y + h, z + d * r * sz), (c * nr, nh, d * nr), (a * max(r, 0.1), h + r), s)
            return b
        def join(a, b):
            for i in range(seg): self.idx += (a + i, a + i + 1, b + i + 1, a + i, b + i + 1, b + i)
        def bn(j):
            dr, dh = prof[j + 1][0] - prof[j][0], prof[j + 1][1] - prof[j][1]; L = math.hypot(dr, dh) or 1
            return (dh / L, -dr / L)
        if sharp:
            for j in range(len(prof) - 1):
                nr, nh = bn(j); join(ring(*prof[j], nr, nh), ring(*prof[j + 1], nr, nh))
        else:
            prev = None
            for j in range(len(prof)):
                ns = [bn(k) for k in (j - 1, j) if 0 <= k < len(prof) - 1]
                nr = sum(q[0] for q in ns) / len(ns); nh = sum(q[1] for q in ns) / len(ns)
                cur = ring(*prof[j], nr, nh)
                if prev is not None: join(prev, cur)
                prev = cur

    def torus(self, c, axis, R, r, s, n=12, m=6, alt=None, flat=1.0):
        """Ring around `axis`. `alt` colours every other quarter."""
        n, m = self.n(n, 8, 6), self.n(m, 3, 3)
        C, A = Vector(c), Vector(axis).normalized()
        u = A.cross(UP if abs(A.y) < 0.9 else Vector((1, 0, 0))).normalized(); w = A.cross(u)
        for q in range(4 if alt else 1):
            parts = 4 if alt else 1; k = max(2, n // parts); sf = alt if alt and q % 2 else s
            base = len(self.pos)
            for i in range(k + 1):
                a = math.tau * (q + i / k) / parts; rad = u * math.cos(a) + w * math.sin(a)
                for j in range(m + 1):
                    b = math.tau * (j % m) / m + (math.pi / 4 if m == 4 else 0)
                    d = rad * math.cos(b) + A * math.sin(b)
                    self.v(C + rad * (R + r * math.cos(b)) + A * (r * flat * math.sin(b)), d, (a * R, b * r), sf)
            W = m + 1
            for i in range(k):
                for j in range(m):
                    a0 = base + i * W + j
                    self.idx += (a0, a0 + W, a0 + W + 1, a0, a0 + W + 1, a0 + 1)

    def sweep(self, path, prof, s, closed=False, caps=True, smooth=False):
        """Sweep [(side, up)] along a path. `side` points to the right of travel."""
        P = [Vector(p) for p in path]; n = len(P)
        R = []
        for i in range(n):
            a = P[(i - 1) % n] if closed or i else P[0]; b = P[(i + 1) % n] if closed or i < n - 1 else P[-1]
            t = b - a; t.y = 0; t.normalize(); R.append(t.cross(UP))
        acc = [0.0]
        for i in range(1, n + (1 if closed else 0)): acc.append(acc[-1] + (P[i % n] - P[i - 1]).length)
        cnt = len(acc)
        cx = sum(q[0] for q in prof) / len(prof); cy = sum(q[1] for q in prof) / len(prof)
        at = lambda i, q: P[i % n] + R[i % n] * q[0] + UP * q[1]
        m = len(prof)
        area = sum(prof[j][0] * prof[(j + 1) % m][1] - prof[(j + 1) % m][0] * prof[j][1] for j in range(m))
        sg = 1 if area > 0 else -1
        if smooth:
            base = len(self.pos)
            for i in range(cnt):
                for j in range(m):
                    a, b = prof[j - 1], prof[(j + 1) % m]
                    e = (b[1] - a[1], -(b[0] - a[0]))
                    nn = (R[i % n] * e[0] + UP * e[1]) * sg
                    self.v(at(i, prof[j]), nn, (acc[i], j * 0.1), s)
            for i in range(cnt - 1):
                for j in range(m):
                    a0, a1, b1, b0 = base + i * m + j, base + i * m + (j + 1) % m, base + (i + 1) * m + (j + 1) % m, base + (i + 1) * m + j
                    fn = (self.pos[a1] - self.pos[a0]).cross(self.pos[b0] - self.pos[a0])
                    if fn.dot(self.nrm[a0] + self.nrm[a1]) >= 0: self.idx += (a0, a1, b1, a0, b1, b0)
                    else: self.idx += (a0, b1, a1, a0, b0, b1)
        else:
            for j in range(m):
                q0, q1 = prof[j], prof[(j + 1) % m]
                if self.lod and max(q0[0], q1[0]) <= 0.001: continue
                e = ((q1[1] - q0[1]) * sg, -(q1[0] - q0[0]) * sg); wd = math.hypot(q1[0] - q0[0], q1[1] - q0[1])
                for i in range(cnt - 1):
                    o = R[i % n] * e[0] + UP * e[1]
                    self.face((at(i, q0), at(i + 1, q0), at(i + 1, q1), at(i, q1)), s, out=o, uv=((acc[i], 0), (acc[i + 1], 0), (acc[i + 1], wd), (acc[i], wd)))
        if caps and not closed:
            self.face([at(0, q) for q in prof], s, out=P[0] - P[1]); self.face([at(n - 1, q) for q in prof], s, out=P[-1] - P[-2])

    def blob(self, c, rx, ry, rz, s, n=8, m=5, wob=0.0):
        """Lumpy ellipsoid, for sacks and bundles."""
        n, m = self.n(n, max(5, n - 3), 4), self.n(m, 3, 2)
        C = Vector(c); ph = self.rng.random() * 6
        base = len(self.pos)
        for j in range(m + 1):
            b = math.pi * j / m - math.pi / 2
            for i in range(n + 1):
                a = math.tau * (i % n) / n
                d = Vector((math.cos(b) * math.sin(a), math.sin(b), math.cos(b) * math.cos(a)))
                k = 1 + wob * math.sin(a * 3 + ph + b * 2)
                self.v(C + Vector((d.x * rx * k, d.y * ry, d.z * rz * k)), d, (a * rx, b * ry), s)
        W = n + 1
        for j in range(m):
            for i in range(n):
                a0 = base + j * W + i
                self.idx += (a0, a0 + 1, a0 + W + 1, a0, a0 + W + 1, a0 + W)

    # ------------------------------------------------------------ baking
    def bake(self, rays=32, reach=2.6):
        """Occlusion per vertex from the model and the water, with a wider sky term."""
        tris = [self.idx[i:i + 3] for i in range(0, len(self.idx), 3) if not self.surf[self.idx[i]].thin]
        bvh = BVHTree.FromPolygons(self.pos, tris, all_triangles=True)
        dirs = []
        for i in range(rays):
            u = (i + 0.5) / rays; a = i * 2.39996; r = math.sqrt(u)
            dirs.append((r * math.cos(a), r * math.sin(a), math.sqrt(1 - u)))
        # Pull samples a little into their triangles so corners resting on a deck are not buried.
        cen = [Vector() for _ in self.pos]; cnt = [0] * len(self.pos)
        for i in range(0, len(self.idx), 3):
            a, b, c = self.idx[i:i + 3]; m = (self.pos[a] + self.pos[b] + self.pos[c]) / 3
            for k in (a, b, c): cen[k] += m; cnt[k] += 1
        cache = {}; ao = []
        for i, (p, n, s) in enumerate(zip(self.pos, self.nrm, self.surf)):
            q = p
            if cnt[i]:
                d = cen[i] / cnt[i] - p
                if d.length > 1e-5: q = p + d * min(0.35, 0.06 / d.length)
            key = (round(q.x, 2), round(q.y, 2), round(q.z, 2), round(n.x, 1), round(n.y, 1), round(n.z, 1))
            o = cache.get(key)
            if o is None:
                t = n.orthogonal().normalized(); b = n.cross(t); org = q + n * 0.012; hit = 0.0
                for dx, dy, dz in dirs:
                    d = t * dx + b * dy + n * dz
                    h = bvh.ray_cast(org, d, reach)
                    if h[0] is not None: hit += 1 - 0.75 * (h[3] / reach) ** 1.2
                    elif d.y < -0.05 and org.y > 0: hit += 0.35 * min(1, -d.y * 1.5)
                o = cache[key] = 1 - hit / rays
            if s.thin: o = 0.5 + 0.5 * o
            ao.append(clamp(o * s.ao))
        return ao
