"""Relief baker: detailed facade height fields baked into one atlas and three light meshes
in the format read by src/world/buildings/hero/baked/runtime.ts."""
import json, math, os, struct, subprocess, zlib, hashlib, shutil
from concurrent.futures import ThreadPoolExecutor
import numpy as np
import mapbox_earcut as earcut
from PIL import Image, ImageDraw
from scipy import ndimage

ALL, NEAR, MID, FAR, L01, L12, L02 = 7, 1, 2, 4, 3, 6, 5
LIGHT_MAX = 6.0
GROUND = 4.0


def col(c):
    """sRGB hex to linear rgb."""
    if not isinstance(c, str): return np.asarray(c, np.float32)
    v = np.array([int(c[i:i + 2], 16) / 255 for i in (1, 3, 5)], np.float32)
    return np.where(v <= .04045, v / 12.92, ((v + .055) / 1.055) ** 2.4).astype(np.float32)


def to_srgb(a):
    a = np.clip(a, 0, 1)
    return np.where(a <= .0031308, a * 12.92, 1.055 * a ** (1 / 2.4) - .055)


def hash2(i, j, s=0.):
    return np.modf(np.abs(np.sin(i * 127.1 + j * 311.7 + s * 74.7) * 43758.5453))[0].astype(np.float32)


def noise(shape, scale, seed=0):
    """Smooth value noise in -1..1; scale in texels."""
    r = np.random.default_rng(seed)
    sy, sx = (scale, scale) if np.isscalar(scale) else scale
    g = r.standard_normal((max(2, int(shape[0] / sy) + 3), max(2, int(shape[1] / sx) + 3))).astype(np.float32)
    z = ndimage.zoom(g, (sy, sx), order=3)[:shape[0], :shape[1]]
    if z.shape != tuple(shape): z = np.pad(z, ((0, shape[0] - z.shape[0]), (0, shape[1] - z.shape[1])), mode='edge')
    return np.clip(z * .6, -1, 1)


def unit(v):
    v = np.asarray(v, float); return v / max(np.linalg.norm(v), 1e-9)


class Chart:
    """One rectangle of the atlas. u runs right and v up, in metres."""

    def __init__(self, w, h, ppm, base='#808080', rough=.8, glass=.12, metal=0., roof=False, seed=0, reach=2.5, cavity=.45, texels=None):
        self.w, self.h = float(w), float(h)
        self.W, self.Hh = texels or (max(4, int(round(w * ppm))), max(4, int(round(h * ppm))))
        self.sx, self.sy = self.w / self.W, self.h / self.Hh
        self.X, self.Y = np.meshgrid(((np.arange(self.W) + .5) * self.sx).astype(np.float32), ((self.Hh - np.arange(self.Hh) - .5) * self.sy).astype(np.float32))
        sh = (self.Hh, self.W)
        self.H = np.zeros(sh, np.float32)
        self.A = np.empty(sh + (3,), np.float32); self.A[:] = col(base)
        self.R = np.full(sh, rough, np.float32)
        self.E = np.zeros(sh + (3,), np.float32)
        self.I = np.zeros(sh + (3,), np.float32)
        self.G = np.zeros(sh, bool)
        self.aux = (metal, glass, 0., 0.)
        self.roof, self.seed, self.reach, self.cavity = roof, seed, reach, cavity
        self.macro = None  # callable (X, Y) -> (P, N) for cluster occlusion
        self.gain_ao = 1.
        self.bump = 1.
        self.fill = 0.
        self.deep = 0.  # how far glazed texels are held in shade
        self.cell = 0  # texels per grid cell, kept on the mip grid

    def box(self, u0, v0, u1, v1): return (self.X >= u0) & (self.X < u1) & (self.Y >= v0) & (self.Y < v1)

    def put(self, m, c=None, h=None, r=None, e=None, g=None):
        if c is not None:
            c = col(c) if isinstance(c, str) or not hasattr(c, 'ndim') or c.ndim < 3 else c
            self.A[m] = c[m] if c.ndim == 3 else c
            if g is None and r is not None: self.G[m] = False
        if h is not None: self.H[m] = h[m] if np.ndim(h) == 2 else h
        if r is not None: self.R[m] = r[m] if np.ndim(r) == 2 else r
        if e is not None:
            e = np.asarray(e, np.float32); self.E[m] = e[m] if e.ndim == 3 else e
        elif c is not None: self.E[m] = 0
        if g is not None: self.G[m] = g
        return m

    def glass(self, m, c, h=0., e=None, r=.12): return self.put(m, c, h, r, e, True)

    def vary(self, amt, scale, seed=0, m=None):
        sc = (scale[0] / self.sy, scale[1] / self.sx) if isinstance(scale, tuple) else max(1., scale / self.sx)
        n = 1 + amt * noise(self.H.shape, sc, self.seed * 31 + seed)
        if m is not None: n = np.where(m, n, 1)
        self.A *= n[..., None]

    def light(self, c, k):
        k = np.asarray(k, np.float32)
        self.I += (k[..., None] if k.ndim == 2 else k) * np.asarray(c, np.float32)


