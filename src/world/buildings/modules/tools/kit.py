"""Modelling kit for baked facade modules, adapted from the whole-building `baked` pipeline. Pure numpy; `scene.py` turns the result into Blender objects.

Axes are Blender's: x east, y north, z up, metres, z = 0 at ground level.

Every call emits into the full-detail model (`hi`) and the game model (`lo`) at once:
  - by default both get the same surface; the game copy is baked directly and the material's bevel rounds its edges
  - inside `with k.only('hi')` geometry exists in the full model alone (it still lights and shades the bake)
  - inside `with k.only('lo')` geometry exists in the game model alone
  - inside `with k.relief(out, depth)` geometry is full-detail source; `with k.hull()` marks the game faces it is projected onto
  - `k.sheet()` holds jointed relief as geometry near the camera; the far mesh is one face over the same texels
  - `k.distant()` adds a far-only face that takes a projection of the near geometry
"""
import math, random
from contextlib import contextmanager
import numpy as np

I4 = np.eye(4)


def norm(v):
    v = np.asarray(v, float); n = np.linalg.norm(v, axis=-1, keepdims=True)
    return v / np.maximum(n, 1e-12)


def srgb(c):
    """'#rrggbb' or 0..1 sRGB triple to linear."""
    if isinstance(c, str): c = [int(c[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    c = np.asarray(c, float)
    return tuple(np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4))


class Mat:
    """A surface. `kind` picks the node graph in scene.py; `tex` is a CC0 scan id."""
    def __init__(self, name, color='#cccccc', rough=.7, metal=0., tex=None, size=2., con=1., bump=1., bevel=0.,
                 wear=0., emit=None, glow=0., glass=0., indoor=0., dens=1., kind='std', image=None, clear=None, day=0., **kw):
        self.name, self.color, self.rough, self.metal = name, srgb(color), rough, metal
        self.tex, self.size, self.con, self.bump, self.bevel, self.wear = tex, size, con, bump, bevel, wear
        self.emit = srgb(emit) if emit is not None else (0., 0., 0.); self.glow = glow
        self.glass, self.indoor, self.dens, self.kind, self.image, self.clear, self.day = glass, indoor, dens, kind, image, clear, day
        self.kw = kw


class Chart:
    __slots__ = ('w', 'h', 'dens', 'parts', 'mat', 'group', 'x', 'y', 'pw', 'ph', 'rot', 'tint', 'own', 'mod', 'tints')

    def __init__(self, w, h, dens, mat, group, tint):
        self.w, self.h, self.dens, self.mat, self.group, self.tint = max(w, 1e-3), max(h, 1e-3), dens, mat, group, tint
        self.parts = []  # (lod mask, P, N, UV metres, T, TUV)
        self.own = 1     # parts[:own] are baked; later ones reuse their texels
        self.tints = None  # per-vertex tint of parts[0]


# box faces: outward axis, sign, u axis, v axis (u x v = outward)
BOX = {'+x': (0, 1, 1, 2), '-x': (0, -1, 1, 2), '+y': (1, 1, 0, 2), '-y': (1, -1, 0, 2), '+z': (2, 1, 0, 1), '-z': (2, -1, 0, 1)}
QUAD_T = np.array([[0, 1, 2], [0, 2, 3]])


class Kit:
    def __init__(self, seed=1):
        self.rng = random.Random(seed)
        self.M = I4.copy()
        self.mats = {}
        self.hi = {}       # (group, mat) -> list of (P, N, T, TUV, C)
        self.charts = []
        self.clear = []    # (lod mask, P, N, T, mat)
        self.inst = []     # (model, matrix, group)
        self.lights = []
        self.groups = {0: None}
        self.mode, self.group, self.lods, self.dens, self.tint = 'both', 0, 3, 1., (1., 1., 1.)
        self.mat = None
        self.shadow = []
        self.share, self.shared = None, {}
        self.mod, self.ghost, self.ctx = None, False, []  # module being built; context geometry that only shades
        self.late = []     # thin game-only parts that borrow texels of an existing chart

    # ---------- state ----------
    def material(self, name, *a, **kw):
        m = Mat(name, *a, **kw); self.mats[name] = m; return m

    def use(self, m):
        self.mat = self.mats[m] if isinstance(m, str) else m; return self

    @contextmanager
    def _set(self, **kw):
        old = {k: getattr(self, k) for k in kw}
        for k, v in kw.items(): setattr(self, k, v)
        try: yield self
        finally:
            for k, v in old.items(): setattr(self, k, v)

    def only(self, mode): return self._set(mode=mode)
    def context(self): return self._set(ghost=True)
    def lod(self, mask): return self._set(lods=mask)          # 1 = LOD0, 2 = LOD1, 3 = both, 4 = LOD2
    def density(self, d): return self._set(dens=self.dens * d)
    def tinted(self, t): return self._set(tint=tuple(t) if not np.isscalar(t) else (t, t, t))
    def reuse(self, key='all'):
        """Inside, small repeated parts of one material and shape share the texels of the first. `key` separates lighting zones."""
        return self._set(share=key)
    def using(self, m): return self._set(mat=self.mats[m] if isinstance(m, str) else m)

    def _group(self, out, depth, kind):
        key = (round(out, 3), round(depth, 3), kind)
        for g, v in self.groups.items():
            if v == key: return g
        g = len(self.groups); self.groups[g] = key; return g

    def relief(self, out=.1, depth=.3, kind='surface'):
        """Source geometry for projection. `out`: how far in front of the hull rays start; `depth`: how far behind it they reach.
        kind 'view' bakes what is seen through the hull (interiors behind glazing)."""
        return self._set(mode='hi', group=self._group(out, depth, kind))

    def distant(self, out=.1, depth=.3):
        """Far-only faces inside take a projection of whatever near geometry lies around them."""
        return self._set(mode='lo', group=self._group(out, depth, 'far'), lods=2, share=None)

    def hull(self): return self._set(mode='lo')

    # ---------- frames ----------
    @contextmanager
    def frame(self, M):
        with self._set(M=self.M @ np.asarray(M, float)): yield self

    def at(self, x=0, y=0, z=0, rot=0, s=1, rx=0, ry=0):
        a, b, c = map(math.radians, (rot, rx, ry))
        Rz = np.array([[math.cos(a), -math.sin(a), 0], [math.sin(a), math.cos(a), 0], [0, 0, 1]])
        Rx = np.array([[1, 0, 0], [0, math.cos(b), -math.sin(b)], [0, math.sin(b), math.cos(b)]])
        Ry = np.array([[math.cos(c), 0, math.sin(c)], [0, 1, 0], [-math.sin(c), 0, math.cos(c)]])
        S = np.diag(np.broadcast_to(np.asarray(s, float), 3))
        M = np.eye(4); M[:3, :3] = Rz @ Ry @ Rx @ S; M[:3, 3] = (x, y, z)
        return self.frame(M)

    def wall(self, a, b, z=0):
        """Facade frame from a to b (left to right seen from outside): x along, y up, z outward."""
        a, b = np.asarray(a, float), np.asarray(b, float); t = norm(b - a)
        M = np.eye(4); M[:3, 0] = (t[0], t[1], 0); M[:3, 1] = (0, 0, 1); M[:3, 2] = (t[1], -t[0], 0); M[:3, 3] = (a[0], a[1], z)
        return self.frame(M)

    def W(self, p):
        p = np.asarray(p, float); return p @ self.M[:3, :3].T + self.M[:3, 3]

    def D(self, n):
        return norm(np.asarray(n, float) @ np.linalg.inv(self.M[:3, :3]))

    # ---------- emission ----------
    def _hi(self, P, N, T, TUV):
        C = np.tile(np.asarray(self.tint, np.float32), (len(P), 1))
        self.hi.setdefault((self.group, self.mat.name), []).append((P, N, T, TUV, C))

    def emit(self, P, T, UV, size, N=None, TUV=None, coarse=None, dens=1.):
        """One chart. P (n,3) local, T (m,3), UV (n,2) metres inside `size`. `coarse` = (P, T, UV, N) for LOD1."""
        m = self.mat
        if self.group < 0 or (self.mode == 'lo' and not self.lods): return
        P = self.W(P); T = np.asarray(T, np.int32).reshape(-1, 3); UV = np.asarray(UV, float)
        if not len(T): return
        if N is None: P, N, T, UV, TUV = flat(P, T, UV, TUV)
        else: N = self.D(N)
        if np.linalg.det(self.M[:3, :3]) < 0: T = T[:, ::-1]
        TUV = UV if TUV is None else np.asarray(TUV, float)
        if m.clear is not None:
            if self.mode != 'hi' and not self.ghost: self.clear.append((self.lods, P, N, T, m, self.mod))
            if self.mode != 'lo': self._hi(P, N, T, TUV)
            return
        if self.ghost:
            self.hi.setdefault((0, m.name), []).append((P, N, T, TUV, np.ones((len(P), 3), np.float32)))
            if self.mode != 'hi': self.ctx.append((P, N, T, TUV, m.name))
            return
        if self.mode != 'lo': self._hi(P, N, T, TUV)
        if self.mode == 'hi': return
        if self.share is not None and not self.group:
            key = (self.mod, self.share, m.name, len(T), round(float(N[0][2]) * 1.5) if not m.kw.get('alpha') else 0)
            c = self.shared.get(key)
            if c is not None:
                c.parts.append((self.lods, P, N, UV / np.maximum(size, 1e-3) * (c.w, c.h), T, TUV)); return c
        else: key = None
        c = Chart(size[0], size[1], self.dens * m.dens * dens, m, self.group, self.tint)
        if key is not None: self.shared[key] = c; coarse = None
        if coarse is not None and self.lods == 3:
            c.parts.append((1, P, N, UV, T, TUV))
            cP, cT, cUV, cN = coarse; cP = self.W(cP); cT = np.asarray(cT, np.int32).reshape(-1, 3); cUV = np.asarray(cUV, float)
            if cN is None: cP, cN, cT, cUV, _ = flat(cP, cT, cUV, None)
            else: cN = self.D(cN)
            c.parts.append((2, cP, cN, cUV, cT, cUV))
        else: c.parts.append((self.lods, P, N, UV, T, TUV))
        c.own = len(c.parts); c.mod = self.mod
        self.charts.append(c)
        return c

    # ---------- primitives ----------
    def quad(self, a, b, c, d, dens=1., tuv=None):
        """Counter-clockwise seen from the front: bottom-left, bottom-right, top-right, top-left."""
        P = np.array([a, b, c, d], float); w = np.linalg.norm(P[1] - P[0]); h = np.linalg.norm(P[3] - P[0])
        w = max(w, np.linalg.norm(P[2] - P[3])); h = max(h, np.linalg.norm(P[2] - P[1]))
        return self.emit(P, QUAD_T, [(0, 0), (w, 0), (w, h), (0, h)], (w, h), TUV=tuv, dens=dens)

    def rect(self, x0, y0, x1, y1, z=0, back=False, dens=1., fit=False):
        """Rectangle in the local xy plane facing +z."""
        tuv = [(0, 0), (1, 0), (1, 1), (0, 1)] if fit else None
        if back: return self.quad((x1, y0, z), (x0, y0, z), (x0, y1, z), (x1, y1, z), dens, tuv)
        return self.quad((x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z), dens, tuv)

    def poly(self, pts, dens=1.):
        """Convex planar polygon, counter-clockwise."""
        P = np.asarray(pts, float); n = norm(np.cross(P[1] - P[0], P[2] - P[0]))
        u = norm(P[1] - P[0]); v = np.cross(n, u); UV = np.stack([P @ u, P @ v], 1); UV -= UV.min(0)
        T = [(0, i, i + 1) for i in range(1, len(P) - 1)]
        return self.emit(P, T, UV, UV.max(0), dens=dens)

    def box(self, x0, y0, z0, x1, y1, z1, skip='', dens=1., bev=0.):
        """Axis-aligned box. `skip` lists omitted faces, e.g. '-z -y'. `bev` chamfers it in the full model."""
        lo, hi = np.minimum([x0, y0, z0], [x1, y1, z1]).astype(float), np.maximum([x0, y0, z0], [x1, y1, z1]).astype(float)
        e = hi - lo
        if e.min() < -1e-9: return
        sk = skip.split()
        if bev > 0 and self.mode != 'lo':
            P, T = chamfer(lo, hi, min(bev, e.min() * .3))
            with self.only('hi'): self.emit(P, T, P[:, :2] + P[:, 2:], (1, 1))
            if self.mode == 'hi': return
            with self.only('lo'): return self.box(*lo, *hi, skip=skip, dens=dens)
        faces = []
        for f, (ax, sg, ua, va) in BOX.items():
            if f in sk: continue
            w, h = e[ua], e[va]
            if w < 1e-5 or h < 1e-5: continue
            P = np.zeros((4, 3)); P[:, ax] = hi[ax] if sg > 0 else lo[ax]
            flip = np.cross(np.eye(3)[ua], np.eye(3)[va])[ax] * sg < 0
            us = (hi[ua], lo[ua]) if flip else (lo[ua], hi[ua])
            P[:, ua] = (us[0], us[1], us[1], us[0]); P[:, va] = (lo[va], lo[va], hi[va], hi[va])
            if w > h and min(e) < .6: P, w, h = P[[1, 2, 3, 0]], h, w
            faces.append((P, w, h))
        if min(e) >= .6 or len(faces) < 2 or self.mat.image:
            for P, w, h in faces: self.emit(P, QUAD_T, [(0, 0), (w, 0), (w, h), (0, h)], (w, h), dens=dens)
            return
        # slender members: all faces side by side in one chart
        P, UV, T, x = [], [], [], 0.
        for i, (q, w, h) in enumerate(faces): P.append(q); UV += [(x, 0), (x + w, 0), (x + w, h), (x, h)]; T.append(QUAD_T + 4 * i); x += w
        self.emit(np.concatenate(P), np.concatenate(T), UV, (x, max(f[2] for f in faces)), dens=dens)

    def cbox(self, x, y, z, w, d, h, **kw):
        """Box centred on x, y and standing on z."""
        self.box(x - w / 2, y - d / 2, z, x + w / 2, y + d / 2, z + h, **kw)

    def grid(self, G, close=False, smooth=True, coarse=None, dens=1., flip=False):
        """Surface through G[i][j]; front side where i x j points. One chart."""
        def build(G):
            G = np.asarray(G, float)
            if close: G = np.concatenate([G, G[:, :1]], 1)
            if flip: G = G[:, ::-1]
            r, c = G.shape[:2]
            du = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(G, axis=1), axis=2).mean(0))])
            dv = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(G, axis=0), axis=2).mean(1))])
            UV = np.stack(np.meshgrid(du, dv), -1).reshape(-1, 2)
            i, j = np.meshgrid(np.arange(r - 1), np.arange(c - 1), indexing='ij'); a = (i * c + j).ravel()
            T = np.concatenate([np.stack([a, a + 1, a + c + 1], 1), np.stack([a, a + c + 1, a + c], 1)])
            P = G.reshape(-1, 3); N = None
            if smooth:
                N = vnormals(P, T)
                if close:
                    N = N.reshape(r, c, 3); s = norm(N[:, 0] + N[:, -1]); N[:, 0] = N[:, -1] = s; N = N.reshape(-1, 3)
            return P, T, UV, N, (du[-1], dv[-1])
        P, T, UV, N, size = build(G); co = None
        if coarse is not None:
            cP, cT, cUV, cN, cs = build(coarse); co = (cP, cT, cUV * (np.array(size) / np.maximum(cs, 1e-6)), cN)
        return self.emit(P, T, UV, size, N, coarse=co, dens=dens)

    def lathe(self, prof, n=16, x=0, y=0, z=0, n1=None, a0=0, a1=360, smooth=True, dens=1.):
        """Revolve [(r, z), ...] bottom to top around local z."""
        full = abs(a1 - a0) >= 360
        def G(n):
            A = np.radians(np.linspace(a0, a1, n + 1))[:n if full else n + 1]
            return [[(x + r * math.cos(a), y + r * math.sin(a), z + h) for a in A] for r, h in prof]
        return self.grid(G(n), close=full, smooth=smooth, coarse=G(n1) if n1 else None, dens=dens)

    def cyl(self, x, y, r, z0, z1, n=12, r1=None, cap=True, n1=None, bottom=False, dens=1.):
        r1 = r if r1 is None else r1
        self.lathe([(r, z0), (r1, z1)], n, x, y, n1=n1, dens=dens)
        ring = lambda r, z: [(x + r * math.cos(a), y + r * math.sin(a), z) for a in np.linspace(0, 2 * math.pi, n, endpoint=False)]
        if cap and r1 > 0: self.poly(ring(r1, z1), dens)
        if bottom: self.poly(ring(r, z0)[::-1], dens)

    def tube(self, pts, r, n=6, r1=None, dens=1., cap=False, smooth=True):
        pts = np.asarray(pts, float); k = len(pts); r1 = r if r1 is None else r1
        t = norm(np.gradient(pts, axis=0)); ref = np.array([0, 0, 1.]) if abs(t[0][2]) < .9 else np.array([1., 0, 0])
        u = norm(np.cross(t[0], ref)); G = []
        for i in range(k):
            u = norm(u - t[i] * (u @ t[i])); v = np.cross(t[i], u); rr = r + (r1 - r) * i / max(k - 1, 1)
            G.append([pts[i] + rr * (math.cos(a) * u + math.sin(a) * v) for a in np.linspace(0, 2 * math.pi, n, endpoint=False)])
        self.grid(G, close=True, smooth=smooth, dens=dens)
        if cap: self.poly(G[-1], dens); self.poly(G[0][::-1], dens)

    def beam(self, a, b, w, h=None, up=(0, 0, 1), skip='', dens=1.):
        """Rectangular member from a to b."""
        a, b = np.asarray(a, float), np.asarray(b, float); h = w if h is None else h
        t = b - a; L = np.linalg.norm(t); t = t / L; up = np.asarray(up, float)
        if abs(t @ up) > .98: up = np.array([1., 0, 0])
        s = norm(np.cross(t, up)); u = np.cross(s, t)
        M = np.eye(4); M[:3, 0], M[:3, 1], M[:3, 2], M[:3, 3] = t, -s, u, a
        with self.frame(M): self.box(0, -w / 2, -h / 2, L, w / 2, h / 2, skip, dens)

    def extrude(self, prof, z0, z1, caps=True, smooth=False, dens=1.):
        """Prism of a counter-clockwise convex outline in xy, from z0 to z1."""
        prof = np.asarray(prof, float); A = [(x, y, z0) for x, y in prof]; B = [(x, y, z1) for x, y in prof]
        if smooth: self.grid([A, B], close=True, dens=dens)
        else:
            for i in range(len(A)): j = (i + 1) % len(A); self.quad(A[i], A[j], B[j], B[i], dens)
        if caps: self.poly(B, dens); self.poly(A[::-1], dens)

    def blob(self, c, rx, ry, rz, n=8, m=5, jitter=0., dens=1.):
        G = []
        for i in range(m + 1):
            p = -math.pi / 2 + math.pi * (i + .02 * (1 if i == 0 else -1 if i == m else 0)) / m
            G.append([(c[0] + rx * math.cos(p) * math.cos(a) * (1 + self.rng.uniform(-jitter, jitter)),
                       c[1] + ry * math.cos(p) * math.sin(a), c[2] + rz * math.sin(p)) for a in np.linspace(0, 2 * math.pi, n, endpoint=False)])
        return self.grid(G, close=True, dens=dens)

    def panel(self, x0, y0, x1, y1, holes=(), z=0, dens=1.):
        """Wall in xy facing +z with rectangular holes (x0, y0, x1, y1), as one chart."""
        xs = sorted({x0, x1, *[h[i] for h in holes for i in (0, 2)]}); ys = sorted({y0, y1, *[h[i] for h in holes for i in (1, 3)]})
        P, T = [], []
        for j in range(len(ys) - 1):
            i = 0
            solid = lambda i: not any(h[0] <= (xs[i] + xs[i + 1]) / 2 <= h[2] and h[1] <= (ys[j] + ys[j + 1]) / 2 <= h[3] for h in holes)
            while i < len(xs) - 1:
                if not solid(i): i += 1; continue
                e = i
                while e + 1 < len(xs) - 1 and solid(e + 1): e += 1
                o = len(P); P += [(xs[i], ys[j], z), (xs[e + 1], ys[j], z), (xs[e + 1], ys[j + 1], z), (xs[i], ys[j + 1], z)]; T += [(o, o + 1, o + 2), (o, o + 2, o + 3)]
                i = e + 1
        P = np.array(P, float)
        return self.emit(P, T, P[:, :2] - (x0, y0), (x1 - x0, y1 - y0), dens=dens)

    def sheet(self, faces, x0, y0, x1, y1, far=None, dens=1.):
        """Relief in one chart, mapped along local z. `faces` = [(quad, tint)]. `far` = quads that reuse its texels in the far mesh."""
        if self.ghost or self.mode == 'hi':
            for q, t in faces:
                with self.tinted(t): self.quad(*q)
            return
        if not faces: return
        P = np.array([p for q, _ in faces for p in q], float); T = np.concatenate([QUAD_T + 4 * i for i in range(len(faces))])
        C = np.repeat(np.array([np.broadcast_to(np.asarray(t, float), 3) for _, t in faces], np.float32), 4, 0)
        with self._set(share=None, lods=1 if far is not None else self.lods):
            c = self.emit(P, T, P[:, :2] - (x0, y0), (x1 - x0, y1 - y0), dens=dens)
        c.tints = C if len(c.parts[0][1]) == len(P) else C[T.ravel()]
        if far:
            F = np.array([p for q in far for p in q], float); FT = np.concatenate([QUAD_T + 4 * i for i in range(len(far))])
            fP, fN, fT, fUV, _ = flat(self.W(F), FT, F[:, :2] - (x0, y0), None)
            c.parts.append((2, fP, fN, fUV, fT, fUV))
        return c

    def reveal(self, x0, y0, x1, y1, z0, z1, skip='', dens=1.):
        """Inward faces of an opening between depths z0 (inner) and z1 (outer)."""
        sk = skip.split()
        if 'b' not in sk: self.quad((x0, y0, z1), (x1, y0, z1), (x1, y0, z0), (x0, y0, z0), dens)
        if 't' not in sk: self.quad((x0, y1, z0), (x1, y1, z0), (x1, y1, z1), (x0, y1, z1), dens)
        if 'l' not in sk: self.quad((x0, y0, z1), (x0, y0, z0), (x0, y1, z0), (x0, y1, z1), dens)
        if 'r' not in sk: self.quad((x1, y0, z0), (x1, y0, z1), (x1, y1, z1), (x1, y1, z0), dens)

    # ---------- props and lights ----------
    def prop(self, model, x=0, y=0, z=0, rot=0, s=1., M=None):
        """Instance of a CC0 model in the full-detail scene. Models stand on z and face -y."""
        with self.at(x, y, z, rot, s):
            self.inst.append((model, self.M.copy() if M is None else self.M @ M, self.group))

    def fprop(self, model, x, y, z, rot=0, s=1.):
        """`prop` inside a facade frame (y up, facing outward)."""
        with self.frame(np.array([[1, 0, 0, x], [0, 0, 1, y], [0, -1, 0, z], [0, 0, 0, 1.]])): self.prop(model, rot=rot, s=s)

    def light(self, p, power, color='#ffd2a0', kind='POINT', to=None, cone=60, size=.05, blend=.5, spill=None, dims=None):
        """Night fixture. `power` in Cycles watts. `spill` = (intensity, range) adds a runtime light for the surroundings."""
        P = self.W(p); d = None if to is None else norm(self.W(to) - P)
        self.lights.append(dict(p=P, d=d, power=power, color=srgb(color), hex=color, kind=kind, cone=cone, size=size, blend=blend, spill=spill, dims=dims,
                                x=norm(self.M[:3, 0])))

    def caster(self, x0, y0, z0, x1, y1, z1):
        c = np.array([(x, y, z) for z in (z0, z1) for x, y in ((x0, y0), (x1, y0), (x1, y1), (x0, y1))], float)
        self.shadow.append((self.W(c), np.array([(0, 2, 1), (0, 3, 2), (4, 5, 6), (4, 6, 7)] + [t for i in range(4) for t in ((i, (i + 1) % 4, (i + 1) % 4 + 4), (i, (i + 1) % 4 + 4, i + 4))])))

    def attach_late(self):
        """Gives `late` parts the texels of a shared chart of the same material."""
        for m, mask, P, T in self.late:
            c = next((c for c in self.shared.values() if c.mat.name == m and len(c.parts) > c.own), None)
            if c is None: continue
            P, N, T, UV, _ = flat(P, T, np.tile([c.w / 2, c.h / 2], (len(P), 1)), None)
            c.parts.append((mask, P, N, UV, T, UV))
        self.late = []

    def tris(self, mask=1):
        return sum(len(p[4]) for c in self.charts for p in c.parts if p[0] & mask) + sum(len(c[3]) for c in self.clear if c[0] & mask)


