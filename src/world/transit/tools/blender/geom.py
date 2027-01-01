"""Modelling kernel for baked interiors.

Geometry is authored in station coordinates (x, y up, z). Every face carries a material and
either belongs to a lightmap chart or takes per-vertex light from the baked volume.
"""
import math
import random
from contextlib import contextmanager

import numpy as np


def V(*a):
    return np.array(a, dtype=np.float64)


def norm(v):
    l = np.linalg.norm(v)
    return v / l if l > 1e-12 else v


# ---------------------------------------------------------------- materials
# name: (srgb colour, pattern, roughness, metalness, emission, bake albedo scale)
# Patterns are drawn by the runtime shader (kit/baked/material.ts).
PLAIN, TERRAZZO, GRANITE, ALU, PERF, STEEL, FRIT, TREAD, VINYL, GLOW, FROST, GRILLE, STUDS, FRIT_HI, PAINT, DARKGLASS, RIB, SCREEN, LOUVRE, SATIN, WASH, SLATS, FINS, CELLS = range(24)
MATS = {}


def mat(name, c, p=PLAIN, r=0.5, m=0.0, e=0.0, bake=None, lit=1.0, gamma=1.0):
    """`bake`: albedo used in Cycles. `lit`: trim on the baked light this finish receives; cuts apply to lightmapped faces only. `gamma` deepens its gradients."""
    MATS[name] = dict(id=len(MATS), c=c, p=p, r=r, m=m, e=e, bake=bake, lit=lit, gamma=gamma)
    return name


def lin(c):
    return tuple(((v / 255) / 12.92) if v / 255 <= 0.04045 else (((v / 255) + 0.055) / 1.055) ** 2.4 for v in ((c >> 16) & 255, (c >> 8) & 255, c & 255))


class Chart:
    """A planar lightmap island in world space."""

    def __init__(self, o, u, v, density=1.0):
        self.o, self.u, self.v = o, norm(u), norm(v)
        self.n = np.cross(self.u, self.v)
        self.density = density
        self.tol = 0.9
        self.lo = np.array([1e9, 1e9])
        self.hi = np.array([-1e9, -1e9])
        self.rect = None  # x, y, scale in texels

    def proj(self, p):
        d = p - self.o
        return np.array([d @ self.u, d @ self.v])