def horizon(H, px, reach, roof):
    """Ambient occlusion and sky openness of a height field."""
    dirs = [(math.cos(a), math.sin(a)) for a in np.arange(8) * math.pi / 4]
    n = max(2, int(reach / px)); steps = sorted({max(1, int(round(s))) for s in np.geomspace(1, n, 9)})
    pad = steps[-1] + 1
    P = np.pad(H, pad, mode='edge'); hh, ww = H.shape
    ao = np.zeros_like(H); sky = np.zeros_like(H); ws = 0
    for dx, dy in dirs:
        mx = np.zeros_like(H)
        for s in steps:
            ox, oy = int(round(dx * s)), int(round(-dy * s)); d = math.hypot(ox, oy) * px
            q = P[pad + oy:pad + oy + hh, pad + ox:pad + ox + ww]
            np.maximum(mx, (q - H) / d, out=mx)
        vis = 1 - mx / np.sqrt(1 + mx * mx)
        ao += vis / 8
        w = 1. if roof else max(0., dy * .8 + .35)
        sky += vis * w; ws += w
    return ao, sky / ws


class Site:
    """Coarse height field of the cluster and its neighbours for large-scale sky visibility."""

    def __init__(self, x0, z0, x1, z1, cell=2.):
        self.x0, self.z0, self.c = x0, z0, cell
        self.W, self.D = int((x1 - x0) / cell), int((z1 - z0) / cell)
        self.top = np.zeros((self.D, self.W), np.float32)

    def add(self, ring, h):
        im = Image.new('L', (self.W, self.D)); ImageDraw.Draw(im).polygon([((x - self.x0) / self.c, (z - self.z0) / self.c) for x, z in ring], fill=1)
        m = np.asarray(im, bool); self.top[m] = np.maximum(self.top[m], h)

    def at(self, x, z):
        i = np.clip(((x - self.x0) / self.c).astype(int), 0, self.W - 1); j = np.clip(((z - self.z0) / self.c).astype(int), 0, self.D - 1)
        return self.top[j, i]

    def openness(self, P, N):
        x, y, z = P[..., 0] + N[..., 0] * 3, P[..., 1], P[..., 2] + N[..., 2] * 3
        acc = np.zeros_like(y); ws = np.zeros_like(y)
        for a in np.arange(12) * math.pi / 6:
            dx, dz = math.cos(a), math.sin(a)
            w = np.clip(N[..., 0] * dx + N[..., 2] * dz + N[..., 1] * 1.0, 0, 1) + 1e-3
            mx = np.zeros_like(y)
            for d in (3, 6, 10, 16, 24, 36, 52, 75, 110, 160):
                np.maximum(mx, (self.at(x + dx * d, z + dz * d) - y) / d, out=mx)
            acc += w * (1 - mx / np.sqrt(1 + mx * mx)); ws += w
        return acc / ws