def vnormals(P, T):
    f = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]); N = np.zeros_like(P)
    for i in range(3): np.add.at(N, T[:, i], f)
    return norm(N)


def flat(P, T, UV, TUV):
    f = norm(np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]))
    if len(T) <= 2 or np.abs(f - f[0]).max() < 1e-3: return P, np.tile(f[0], (len(P), 1)), T, UV, TUV
    i = T.ravel()
    return P[i], np.repeat(f, 3, 0), np.arange(len(i), dtype=np.int32).reshape(-1, 3), UV[i], None if TUV is None else np.asarray(TUV)[i]


def chamfer(lo, hi, b):
    """Box with chamfered edges."""
    c, e = (lo + hi) / 2, (hi - lo) / 2; P, T = [], []
    def pt(s, ax):  # corner s on the face of axis ax
        q = np.array(s, float) * (e - b); q[ax] = s[ax] * e[ax]; return c + q
    def add(ps):
        ps = np.array(ps); n = np.cross(ps[1] - ps[0], ps[2] - ps[0])
        if n @ (ps.mean(0) - c) < 0: ps = ps[::-1]
        o = len(P); P.extend(ps); T.extend((o, o + i, o + i + 1) for i in range(1, len(ps) - 1))
    S = (-1, 1)
    for ax in range(3):
        u, v = (ax + 1) % 3, (ax + 2) % 3
        for s in S:
            q = []
            for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                k = [0, 0, 0]; k[ax], k[u], k[v] = s, i, j; q.append(pt(k, ax))
            add(q)
        for i in S:
            for j in S:
                k0 = [0, 0, 0]; k0[u], k0[v], k0[ax] = i, j, -1; k1 = list(k0); k1[ax] = 1
                add([pt(k0, u), pt(k1, u), pt(k1, v), pt(k0, v)])
    for i in S:
        for j in S:
            for k in S: add([pt((i, j, k), a) for a in range(3)])
    return np.array(P), np.array(T)