class Mesh:
    def __init__(self):
        self.pos, self.nrm, self.mid, self.seed, self.vchart, self.bake = [], [], [], [], [], []
        self.tris = []
        self.charts = []
        self.cur = None
        self.cur_seed = 0.5
        self.stack = [(np.eye(3), np.zeros(3))]
        self.rng = random.Random(7)
        self.auto = 0.25  # faces larger than this get their own chart
        self.density = 1.0
        self.lights = []

    # ------------------------------------------------------------ frames
    @contextmanager
    def at(self, x=0, y=0, z=0, rot=0.0, R=None):
        R0, t0 = self.stack[-1]
        c, s = math.cos(rot), math.sin(rot)
        Rl = np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]]) if R is None else R
        self.stack.append((R0 @ Rl, t0 + R0 @ V(x, y, z)))
        try:
            yield self
        finally:
            self.stack.pop()

    def W(self, p):
        R, t = self.stack[-1]
        return R @ np.asarray(p, dtype=np.float64) + t

    def N(self, n):
        return self.stack[-1][0] @ np.asarray(n, dtype=np.float64)

    @contextmanager
    def chart(self, o, u, v, density=None, loose=False):
        """Faces emitted inside share one planar chart. `u` x `v` is its normal. `loose` also bakes steeply curved faces."""
        ch = Chart(self.W(o), self.N(u), self.N(v), density or self.density)
        ch.tol = 0.3 if loose else 0.9
        self.charts.append(ch)
        prev, self.cur = self.cur, ch
        try:
            yield ch
        finally:
            self.cur = prev

    @contextmanager
    def detail(self, auto=0.0, density=None):
        """Inside, faces below `auto` m2 take vertex light."""
        prev = (self.auto, self.density, self.cur)
        self.auto, self.cur = (auto if auto > 0 else 1e9), None
        if density:
            self.density = density
        try:
            yield
        finally:
            self.auto, self.density, self.cur = prev

    @contextmanager
    def vary(self):
        prev, self.cur_seed = self.cur_seed, self.rng.random()
        try:
            yield
        finally:
            self.cur_seed = prev

    # ------------------------------------------------------------ faces
    def face(self, m, pts, nrms=None, want=None):
        """Convex polygon. With `want`, winding is fixed so the face points that way."""
        P = [self.W(p) for p in pts]
        n = np.zeros(3)
        for i in range(len(P)):
            a, b = P[i], P[(i + 1) % len(P)]
            n += np.array([(a[1] - b[1]) * (a[2] + b[2]), (a[2] - b[2]) * (a[0] + b[0]), (a[0] - b[0]) * (a[1] + b[1])])
        area = np.linalg.norm(n) / 2
        if area < 1e-8:
            return
        n = n / (2 * area)
        Ns = [self.N(q) for q in nrms] if nrms is not None else [n] * len(P)
        if want is not None and n @ self.N(want) < 0:
            P.reverse()
            n = -n
            Ns = Ns[::-1] if nrms is not None else [n] * len(P)
        ch, bake = self.cur, True
        if ch is not None:
            bake = n @ ch.n > ch.tol
        elif area >= self.auto and MATS[m]['p'] != GLOW and max(np.ptp(np.array(P), axis=0)) < 30:
            e = norm(P[1] - P[0])
            c = Chart(P[0], e, np.cross(n, e), self.density)
            ext = np.ptp(np.array([c.proj(p) for p in P]), axis=0)
            if ext.min() > 0.12:
                ch = c
                self.charts.append(ch)
        if ch is not None:
            for p in P:
                q = ch.proj(p)
                ch.lo = np.minimum(ch.lo, q)
                ch.hi = np.maximum(ch.hi, q)
        i0 = len(self.pos)
        mid = MATS[m]['id']
        for p, q in zip(P, Ns):
            self.pos.append(p)
            self.nrm.append(q)
            self.mid.append(mid)
            self.seed.append(self.cur_seed)
            self.vchart.append(ch)
        for i in range(1, len(P) - 1):
            self.tris.append((i0, i0 + i, i0 + i + 1))
            self.bake.append(bake and ch is not None)

    def quad(self, m, a, b, c, d, want=None):
        self.face(m, [a, b, c, d], want=want)

    def hrect(self, m, x0, z0, x1, z1, y, up=True):
        self.quad(m, (x0, y, z0), (x1, y, z0), (x1, y, z1), (x0, y, z1), (0, 1 if up else -1, 0))

    def xrect(self, m, x, z0, z1, y0, y1, s):
        self.quad(m, (x, y0, z0), (x, y0, z1), (x, y1, z1), (x, y1, z0), (s, 0, 0))

    def zrect(self, m, z, x0, x1, y0, y1, s):
        self.quad(m, (x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z), (0, 0, s))

    # ------------------------------------------------------------ solids
    def box(self, m, x0, y0, z0, x1, y1, z1, b=0.0, skip=''):
        """Box with chamfered edges of width `b`. Chamfer normals are smoothed so edges catch light."""
        lo = np.minimum([x0, y0, z0], [x1, y1, z1]).astype(float)
        hi = np.maximum([x0, y0, z0], [x1, y1, z1]).astype(float)
        b = min(b, float((hi - lo).min()) / 2.5)
        has = lambda a, s: ('XYZ' if s > 0 else 'xyz')[a] not in skip
        ax = lambda a, s: np.eye(3)[a] * s

        def C(sg, a):
            p = np.where(np.array(sg) > 0, hi, lo).astype(float)
            if b > 0:
                for i in range(3):
                    if i != a and has(i, sg[i]):
                        p[i] -= sg[i] * b
            return p

        for a in range(3):
            i, j = (a + 1) % 3, (a + 2) % 3
            for s in (-1, 1):
                if not has(a, s):
                    continue
                pts = []
                for u, v in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                    sg = [0, 0, 0]
                    sg[a], sg[i], sg[j] = s, u, v
                    pts.append(C(sg, a))
                self.face(m, pts, want=ax(a, s))
        if b <= 0:
            return
        for a in range(3):
            i, j = (a + 1) % 3, (a + 2) % 3
            for si in (-1, 1):
                for sj in (-1, 1):
                    if not (has(i, si) and has(j, sj)):
                        continue
                    pts, ns = [], []
                    for t, k in ((-1, i), (1, i), (1, j), (-1, j)):
                        sg = [0, 0, 0]
                        sg[a], sg[i], sg[j] = t, si, sj
                        pts.append(C(sg, k))
                        ns.append(norm(ax(k, sg[k]) * 0.8 + ax(j if k == i else i, sj if k == i else si) * 0.35))
                    self.face(m, pts, ns, want=ax(i, si) + ax(j, sj))
        for sx in (-1, 1):
            for sy in (-1, 1):
                for sz in (-1, 1):
                    sg = (sx, sy, sz)
                    if all(has(a, sg[a]) for a in range(3)):
                        self.face(m, [C(sg, a) for a in range(3)], [norm(ax(a, sg[a]) + np.array(sg) * 0.3) for a in range(3)], want=V(*sg))

    def panel(self, m, o, u, v, w, h, gap=0.008, b=0.006, depth=0.02):
        """Cladding panel whose face lies in the plane o + u*w + v*h, facing u x v."""
        o, u, v = V(*o), V(*u), V(*v)
        n = np.cross(u, v)
        g = gap / 2
        b = min(b, w / 6, h / 6)

        def ring(inset, d):
            return [o + u * a + v * c - n * d for a, c in ((inset, inset), (w - inset, inset), (w - inset, h - inset), (inset, h - inset))]

        f, e, k = ring(g + b, 0), ring(g, b), ring(g, depth)
        with self.vary():
            self.face(m, f)
            out = [-v, u, v, -u]
            for i in range(4):
                j = (i + 1) % 4
                if b > 0:
                    self.face(m, [e[i], e[j], f[j], f[i]], [norm(n * 0.4 + out[i]), norm(n * 0.4 + out[i]), norm(n + out[i] * 0.25), norm(n + out[i] * 0.25)])
                if depth > b:
                    self.face(m, [k[i], k[j], e[j], e[i]])

    def panels(self, m, o, u, v, w, h, cw, chh, back='gap', gap=0.012, b=0.008, depth=0.02, density=None, skip=None, pick=None):
        """Grid of panels over a dark backing, sharing one chart."""
        o, u, v = V(*o), V(*u), V(*v)
        n = np.cross(u, v)
        nu, nv = max(1, round(w / cw)), max(1, round(h / chh))
        du, dv = w / nu, h / nv
        with self.chart(o, u, v, density):
            for i in range(nu):
                for j in range(nv):
                    c = o + u * (i * du) + v * (j * dv)
                    if skip and skip(c + u * du / 2 + v * dv / 2):
                        continue
                    mm = pick(c + u * du / 2 + v * dv / 2) if pick else m
                    self.panel(mm, c, u, v, du, dv, gap, b, depth)
        if back:
            with self.detail():
                q = o - n * depth - (u + v) * 0.03
                self.face(back, [q, q + u * (w + 0.06), q + u * (w + 0.06) + v * (h + 0.06), q + v * (h + 0.06)])

    def tube(self, m, pts, r, seg=8, caps=False, flat=1.0, side=None):
        """Swept tube along a polyline. `flat` squashes the section across `side`."""
        P = [np.asarray(p, float) for p in pts]
        P = [p for i, p in enumerate(P) if i == 0 or np.linalg.norm(p - P[i - 1]) > 1e-6]
        if len(P) < 2:
            return
        T = []
        for i in range(len(P)):
            a = norm(P[i] - P[i - 1]) if i > 0 else 0
            c = norm(P[i + 1] - P[i]) if i < len(P) - 1 else 0
            T.append(norm(a + c))
        ref = V(*side) if side is not None else (V(1, 0, 0) if abs(T[0][0]) < 0.9 else V(0, 1, 0))
        rings = []
        for i, (p, t) in enumerate(zip(P, T)):
            A = norm(ref - t * (ref @ t))
            ref = A
            B = np.cross(t, A)
            k = 1.0
            if 0 < i < len(P) - 1:
                k = 1 / max(0.6, norm(P[i + 1] - p) @ t)
            ring = []
            for s in range(seg):
                an = 2 * math.pi * (s + 0.5) / seg
                d = A * math.cos(an) * flat + B * math.sin(an)
                ring.append((p + d * r * k, norm(A * math.cos(an) / flat + B * math.sin(an))))
            rings.append(ring)
        with self.detail():
            for i in range(len(P) - 1):
                for s in range(seg):
                    s2 = (s + 1) % seg
                    q = [rings[i][s], rings[i][s2], rings[i + 1][s2], rings[i + 1][s]]
                    self.face(m, [a for a, _ in q], [c for _, c in q], want=q[0][1] + q[1][1])
            if caps:
                self.face(m, [a for a, _ in rings[0]], want=-T[0])
                self.face(m, [a for a, _ in rings[-1]], want=T[-1])

    def lathe(self, m, c, prof, seg=12, axis=(0, 1, 0)):
        """Revolve a (radius, height) profile about `axis`. Profile runs so the outside is on its right."""
        c, A = V(*c), norm(V(*axis))
        X = norm(np.cross(A, V(0, 0, 1) if abs(A[2]) < 0.9 else V(1, 0, 0)))
        Y = np.cross(A, X)
        D = [X * math.cos(2 * math.pi * s / seg) + Y * math.sin(2 * math.pi * s / seg) for s in range(seg + 1)]
        with self.detail():
            for (r0, h0), (r1, h1) in zip(prof, prof[1:]):
                dr, dh = r1 - r0, h1 - h0
                for s in range(seg):
                    d0, d1 = D[s], D[s + 1]
                    n0, n1 = norm(d0 * dh - A * dr), norm(d1 * dh - A * dr)
                    p = [c + d0 * r0 + A * h0, c + d1 * r0 + A * h0, c + d1 * r1 + A * h1, c + d0 * r1 + A * h1]
                    ns = [n0, n1, n1, n0]
                    if r0 == 0:
                        p, ns = p[1:], ns[1:]
                    elif r1 == 0:
                        p, ns = p[:3], ns[:3]
                    self.face(m, p, ns, want=n0 + n1)

    def disc(self, m, c, r, n=(0, -1, 0), seg=12):
        c, n = V(*c), norm(V(*n))
        X = norm(np.cross(n, V(0, 0, 1) if abs(n[2]) < 0.9 else V(1, 0, 0)))
        Y = np.cross(n, X)
        with self.detail():
            self.face(m, [c + (X * math.cos(2 * math.pi * s / seg) + Y * math.sin(2 * math.pi * s / seg)) * r for s in range(seg)], want=n)

    def extrude(self, m, prof, a, b, smooth=False, caps=False, closed=False, flip=False):
        """Sweep a 2D profile. `prof` points are 3D offsets; the sweep runs from a to b."""
        a, b = V(*a), V(*b)
        Q = [V(*p) for p in prof]
        if closed:
            Q.append(Q[0])
        d = b - a
        fn = [norm(np.cross(Q[i + 1] - Q[i], d)) * (-1 if flip else 1) for i in range(len(Q) - 1)]
        for i in range(len(Q) - 1):
            p0, p1 = Q[i], Q[i + 1]
            pts = [a + p0, a + p1, b + p1, b + p0]
            if smooth:
                n0 = norm(fn[i] + fn[i - 1]) if i > 0 else fn[i]
                n1 = norm(fn[i] + fn[i + 1]) if i < len(fn) - 1 else fn[i]
                self.face(m, pts, [n0, n1, n1, n0], want=fn[i])
            else:
                self.face(m, pts, want=fn[i])
        if caps:
            self.face(m, [a + q for q in Q[:len(prof)]], want=-d)
            self.face(m, [b + q for q in Q[:len(prof)]], want=d)

    def sweep(self, m, prof, path, x=0.0, flip=False):
        """Sweep an (x, y) profile along a path of (z, y) points, keeping the profile upright."""
        for (z0, y0), (z1, y1) in zip(path, path[1:]):
            for (a0, b0), (a1, b1) in zip(prof, prof[1:]):
                # outward normal for a profile running clockwise when seen from +z
                want = V(-(b1 - b0), a1 - a0, 0) * (-1 if flip else 1)
                self.quad(m, (x + a0, y0 + b0, z0), (x + a1, y0 + b1, z0), (x + a1, y1 + b1, z1), (x + a0, y1 + b0, z1), want)

    # ------------------------------------------------------------ lights
    def light(self, kind, p, power, size=0.2, color=(1.0, 0.95, 0.88), d=(0, -1, 0), size2=None, spread=None, along=None, group='main'):
        if along is not None and size > 8:  # long strips sample poorly as one lamp
            n = math.ceil(size / 7)
            ax = norm(V(*along))
            for i in range(n):
                self.light(kind, V(*p) + ax * size * ((i + 0.5) / n - 0.5), power / n, size / n, color, d, size2, spread, along, group)
            return
        self.lights.append(dict(kind=kind, p=self.W(p).tolist(), d=self.N(d).tolist(), power=power, size=size, size2=size2 or size,
                                color=color, spread=spread, along=self.N(along).tolist() if along is not None else None, group=group))