class Scene:
    def __init__(self):
        self.charts, self.parts, self.sw = [], [], {}

    def chart(self, *a, **k):
        k.setdefault('seed', len(self.charts) + 1)
        c = Chart(*a, **k); self.charts.append(c); return c

    def add(self, c, P, UV, T, mask=ALL, N=None, aux=None):
        P = np.asarray(P, float); UV = np.asarray(UV, float); T = np.asarray(T, int).reshape(-1, 3)
        if not len(T): return
        if N is None:
            n = np.zeros_like(P); fn = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
            for k in range(3): np.add.at(n, T[:, k], fn)
            N = n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)
        self.parts.append((c, mask, P, np.asarray(N, float), UV, T, aux or c.aux))

    def quad(self, c, P, UV, mask=ALL, aux=None, out=None, N=None):
        """Four corners, counter-clockwise seen from the front unless `out` gives the facing."""
        P = np.asarray(P, float); UV = np.asarray(UV, float)
        n = np.cross(P[2] - P[0], P[3] - P[1])
        if np.linalg.norm(n) < 1e-8: return
        n = unit(n); T = [[0, 1, 2], [0, 2, 3]]
        if out is not None and np.dot(n, out) < 0: n = -n; T = [[0, 2, 1], [0, 3, 2]]
        self.add(c, P, UV, T, mask, np.tile(n, (4, 1)) if N is None else N, aux)

    def poly(self, c, pts2, to3, out, mask=ALL, aux=None, uv=None):
        q = np.asarray(pts2, float)
        T = earcut.triangulate_float64(q, np.array([len(q)], np.uint32)).reshape(-1, 3).astype(int)
        if not len(T): return
        P = np.array([to3(*p) for p in q])
        fn = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]).sum(0)
        n = unit(fn)
        if np.dot(n, out) < 0: T = T[:, ::-1]; n = -n
        self.add(c, P, q if uv is None else uv, T, mask, np.tile(n, (len(P), 1)), aux)

    # ---- shared swatches: v runs from the shaded inner edge to the open outer edge
    def swatch(self, name, c=None, rough=.7, e=(0, 0, 0), metal=0., glass=0., inner=.55, var=.04, grad=None):
        if name in self.sw: return self.sw[name]
        s = self.chart(4, 4, 6, c, rough, glass=glass, metal=metal, cavity=0)
        s.vary(var, .8)
        s.E[:] = e
        if grad is not None: s.E *= (grad[0] + (grad[1] - grad[0]) * (s.Y / 4))[..., None]
        if glass: s.G[:] = True
        s.flat = inner; self.sw[name] = s; return s

    def sq(self, s, P, mask=ALL, out=None, flip=False):
        """Quad on a swatch; corners 0,1 are the inner edge."""
        a, b = (3.8, .2) if flip else (.2, 3.8)
        self.quad(s, P, [(.2, a), (3.8, a), (3.8, b), (.2, b)], mask, out=out)


class Face:
    """A planar wall. `at(u, v, d)` maps chart metres and outward depth to world."""

    def __init__(self, S, c, o, tu, tv, n=None):
        self.S, self.c = S, c
        self.o, self.tu, self.tv = (np.asarray(a, float) for a in (o, tu, tv))
        self.n = unit(np.cross(self.tu, self.tv)) if n is None else unit(n)
        if c.macro is None and not hasattr(c, 'flat'):
            c.macro = lambda X, Y: (self.o + X[..., None] * self.tu + Y[..., None] * self.tv, np.broadcast_to(self.n, X.shape + (3,)))

    @classmethod
    def wall(cls, S, c, a, b, y0=0.):
        """Vertical wall from a to b (x, z), left to right seen from outside."""
        t = unit([b[0] - a[0], 0, b[1] - a[1]])
        return cls(S, c, [a[0], y0, a[1]], t, [0, 1, 0])

    def at(self, u, v, d=0.): return self.o + self.tu * u + self.tv * v + self.n * d

    def rect(self, u0, v0, u1, v1, d=0., mask=ALL, uv=None, aux=None):
        if u1 - u0 < 1e-3 or v1 - v0 < 1e-3: return
        q = [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]
        self.S.quad(self.c, [self.at(u, v, d) for u, v in q], uv or q, mask, aux, out=self.n)

    def full(self, mask=ALL, d=0.): self.rect(0, 0, self.c.w, self.c.h, d, mask)

    def shape(self, pts, d=0., mask=ALL, aux=None): self.S.poly(self.c, pts, lambda u, v: self.at(u, v, d), self.n, mask, aux)

    def ledge(self, u0, v0, u1, v1, d0, d1, side, mask=NEAR, sides='tblr', front=True, top=None, bot=None, uv=None):
        """A box standing out of the wall; its front carries the baked texels."""
        A = self.at; S = self.S
        if front is True: self.rect(u0, v0, u1, v1, d1, mask, uv)
        elif front: S.sq(front, [A(u0, v0, d1), A(u1, v0, d1), A(u1, v1, d1), A(u0, v1, d1)], mask, self.n)
        if 't' in sides: S.sq(top or side, [A(u0, v1, d0), A(u1, v1, d0), A(u1, v1, d1), A(u0, v1, d1)], mask, self.tv)
        if 'b' in sides: S.sq(bot or side, [A(u0, v0, d0), A(u1, v0, d0), A(u1, v0, d1), A(u0, v0, d1)], mask, -self.tv)
        if 'l' in sides: S.sq(side, [A(u0, v0, d0), A(u0, v1, d0), A(u0, v1, d1), A(u0, v0, d1)], mask, -self.tu)
        if 'r' in sides: S.sq(side, [A(u1, v0, d0), A(u1, v1, d0), A(u1, v1, d1), A(u1, v0, d1)], mask, self.tu)