def pack(charts, size, pad=4, minpx=2):
    """Shelf-pack charts into a square atlas, choosing the largest texel density that fits. Returns px per metre."""
    area = sum(c.w * c.h * c.dens ** 2 for c in charts)
    def dims(c, s):
        w, h = max(minpx, round(c.w * c.dens * s)), max(minpx, round(c.h * c.dens * s))
        return (h, w, True) if h > w else (w, h, False)
    def place(s):
        items = sorted(((dims(c, s), c) for c in charts), key=lambda q: -q[0][1])
        x = y = row = 0; out = []
        # skyline-free shelves with a side column for leftovers
        shelves = []
        for (w, h, r), c in items:
            W, H = w + 2 * pad, h + 2 * pad
            if W > size: return None
            for sh in shelves[-6:]:
                if sh[2] + W <= size and H <= sh[1]: px, py = sh[2], sh[0]; sh[2] += W; break
            else:
                if y + H > size: return None
                shelves.append([y, H, W]); px, py = 0, y; y += H
            out.append((c, px + pad, py + pad, w, h, r))
        return out
    lo, hi = 1., math.sqrt(size * size / area) * 1.05; best = None
    for _ in range(14):
        s = (lo + hi) / 2; r = place(s)
        if r: lo, best = s, r
        else: hi = s
    for c, x, y, w, h, r in best: c.x, c.y, c.pw, c.ph, c.rot = x, y, w, h, r
    return lo


def atlas_uv(c, UV, size):
    q = np.clip(UV / (c.w, c.h), 0, 1)
    if c.rot: q = np.stack([q[:, 1], 1 - q[:, 0]], 1)
    return (np.array([c.x, c.y]) + q * (c.pw, c.ph)) / size