def fillet(pts, r, n=4):
    """Round the corners of a polyline."""
    P = [np.asarray(p, float) for p in pts]
    out = [P[0]]
    for i in range(1, len(P) - 1):
        a, b, c = P[i - 1], P[i], P[i + 1]
        la, lc = np.linalg.norm(a - b), np.linalg.norm(c - b)
        k = min(r, la / 2, lc / 2)
        p, q = b + (a - b) / la * k, b + (c - b) / lc * k
        for j in range(n + 1):
            t = j / n
            out.append((1 - t) ** 2 * p + 2 * t * (1 - t) * b + t * t * q)
    out.append(P[-1])
    return out


def slab_rects(x0, z0, x1, z1, holes):
    hs = [h for h in holes if h[0] < x1 and h[2] > x0 and h[1] < z1 and h[3] > z0]
    xs = sorted({x0, x1, *[min(max(h[i], x0), x1) for h in hs for i in (0, 2)]})
    zs = sorted({z0, z1, *[min(max(h[i], z0), z1) for h in hs for i in (1, 3)]})
    out = []
    for c, d in zip(zs, zs[1:]):
        start = None
        for i in range(len(xs)):
            solid = False
            if i < len(xs) - 1:
                cx, cz = (xs[i] + xs[i + 1]) / 2, (c + d) / 2
                solid = not any(h[0] < cx < h[2] and h[1] < cz < h[3] for h in hs)
            if solid and start is None:
                start = xs[i]
            if not solid and start is not None:
                out.append((start, c, xs[i], d))
                start = None
    return out


def clip_rect(r, holes):
    return slab_rects(*r, holes)