def area(r):
    r = np.asarray(r, float); return .5 * np.sum(r[:, 0] * np.roll(r[:, 1], -1) - np.roll(r[:, 0], -1) * r[:, 1])


def orient(r):
    """Ring ordered so that walking it keeps the outside on the right of travel in (x, z), i.e. left-to-right from outside."""
    r = [tuple(map(float, p)) for p in r]
    # outward normal of a wall a->b is cross(t, up) = (-t.z, t.x)
    return r if area(r) < 0 else r[::-1]


def inside(p, r):
    x, z = p; c = False
    for i in range(len(r)):
        (x0, z0), (x1, z1) = r[i], r[i - 1]
        if (z0 > z) != (z1 > z) and x < x0 + (z - z0) * (x1 - x0) / (z1 - z0): c = not c
    return c


def block(S, side, top, cx, y0, cz, hu, hv, h, ang=0., mask=L01, bottom=None):
    ca, sa = math.cos(ang), math.sin(ang)
    U, V = np.array([ca, 0, sa]) * hu, np.array([-sa, 0, ca]) * hv
    C = np.array([cx, y0, cz]); up = np.array([0, h, 0.])
    k = [C - U - V, C + U - V, C + U + V, C - U + V]
    for i in range(4):
        a, b = k[i], k[(i + 1) % 4]; S.sq(side, [a, b, b + up, a + up], mask, (a + b) / 2 - C)
    S.sq(top, [q + up for q in k], mask, up)
    if bottom is not None: S.sq(bottom, k, mask, -up)


def blob(S, s, cx, cy, cz, rx, ry, rz, mask=NEAR, n=6, seed=0):
    r = np.random.default_rng(seed); P, N, UV, T = [], [], [], []
    rings = [(-.3, .75), (.25, 1.), (.75, .65)]
    for j, (yy, rr) in enumerate(rings):
        for i in range(n):
            a = (i + j * .5) * 2 * math.pi / n; k = rr * r.uniform(.8, 1.15)
            d = np.array([math.cos(a) * k, yy, math.sin(a) * k])
            P.append([cx + d[0] * rx, cy + d[1] * ry, cz + d[2] * rz]); N.append(unit(d + [0, .4, 0])); UV.append((.3 + 3.4 * ((i % 2) * .5 + (i / n) * .5), .4 + j * 1.3))
    P.append([cx, cy + ry, cz]); N.append([0, 1, 0]); UV.append((2, 3.7))
    for j in range(2):
        for i in range(n):
            a, b, c, d = j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i
            T += [[a, c, b], [a, d, c]]
    for i in range(n): T.append([2 * n + i, 3 * n, 2 * n + (i + 1) % n])
    S.add(s, P, UV, T, mask, N)


# ------------------------------------------------------------------ baking and output

def bake_chart(c, site, tune):
    px = (c.sx + c.sy) / 2
    if hasattr(c, 'flat'):
        t = c.Y / c.h; ao = c.flat + (1 - c.flat) * t
        return c.A * (.75 + .25 * ao)[..., None], np.zeros(c.H.shape + (2,), np.float32), c.R, c.E * (.7 + .3 * t)[..., None], np.dstack([ao, .5 + .5 * ao, .25 * (1 - ao) + .08])
    ao, sky = horizon(c.H, px, c.reach, c.roof)
    ao = np.clip(1 - (1 - ao) * tune.get('ao', 1.25) * c.gain_ao, 0, 1)
    Hs = ndimage.gaussian_filter(c.H, .7)
    gy, gx = np.gradient(Hs, c.sy, c.sx)
    k = tune.get('bump', 1.) * c.bump
    n = np.dstack([-gx * k, gy * k, np.ones_like(gx)]); n /= np.linalg.norm(n, axis=2, keepdims=True)
    n = np.where(c.G[..., None] & (c.R[..., None] < .2), n * [.3, .3, 1], n); n /= np.linalg.norm(n, axis=2, keepdims=True)
    macro = np.ones_like(ao)
    if c.macro is not None and site is not None:
        st = max(1, int(4 / px)); X, Y = c.X[::st, ::st], c.Y[::st, ::st]
        P, N = c.macro(X.astype(float), Y.astype(float)); m = site.openness(P, N)
        macro = ndimage.zoom(m, (c.Hh / m.shape[0], c.W / m.shape[1]), order=1)[:c.Hh, :c.W]
        if macro.shape != ao.shape: macro = np.pad(macro, ((0, c.Hh - macro.shape[0]), (0, c.W - macro.shape[1])), mode='edge')
    cav = 1 - c.cavity * tune.get('cavity', 1.) * (1 - ao)
    cav = cav * (.82 + .18 * macro)
    alb = c.A * cav[..., None]
    # light spilling out of lit openings onto the reveals around them
    spill = np.dstack([ndimage.gaussian_filter(c.E[..., i], max(1., .9 / px)) for i in range(3)])
    light = c.E + c.A * (c.I * (.55 + .45 * ao)[..., None] + spill * tune.get('spill', .25) * (~c.G)[..., None])
    op = np.clip(sky * (.35 + .65 * macro), 0, 1)
    bounce = np.clip(.10 + .35 * (1 - macro) + .15 * (1 - ao) + c.fill * (.4 + .6 * ao), 0, 1)
    ao = np.where(c.G, .6 + .4 * ao, ao)
    if c.deep:
        ao, op, bounce = (np.where(c.G, q * (1 - c.deep), q) for q in (ao, op, bounce))
    return alb, n[..., :2], c.R, light, np.dstack([ao, op, bounce])


def pack(charts, size, pad=4):
    """Shelf packing; returns the scale applied."""
    def attempt(s):
        dims = [(c.W, c.Hh) if c.cell else (max(4, int(c.W * s)), max(4, int(c.Hh * s))) for c in charts]
        order = sorted(range(len(charts)), key=lambda i: -dims[i][1]); x = y = row = 0; pos = {}
        for i in order:
            g = charts[i].cell
            if not g: continue
            x = -(-(x + pad) // g) * g
            pos[i] = (x, g, *dims[i]); x += dims[i][0] + pad; row = max(row, g + dims[i][1] + pad)
        if row: x, y, row = 0, row, 0
        for i in order:
            if i in pos: continue
            w, h = dims[i][0] + 2 * pad, dims[i][1] + 2 * pad
            if w > size: return None
            if x + w > size: x = 0; y += row; row = 0
            if y + h > size: return None
            pos[i] = (x + pad, y + pad, *dims[i]); x += w; row = max(row, h)
        return pos
    lo, hi = .2, 1.
    best = attempt(1.); s = 1.
    if best is None:
        for _ in range(12):
            mid = (lo + hi) / 2; r = attempt(mid)
            if r: lo, best, s = mid, r, mid
            else: hi = mid
    for i, c in enumerate(charts): c.px, c.py, c.pw, c.ph = best[i]
    return s


def fit(a, w, h):
    if a.shape[1] == w and a.shape[0] == h: return a
    if a.ndim == 2: return np.asarray(Image.fromarray(a.astype(np.float32)).resize((w, h), Image.BOX))
    return np.dstack([fit(a[..., i], w, h) for i in range(a.shape[2])])


def pack_lod(P, N, U, A, I, shadow=None):
    lo, ext = P.min(0), np.maximum(P.max(0) - P.min(0), 1e-3)
    nv = len(P); v = np.zeros(nv, [('p', '<u2', 4), ('n', 'i1', 4), ('uv', '<u2', 2), ('a', 'u1', 4)])
    v['p'][:, :3] = np.round((P - lo) / ext * 65535); v['n'][:, :3] = np.round(N * 127)
    v['uv'] = np.round(np.clip(U, 0, 1) * 65535); v['a'] = np.round(np.clip(A, 0, 1) * 255)
    wide = nv > 65535; tail = I.astype('<u4' if wide else '<u2').tobytes(); tail += b'\0' * (-len(tail) % 4); sh = [0, 0]
    if shadow is not None:
        sp, si = shadow; sh = [len(sp), si.size]; tail += sp.astype('<f4').tobytes() + si.astype('<u4').tobytes()
    h = json.dumps(dict(nv=nv, counts=[int(I.size), 0, 0], lo=lo.tolist(), ext=ext.tolist(), wide=wide, shadow=sh)).encode()
    h += b' ' * (-len(h) % 4)
    return zlib.compress(b'BAKE' + struct.pack('<I', len(h)) + h + v.tobytes() + tail, 9)


def lod_arrays(S, mask, size, origin):
    P, N, U, A, I = [], [], [], [], []; o = 0
    for c, m, p, n, uv, t, aux in S.parts:
        if not m & mask: continue
        q = np.clip(uv / (c.w, c.h), 0, 1)
        U.append(np.stack([(c.px + q[:, 0] * c.pw) / size, (c.py + (1 - q[:, 1]) * c.ph) / size], 1))
        P.append(p); N.append(n); A.append(np.tile(aux, (len(p), 1))); I.append(t + o); o += len(p)
    return np.concatenate(P) - origin, np.concatenate(N), np.concatenate(U), np.concatenate(A), np.concatenate(I)


def write(S, site, repo, work, out, name, replaces, tune=None, gains=None, size=2048, fast=False, env=None):
    tune = tune or {}
    used = {id(p[0]) for p in S.parts}; S.charts = [c for c in S.charts if id(c) in used]
    s = pack(S.charts, size); print(f'[bake] {len(S.charts)} charts, scale {s:.2f}')
    alb = np.full((size, size, 3), .3, np.float32); srf = np.zeros((size, size, 3), np.float32); srf[:] = (.5, .5, .8)
    lit = np.zeros((size, size, 3), np.float32); amb = np.zeros((size, size, 3), np.float32); amb[:] = (1, 1, .1)
    with ThreadPoolExecutor(6) as ex: res = list(ex.map(lambda c: bake_chart(c, site, tune), S.charts))
    for c, (a, n, r, l, m) in zip(S.charts, res):
        sf = np.dstack([n * .5 + .5, r])
        for dst, src in ((alb, a), (srf, sf), (lit, l), (amb, m)):
            f = np.pad(fit(src, c.pw, c.ph), ((4, 4), (4, 4), (0, 0)), mode='edge')
            dst[c.py - 4:c.py + c.ph + 4, c.px - 4:c.px + c.pw + 4] = f
    k = LIGHT_MAX * .5
    lit = np.where(lit > k, k + k * (1 - np.exp(-(lit - k) / k)), lit)
    enc = lambda a: (np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)
    maps = {'albedo': enc(to_srgb(alb)), 'surface': enc(srf), 'light': enc(np.sqrt(lit / LIGHT_MAX)), 'ambient': enc(fit(amb, size // 2, size // 2))}
    if env is not None: maps['env'] = enc(np.sqrt(env / 4.))
    shutil.rmtree(work, ignore_errors=True); os.makedirs(work + '/src'); os.makedirs(work + '/pack'); os.makedirs(out, exist_ok=True)
    def put(stem, ext, data):
        f = f'{stem}-{hashlib.sha1(data).hexdigest()[:8]}.{ext}'; open(f'{work}/pack/{f}', 'wb').write(data); return f'local/{name}/{f}'
    def conv(key):
        png = f'{work}/src/{key}.png'; Image.fromarray(maps[key]).save(png, compress_level=1)
        if fast: return key, put(key, 'png', open(png, 'rb').read())
        o = f'{work}/src/{key}.ktx2'
        subprocess.run(['node', 'scripts/assets/texture.mjs', png, o, '--to=ktx2', f'--kind={"color" if key == "albedo" else "linear"}', '--codec=bc'], cwd=repo, check=True, capture_output=True)
        return key, put(key, 'ktx2', open(o, 'rb').read())
    with ThreadPoolExecutor(5) as ex: tex = dict(ex.map(conv, maps))
    tb = sum(os.path.getsize(f'{work}/pack/{f.split("/")[-1]}') for f in tex.values())
    allp = np.concatenate([p[2] for p in S.parts]) + [0, GROUND, 0]; mn, mx = allp.min(0), allp.max(0)
    origin = np.array([round((mn[0] + mx[0]) / 2), 0, round((mn[2] + mx[2]) / 2)], float)
    off = origin - [0, GROUND, 0]
    far = lod_arrays(S, FAR, size, origin - [0, GROUND, 0])
    lods = []
    for i, mask in enumerate((NEAR, MID, FAR)):
        arr = lod_arrays(S, mask, size, off)
        data = pack_lod(*arr, shadow=(far[0] + origin, far[4]) if i == 0 else None)
        lods.append(dict(file=put(f'lod{i}', 'bin', data), tris=int(arr[4].size // 3), bytes=len(data)))
    e = dict(id=name, site=name, replaces=replaces, min=mn.round(2).tolist(), max=mx.round(2).tolist(), ground=GROUND, lods=lods, lights=[],
             baked=dict(maps=tex, origin=origin.tolist(), lightMax=LIGHT_MAX, bytes=tb, **(gains or {})))
    json.dump(e, open(f'{work}/pack/entry.json', 'w'))
    subprocess.run(['node', 'scripts/assets/pack.mjs', 'create', f'{work}/pack', f'{out}/cluster.pack.bin', '--mode=whole'], cwd=repo, check=True, capture_output=True)
    print(f'[bake] tris {[l["tris"] for l in lods]}, mesh KB {[l["bytes"] // 1024 for l in lods]}, textures {tb / 1e6:.1f} MB')
    return e


class Strip(Face):
    """A run of wall segments sharing one chart, unrolled along u."""

    def __init__(self, S, c, pts, y0=0.):
        self.S, self.c, self.y0 = S, c, y0
        self.p = np.asarray(pts, float)
        d = np.diff(self.p, axis=0); self.len = np.linalg.norm(d, axis=1); self.t = d / self.len[:, None]
        self.s = np.concatenate([[0], np.cumsum(self.len)]); self.L = self.s[-1]
        self.nn = np.stack([-self.t[:, 1], self.t[:, 0]], 1); self.tv = np.array([0, 1., 0])
        if c.macro is None: c.macro = self._macro

    def _macro(self, X, Y):
        k = np.clip(np.searchsorted(self.s, X, 'right') - 1, 0, len(self.len) - 1)
        q = self.p[k] + self.t[k] * (X - self.s[k])[..., None]; n = self.nn[k]
        return np.dstack([q[..., 0], Y + self.y0, q[..., 1]]), np.dstack([n[..., 0], np.zeros_like(Y), n[..., 1]])

    def seg(self, u): return int(np.clip(np.searchsorted(self.s, u, 'right') - 1, 0, len(self.len) - 1))

    def at(self, u, v, d=0., k=None):
        k = self.seg(u) if k is None else k
        q = self.p[k] + self.t[k] * (u - self.s[k]) + self.nn[k] * d
        return np.array([q[0], v + self.y0, q[1]])

    def n3(self, k): return np.array([self.nn[k, 0], 0, self.nn[k, 1]])
    def t3(self, k): return np.array([self.t[k, 0], 0, self.t[k, 1]])

    def spans(self, u0, u1):
        for k in range(len(self.len)):
            a, b = max(u0, self.s[k]), min(u1, self.s[k + 1])
            if b - a > 1e-3: yield k, a, b

    def rect(self, u0, v0, u1, v1, d=0., mask=ALL, uv=None, aux=None):
        if v1 - v0 < 1e-3: return
        for k, a, b in self.spans(u0, u1):
            q = [(a, v0), (b, v0), (b, v1), (a, v1)]
            self.S.quad(self.c, [self.at(u, v, d, k) for u, v in q], q, mask, aux, out=self.n3(k))

    def full(self, mask=ALL, d=0.): self.rect(0, 0, self.L, self.c.h, d, mask)

    def ledge(self, u0, v0, u1, v1, d0, d1, side, mask=NEAR, sides='tblr', front=True, top=None, bot=None, uv=None):
        A, S = self.at, self.S; sp = list(self.spans(u0, u1))
        if not sp or v1 - v0 < 1e-3: return
        for k, a, b in sp:
            if front is True: self.rect(a, v0, b, v1, d1, mask)
            elif front: S.sq(front, [A(a, v0, d1, k), A(b, v0, d1, k), A(b, v1, d1, k), A(a, v1, d1, k)], mask, self.n3(k))
            if 't' in sides: S.sq(top or side, [A(a, v1, d0, k), A(b, v1, d0, k), A(b, v1, d1, k), A(a, v1, d1, k)], mask, self.tv)
            if 'b' in sides: S.sq(bot or side, [A(a, v0, d0, k), A(b, v0, d0, k), A(b, v0, d1, k), A(a, v0, d1, k)], mask, -self.tv)
        k, a, _ = sp[0]
        if 'l' in sides: S.sq(side, [A(a, v0, d0, k), A(a, v1, d0, k), A(a, v1, d1, k), A(a, v0, d1, k)], mask, -self.t3(k))
        k, _, b = sp[-1]
        if 'r' in sides: S.sq(side, [A(b, v0, d0, k), A(b, v1, d0, k), A(b, v1, d1, k), A(b, v0, d1, k)], mask, self.t3(k))


class Roof:
    """A roof chart in a rotated plan frame."""

    def __init__(self, S, ring, y, ppm, ang=0., base='#8e8a82', **k):
        self.S, self.y, self.ring = S, y, ring
        self.U = np.array([math.cos(ang), math.sin(ang)]); self.V = np.array([self.U[1], -self.U[0]])
        q = np.asarray(ring, float); a, b = q @ self.U, q @ self.V
        self.a0, self.b0 = a.min() - .5, b.min() - .5
        self.c = S.chart(a.max() - self.a0 + .5, b.max() - self.b0 + .5, ppm, base, .9, roof=True, reach=k.pop('reach', 5), **k)
        c = self.c
        self.wx = (c.X + self.a0) * self.U[0] + (c.Y + self.b0) * self.V[0]
        self.wz = (c.X + self.a0) * self.U[1] + (c.Y + self.b0) * self.V[1]
        c.macro = lambda X, Y: (np.dstack([(X + self.a0) * self.U[0] + (Y + self.b0) * self.V[0], np.full_like(X, y + .5), (X + self.a0) * self.U[1] + (Y + self.b0) * self.V[1]]), np.broadcast_to([0, 1., 0], X.shape + (3,)))
        im = Image.new('L', (c.W, c.Hh)); ImageDraw.Draw(im).polygon([(u / c.sx, c.Hh - v / c.sy) for u, v in map(self.uv, ring)], fill=1)
        self.m = np.asarray(im, bool)
        self.edge = ndimage.distance_transform_edt(self.m) * c.sx

    def uv(self, p): p = np.asarray(p, float); return (float(p @ self.U - self.a0), float(p @ self.V - self.b0))
    def xz(self, u, v): return tuple((u + self.a0) * self.U + (v + self.b0) * self.V)
    def rot(self, a):
        """World angle to chart angle."""
        return -(a - math.atan2(self.U[1], self.U[0]))

    def build(self, mask=ALL):
        q = [self.uv(p) for p in self.ring]
        self.S.poly(self.c, q, lambda u, v: (lambda x, z: (x, self.y, z))(*self.xz(u, v)), [0, 1, 0], mask)


def parapet(S, ring, y, h, sw, mask=L01, th=.4):
    r = orient(ring)
    for i in range(len(r)):
        a, b = np.array(r[i]), np.array(r[(i + 1) % len(r)]); t = b - a; L = np.linalg.norm(t)
        if L < .5: continue
        t /= L; n = np.array([-t[1], t[0]]); N = [n[0], 0, n[1]]
        P = lambda q, yy, d=0: (q[0] - n[0] * d, yy, q[1] - n[1] * d)
        S.sq(sw, [P(a, y), P(b, y), P(b, y + h), P(a, y + h)], mask, N)
        S.sq(sw, [P(a, y, th), P(b, y, th), P(b, y + h, th), P(a, y + h, th)], mask, [-n[0], 0, -n[1]])
        S.sq(sw, [P(a, y + h), P(b, y + h), P(b, y + h, th), P(a, y + h, th)], mask & NEAR, [0, 1, 0])
