"""Geometry, texture and preview kit for the `traced` method. Writes a manifest that traced/bake.ts loads.

Geometry is authored in facade frames (u right, v up, w outward) inside the site frame.
"""
import ctypes, hashlib, json, math, os, struct, subprocess, tempfile
from contextlib import contextmanager
import numpy as np
import cv2
from PIL import Image, ImageDraw, ImageFont
from shapely.geometry import Polygon, box as sbox
from shapely.geometry.polygon import orient
from shapely import constrained_delaunay_triangles
from solve import Frame, Cam, look, to_lin, to_srgb, hexof

A3 = lambda *a: np.array(a, float)


def unit(v):
    v = np.asarray(v, float); return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)


def rgb(c):
    """Linear RGB from '#rrggbb' or an sRGB 0..255 triple."""
    if isinstance(c, str): c = [int(c[i:i + 2], 16) for i in (1, 3, 5)]
    return to_lin(np.array(c, np.float32) / 255.)


# ---------------- textures ----------------
_rng = np.random.default_rng(11)


def noise(h, w, cell, seed=None, wrap=False, cellx=None):
    """Smooth value noise in 0..1 with features about `cell` pixels across."""
    r = np.random.default_rng(seed) if seed is not None else _rng
    gh, gw = max(1, round(h / cell)), max(1, round(w / (cellx or cell)))
    g = r.random((gh, gw)).astype(np.float32)
    if wrap:
        g = np.tile(g, (3, 3)); o = cv2.resize(g, (w * 3, h * 3), interpolation=cv2.INTER_CUBIC)[h:2 * h, w:2 * w]
    else: o = cv2.resize(g, (w, h), interpolation=cv2.INTER_CUBIC)
    return np.clip(o, 0, 1)


def fbm(h, w, cell, octaves=4, wrap=False, cellx=None, seed=None):
    o, a, t = np.zeros((h, w), np.float32), 1., 0.
    for i in range(octaves):
        o += a * noise(h, w, max(1.5, cell / 2 ** i), None if seed is None else seed + i, wrap, None if cellx is None else max(1.5, cellx / 2 ** i)); t += a; a *= .5
    return o / t


def blur(a, s, wrap=False):
    if s <= 0: return a
    if wrap:
        p = int(s * 3) + 1; b = np.pad(a, ((p, p), (p, p)) + ((0, 0),) * (a.ndim - 2), mode='wrap'); return cv2.GaussianBlur(b, (0, 0), s)[p:-p, p:-p]
    return cv2.GaussianBlur(a, (0, 0), s)


FONTS = {'serif': ['Times New Roman Bold.ttf', 'DejaVuSerif-Bold.ttf'], 'book': ['Georgia.ttf', 'DejaVuSerif.ttf'], 'sans': ['Arial Bold.ttf', 'DejaVuSans-Bold.ttf'],
         'light': ['Arial.ttf', 'DejaVuSans.ttf'], 'cond': ['DIN Condensed Bold.ttf', 'DejaVuSansCondensed-Bold.ttf'], 'script': ['Bradley Hand Bold.ttf', 'DejaVuSans-Oblique.ttf'],
         'hand': ['Chalkboard.ttc', 'DejaVuSans.ttf'], 'italic': ['Georgia Italic.ttf', 'DejaVuSerif-Italic.ttf']}
_fc = {}


def font(kind, px):
    k = (kind, int(px))
    if k not in _fc:
        for n in FONTS.get(kind, [kind]):
            for d in ['/System/Library/Fonts/Supplemental/', '/usr/share/fonts/truetype/dejavu/', '']:
                try: _fc[k] = ImageFont.truetype(d + n, max(4, int(px))); break
                except OSError: pass
            if k in _fc: break
        else: _fc[k] = ImageFont.load_default(max(4, int(px)))
    return _fc[k]


class Tex:
    """A PBR canvas in metres. x right, y up from (x0, y0). Channels: alb (linear), hgt (m), ao, rough, b."""
    def __init__(self, w, h, ppm, col='#808080', rough=.8, x0=0., y0=0., wrap=False, b=0.):
        self.w, self.h, self.ppm, self.x0, self.y0, self.wrap = w, h, ppm, x0, y0, wrap
        self.W, self.H = max(4, round(w * ppm)), max(4, round(h * ppm))
        self.alb = np.empty((self.H, self.W, 3), np.float32); self.alb[:] = rgb(col) if isinstance(col, (str, tuple)) else col
        self.hgt = np.zeros((self.H, self.W), np.float32); self.ao = np.ones((self.H, self.W), np.float32)
        self.rough = np.full((self.H, self.W), rough, np.float32); self.b = np.full((self.H, self.W), b, np.float32)
        self.X, self.Y = np.meshgrid(x0 + (np.arange(self.W, dtype=np.float32) + .5) / self.W * w, y0 + h - (np.arange(self.H, dtype=np.float32) + .5) / self.H * h)
        self.rect = None

    def px(self, x, y): return ((x - self.x0) / self.w * self.W, (1 - (y - self.y0) / self.h) * self.H)

    def mask(self, draw, ss=2):
        """Antialiased mask from draw(pen)."""
        im = Image.new('L', (self.W * ss, self.H * ss), 0); draw(Pen(self, ImageDraw.Draw(im), ss))
        return np.asarray(im.resize((self.W, self.H), Image.BOX), np.float32) / 255.

    def rmask(self, x0, y0, x1, y1):
        e = self.w / self.W
        return (np.clip((np.minimum(self.X - x0, x1 - self.X)) / e + .5, 0, 1) * np.clip((np.minimum(self.Y - y0, y1 - self.Y)) / e + .5, 0, 1)).astype(np.float32)

    def paint(self, m, col=None, rough=None, hgt=None, b=None, ao=None, k=1.):
        m = m * k if k != 1 else m
        if col is not None:
            c = rgb(col) if isinstance(col, (str, tuple)) else np.asarray(col, np.float32); self.alb += (c - self.alb) * m[..., None]
        for n, v in (('rough', rough), ('hgt', hgt), ('b', b), ('ao', ao)):
            if v is not None: a = getattr(self, n); a += (v - a) * m

    def vary(self, amp=.06, cell=.5, m=None):
        n = (fbm(self.H, self.W, cell * self.ppm, 4, self.wrap) - .5) * 2 * amp
        if m is not None: n = n * m
        self.alb *= (1 + n)[..., None]; return n

    def cavity(self, r=.02, k=1.):
        """Occlusion from the height field."""
        d = np.maximum(blur(self.hgt, r * self.ppm, self.wrap) - self.hgt, 0); self.ao *= np.clip(1 - d / r * .6 * k, .25, 1)

    def normals(self, k=1.):
        h = self.hgt * k * self.ppm
        if self.wrap: gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / 2; gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / 2
        else: gy, gx = np.gradient(h)
        n = unit(np.stack([-gx, gy, np.ones_like(h)], -1)); return n.astype(np.float32)

    def uv(self, x, y):
        r = self.rect; return np.stack([r[0] + (np.asarray(x) - self.x0) / self.w * (r[2] - r[0]), r[1] + (np.asarray(y) - self.y0) / self.h * (r[3] - r[1])], -1)


class Pen:
    def __init__(self, t, d, ss): self.t, self.d, self.ss = t, d, ss
    def p(self, x, y): a, b = self.t.px(x, y); return (a * self.ss, b * self.ss)
    def s(self, m): return max(1, round(m * self.t.ppm * self.ss))
    def rect(self, x0, y0, x1, y1, f=255): self.d.rectangle([self.p(x0, y1), self.p(x1, y0)], fill=f)
    def poly(self, pts, f=255): self.d.polygon([self.p(*q) for q in pts], fill=f)
    def line(self, pts, w=.01, f=255): self.d.line([self.p(*q) for q in pts], fill=f, width=self.s(w), joint='curve')
    def ell(self, x, y, rx, ry=None, f=255, w=None):
        ry = rx if ry is None else ry; bb = [self.p(x - rx, y + ry), self.p(x + rx, y - ry)]
        if w: self.d.ellipse(bb, outline=f, width=self.s(w))
        else: self.d.ellipse(bb, fill=f)
    def arc(self, x, y, rx, ry, a0, a1, w=.01, f=255):
        self.line([(x + rx * math.cos(a), y + ry * math.sin(a)) for a in np.linspace(math.radians(a0), math.radians(a1), 32)], w, f)
    def text(self, x, y, s, size, kind='sans', f=255, maxw=None, track=0.):
        """Centred text; `size` is cap height in metres."""
        px = size * self.t.ppm * self.ss * 1.38; F = font(kind, px)
        wid = lambda F, px: sum(F.getlength(c) for c in s) + track * px * (len(s) - 1) if track else F.getlength(s)
        L = wid(F, px)
        if maxw and L > maxw * self.t.ppm * self.ss: px *= maxw * self.t.ppm * self.ss / L; F = font(kind, px); L = wid(F, px)
        X, Y = self.p(x, y - size / 2 if L else y); X -= L / 2
        if maxw: Y = self.p(x, y)[1] + px / 1.38 / 2
        if not track: self.d.text((X, Y), s, font=F, fill=f, anchor='ls'); return
        for c in s: self.d.text((X, Y), c, font=F, fill=f, anchor='ls'); X += F.getlength(c) + track * px


def pack(texs, size=2048, pad=8):
    """Pack textures into a square atlas and return (albedo sRGB, normal, orm) uint8 RGB."""
    order = sorted(texs, key=lambda t: -t.H); place = []
    # bottom-left skyline packing
    sky = np.zeros(size, int)
    for t in order:
        w, h = t.W + 2 * pad, t.H + 2 * pad
        if w > size: raise SystemExit(f'texture {t.W}x{t.H} wider than atlas')
        top = np.lib.stride_tricks.sliding_window_view(sky, w).max(1); x = int(top.argmin()); y = int(top[x])
        if y + h > size: raise SystemExit(f'atlas overflow at {t.W}x{t.H}; used {sum((q.W + 16) * (q.H + 16) for q in texs) / size ** 2:.2f}')
        sky[x:x + w] = y + h; place.append((t, x + pad, y + pad))
    A = np.full((size, size, 3), 128, np.uint8); N = np.zeros((size, size, 3), np.uint8); N[:] = (128, 128, 255); O = np.zeros((size, size, 3), np.uint8); O[:] = (255, 200, 0)
    for t, X, Y in place:
        mode = 'wrap' if t.wrap else 'edge'
        orm = np.stack([t.ao, t.rough, t.b], -1)
        for dst, src in ((A, to_srgb(t.alb)), (N, t.normals() * .5 + .5), (O, orm)):
            q = (np.clip(src, 0, 1) * 255 + .5).astype(np.uint8)
            dst[Y - pad:Y + t.H + pad, X - pad:X + t.W + pad] = np.pad(q, ((pad, pad), (pad, pad), (0, 0)), mode=mode)
        t.rect = [X / size, 1 - (Y + t.H) / size, (X + t.W) / size, 1 - Y / size]
    return A, N, O


# ---------------- geometry ----------------
class Surf:
    def __init__(self, tex=None, mode='fit', mat='paint', tint=None, **k):
        """mode: 'fit' (0..1 UVs stretched over tex), 'tile' (metre UVs), 'sheet' (UVs in tex metres), None for plain."""
        self.tex, self.mode, self.mat, self.tint, self.k = tex, mode, mat, tint, k
        self.col = None

    def spec(self):
        k = dict(self.k); s = {'mat': self.mat}
        for n in ('metal', 'glow', 'glowColor', 'indoor', 'rough', 'ao', 'frost', 'detail', 'wear'):
            if n in k: s[n] = k.pop(n)
        if self.tint: s['tint'] = self.tint
        if self.tex is None: return s
        if self.mode == 'tile': k['rect'] = self.tex.rect; k['tile'] = [self.tex.w, self.tex.h]
        s['traced'] = k; s.setdefault('glowColor', '#ffffff'); return s

    def avg(self):
        c = self.tex.alb.reshape(-1, 3).mean(0) if self.tex is not None else rgb(self.tint or '#808080')
        return c * rgb(self.tint) if self.tex is not None and self.tint else c


class Group:
    def __init__(self): self.P, self.N, self.U, self.I, self.n = [], [], [], [], 0


class Mesh:
    def __init__(self, lod=0):
        self.lod = lod; self.G = {}; self.wins = []; self.lights = []; self.M = np.eye(4); self.stack = []; self.s = None; self.tags = {}

    def use(self, s): self.s = s; return self

    @property
    def tris(self): return sum(sum(len(i) for i in g.I) for g in self.G.values()) + 2 * len(self.wins)

    @contextmanager
    def at(self, o=(0, 0, 0), yaw=0., M=None, scale=1.):
        """Push a transform. yaw turns about +y (degrees, counter-clockwise seen from above)."""
        if M is None:
            a = math.radians(yaw); c, s = math.cos(a), math.sin(a); sc = np.broadcast_to(np.asarray(scale, float), 3)
            M = np.array([[c, 0, s, o[0]], [0, 1, 0, o[1]], [-s, 0, c, o[2]], [0, 0, 0, 1.]]); M[:3, :3] *= sc
        self.stack.append(self.M); self.M = self.M @ M
        try: yield self
        finally: self.M = self.stack.pop()

    def frame(self, a, b):
        """Facade frame along the plan edge a→b given as (x, z). Seen from outside, a is on the left and b on the right."""
        a, b = np.array(a, float), np.array(b, float); t = unit(b - a)
        M = np.array([[t[0], 0, -t[1], a[0]], [0, 1, 0, 0], [t[1], 0, t[0], a[1]], [0, 0, 0, 1.]])
        return self.at(M=M)

    def basis(self, o, u, v):
        u, v = unit(u), unit(v); w = np.cross(u, v); M = np.eye(4); M[:3, 0], M[:3, 1], M[:3, 2], M[:3, 3] = u, v, w, o; return self.at(M=M)

    def X(self, p): p = np.asarray(p, float); return p @ self.M[:3, :3].T + self.M[:3, 3]

    def add(self, P, I, U=None, N=None, s=None):
        s = s or self.s; P = np.asarray(P, float); I = np.asarray(I, int).reshape(-1, 3)
        if not len(I): return
        if N is None:
            N = np.zeros_like(P); fn = np.cross(P[I[:, 1]] - P[I[:, 0]], P[I[:, 2]] - P[I[:, 0]])
            for j in range(3): np.add.at(N, I[:, j], fn)
            N = unit(N)
        N = np.asarray(N, float)
        if U is None: U = self.auto_uv(P, N, s)
        U = np.asarray(U, float)
        R = self.M[:3, :3]; W = P @ R.T + self.M[:3, 3]
        Nw = unit(N @ np.linalg.inv(R))
        if np.linalg.det(R) < 0: I = I[:, ::-1]
        g = self.G.setdefault(s, Group()); g.P.append(W); g.N.append(Nw); g.U.append(U[:, :2]); g.I.append(I + g.n); g.n += len(P)

    def auto_uv(self, P, N, s):
        if s.mode == 'sheet':
            # side faces lean their lookup a little so they keep a tangent frame
            return np.c_[P[:, 0] + P[:, 2] * .35 * (1 - abs(N[:, 2])) * np.where(abs(N[:, 0]) > .5, 1, 0), P[:, 1] + P[:, 2] * .35 * (1 - abs(N[:, 2])) * np.where(abs(N[:, 0]) > .5, 0, 1)]
        n = abs(N.mean(0))
        if s.mode == 'fit':
            ax = [0, 1] if n[2] >= max(n[0], n[1]) else [2, 1] if n[0] >= n[1] else [0, 2]
            q = P[:, ax]; lo, hi = q.min(0), q.max(0); return (q - lo) / np.maximum(hi - lo, 1e-6)
        if n[1] > .7: return P[:, [0, 2]] * [1, -1]
        if n[0] > n[2]: return P[:, [2, 1]] * [-1 if N[0, 0] > 0 else 1, 1]
        return P[:, [0, 1]] * [1 if N[0, 2] >= 0 else -1, 1]

    def quad(self, a, b, c, d, uv=None, s=None):
        P = np.array([a, b, c, d], float); n = np.cross(P[1] - P[0], P[3] - P[0])
        if np.linalg.norm(n) < 1e-10: n = np.cross(P[2] - P[0], P[3] - P[1])
        if np.linalg.norm(n) < 1e-10: return
        s = s or self.s
        if uv is None and s.mode == 'fit': uv = [(0, 0), (1, 0), (1, 1), (0, 1)]
        elif uv is None and s.mode != 'sheet':
            w, h = np.linalg.norm(P[1] - P[0]), np.linalg.norm(P[3] - P[0]); o = P[0] @ unit(P[1] - P[0]), P[0] @ unit(P[3] - P[0])
            uv = [(o[0], o[1]), (o[0] + w, o[1]), (o[0] + w, o[1] + h), (o[0], o[1] + h)]
        self.add(P, [(0, 1, 2), (0, 2, 3)], uv, np.tile(unit(n), (4, 1)), s)

    def rect(self, x0, y0, x1, y1, z=0., uv=None, s=None): self.quad((x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z), uv, s)

    def card(self, x0, y0, x1, y1, z=0., s=None, uv=((0, 0), (1, 0), (1, 1), (0, 1))):
        """Two-sided quad."""
        uv = list(uv); self.rect(x0, y0, x1, y1, z, uv, s); self.quad((x1, y0, z), (x0, y0, z), (x0, y1, z), (x1, y1, z), [uv[1], uv[0], uv[3], uv[2]], s)

    def box(self, x0, y0, z0, x1, y1, z1, f='flrtb', s=None, side=None):
        """f front, k back, l, r, t top, b bottom."""
        sd = side or s
        if 'f' in f: self.quad((x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1), s=s)
        if 'k' in f: self.quad((x1, y0, z0), (x0, y0, z0), (x0, y1, z0), (x1, y1, z0), s=sd)
        if 'l' in f: self.quad((x0, y0, z0), (x0, y0, z1), (x0, y1, z1), (x0, y1, z0), s=sd)
        if 'r' in f: self.quad((x1, y0, z1), (x1, y0, z0), (x1, y1, z0), (x1, y1, z1), s=sd)
        if 't' in f: self.quad((x0, y1, z1), (x1, y1, z1), (x1, y1, z0), (x0, y1, z0), s=sd)
        if 'b' in f: self.quad((x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1), s=sd)

    def cbox(self, x0, y0, z0, x1, y1, z1, c=.015, f='flrtb', s=None):
        """Box with chamfered front edges."""
        if self.lod or c <= 0: return self.box(x0, y0, z0, x1, y1, z1, f, s)
        c = min(c, (x1 - x0) / 3, (y1 - y0) / 3, (z1 - z0) / 2); zm = z1 - c
        self.box(x0, y0, z0, x1, y1, zm, f.replace('f', ''), s)
        o = [(x0, y0, zm), (x1, y0, zm), (x1, y1, zm), (x0, y1, zm)]; i = [(x0 + c, y0 + c, z1), (x1 - c, y0 + c, z1), (x1 - c, y1 - c, z1), (x0 + c, y1 - c, z1)]
        self.quad(*i, s=s)
        for j in range(4): self.quad(o[j], o[(j + 1) % 4], i[(j + 1) % 4], i[j], s=s)

    def reveal(self, x0, y0, x1, y1, z0, z1, f='lrtb', s=None):
        if 'l' in f: self.quad((x0, y0, z1), (x0, y0, z0), (x0, y1, z0), (x0, y1, z1), s=s)
        if 'r' in f: self.quad((x1, y0, z0), (x1, y0, z1), (x1, y1, z1), (x1, y1, z0), s=s)
        if 'b' in f: self.quad((x0, y0, z1), (x1, y0, z1), (x1, y0, z0), (x0, y0, z0), s=s)
        if 't' in f: self.quad((x0, y1, z0), (x1, y1, z0), (x1, y1, z1), (x0, y1, z1), s=s)

    def room(self, x0, y0, z0, x1, y1, z1, f='klrtb', s=None):
        """Inward-facing box."""
        self.reveal(x0, y0, x1, y1, z0, z1, f, s)
        if 'k' in f: self.rect(x0, y0, x1, y1, z0, s=s)

    def shape(self, g, z=0., back=False, s=None):
        """Flat shapely geometry in the xy plane."""
        P, I = [], []
        for t in constrained_delaunay_triangles(g).geoms:
            q = np.array(t.exterior.coords)[:3]
            ccw = (q[1, 0] - q[0, 0]) * (q[2, 1] - q[0, 1]) - (q[2, 0] - q[0, 0]) * (q[1, 1] - q[0, 1]) > 0
            if ccw == back: q = q[::-1]
            I.append((len(P), len(P) + 1, len(P) + 2)); P += [(a, b, z) for a, b in q]
        if P: self.add(P, I, None, np.tile([0, 0, -1. if back else 1.], (len(P), 1)), s)

    def extrude(self, g, z0, z1, front=True, back=False, s=None, side=None, smooth=False):
        if front: self.shape(g, z1, s=s)
        if back: self.shape(g, z0, True, s=s)
        for p in getattr(g, 'geoms', [g]):
            if p.is_empty or p.geom_type != 'Polygon': continue
            p = orient(p)
            for r in [p.exterior, *p.interiors]: self.wall(np.array(r.coords), z0, z1, side or s, smooth)

    def wall(self, ring, z0, z1, s=None, smooth=False):
        """Sides of an extrusion; outward is to the right of the ring direction."""
        ring = np.asarray(ring, float)
        if smooth:
            d = unit(np.diff(ring, axis=0)); n = np.c_[d[:, 1], -d[:, 0]]; vn = np.zeros((len(ring), 2)); vn[:-1] += n; vn[1:] += n; vn = unit(vn)
            P = np.array([(x, y, z) for x, y in ring for z in (z0, z1)]); N = np.array([(a, b, 0) for a, b in vn for _ in (0, 1)])
            L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(ring, axis=0), axis=1))]; s2 = s or self.s
            U = None if s2.mode == 'sheet' else np.array([(l, z) for l in L for z in (z0, z1)])
            if s2.mode == 'fit': U = (U - U.min(0)) / np.maximum(np.ptp(U, 0), 1e-6)
            self.add(P, [(2 * i, 2 * i + 2, 2 * i + 3) for i in range(len(ring) - 1)] + [(2 * i, 2 * i + 3, 2 * i + 1) for i in range(len(ring) - 1)], U, N, s); return
        for (a, b), (c, d) in zip(ring[:-1], ring[1:]): self.quad((a, b, z1), (a, b, z0), (c, d, z0), (c, d, z1), s=s)

    def sweep(self, path, prof, s=None, caps=True, smooth=False):
        """Sweep profile [(out, up)] along a path in the xy plane; `out` is +z, `up` is to the left of travel.
        Profile runs bottom to top."""
        path, prof = np.asarray(path, float), np.asarray(prof, float)
        d = unit(np.diff(path, axis=0)); n = np.c_[-d[:, 1], d[:, 0]]
        vn = np.vstack([n[:1], n[:-1] + n[1:], n[-1:]]); vn = unit(vn)
        sc = 1 / np.maximum((vn * np.vstack([n, n[-1:]])).sum(1), .5)
        R = np.array([[(*(p + vn[i] * sc[i] * h), o) for o, h in prof] for i, p in enumerate(path)])
        self.grid(R, s, smooth)
        if caps:
            for r, sg in ((R[0], 1), (R[-1], -1)):
                c = r.mean(0); P = np.vstack([c, r]); I = [(0, i + 1, i + 2) if sg > 0 else (0, i + 2, i + 1) for i in range(len(r) - 1)]
                self.add(P, I, None, None, s)

    def grid(self, R, s=None, smooth=True, uv=None):
        """Surface through R[i][j]; front faces where i×j points (right-handed)."""
        R = np.asarray(R, float); a, b = R.shape[:2]; s2 = s or self.s
        if uv is None and s2.mode != 'sheet':
            lu = np.r_[0, np.cumsum(np.linalg.norm(np.diff(R, axis=0), axis=2).mean(1))]; lv = np.r_[0, np.cumsum(np.linalg.norm(np.diff(R, axis=1), axis=2).mean(0))]
            if s2.mode == 'fit': lu, lv = lu / max(lu[-1], 1e-6), lv / max(lv[-1], 1e-6)
            U, V = np.meshgrid(lu, lv, indexing='ij'); uv = np.stack([U, V], -1)
        if smooth:
            I = [q for i in range(a - 1) for j in range(b - 1) for q in ((i * b + j, (i + 1) * b + j, (i + 1) * b + j + 1), (i * b + j, (i + 1) * b + j + 1, i * b + j + 1))]
            self.add(R.reshape(-1, 3), I, None if uv is None else np.asarray(uv).reshape(-1, 2), None, s); return
        for j in range(b - 1):
            for i in range(a - 1):
                q = [R[i, j], R[i + 1, j], R[i + 1, j + 1], R[i, j + 1]]
                self.quad(*q, uv=None if uv is None else [uv[i, j], uv[i + 1, j], uv[i + 1, j + 1], uv[i, j + 1]], s=s)

    def mould(self, x0, x1, y, prof, s=None, caps=True): self.sweep([(x0, y), (x1, y)], prof, s, caps)

    def lathe(self, prof, seg=12, s=None, c=(0, 0, 0), a0=0., a1=360., smooth=True):
        """Revolve [(r, y)] bottom to top about the y axis."""
        if self.lod: seg = max(4, seg // 2)
        ang = np.radians(np.linspace(a0, a1, seg + 1))
        R = np.array([[(c[0] + r * math.cos(a), c[1] + y, c[2] - r * math.sin(a)) for r, y in prof] for a in ang]); self.grid(R, s, smooth)

    def cyl(self, x, z, r, y0, y1, seg=10, s=None, top=True, r1=None):
        r1 = r if r1 is None else r1
        self.lathe([(r, y0), (r1, y1)], seg, s, (x, 0, z))
        if top and r1 > 0:
            k = max(4, seg // 2) if self.lod else seg; a = np.linspace(0, 2 * np.pi, k, endpoint=False)
            self.add([(x + r1 * math.cos(q), y1, z - r1 * math.sin(q)) for q in a], [(0, i, i + 1) for i in range(1, k - 1)], None, np.tile([0, 1., 0], (k, 1)), s)

    def beam(self, a, b, w, h=None, s=None, up=(0, 1, 0), caps=False):
        a, b = np.asarray(a, float), np.asarray(b, float); h = w if h is None else h; d = b - a; L = np.linalg.norm(d); d = d / L
        up = np.asarray(up, float)
        if abs(d @ up) > .98: up = A3(1, 0, 0) if abs(d[0]) < .9 else A3(0, 0, 1)
        r = unit(np.cross(d, up)); u = np.cross(r, d)
        M = np.eye(4); M[:3, 0], M[:3, 1], M[:3, 2], M[:3, 3] = r, u, -d, a
        with self.at(M=M): self.box(-w / 2, -h / 2, -L, w / 2, h / 2, 0, 'lrtb' + ('fk' if caps else ''), s)

    def tube(self, pts, r, seg=6, s=None):
        pts = np.asarray(pts, float); d = unit(np.gradient(pts, axis=0)); R = []
        ref = A3(0, 1, 0) if abs(d[0, 1]) < .9 else A3(1, 0, 0)
        for p, t in zip(pts, d):
            a = unit(np.cross(t, ref)); b = np.cross(t, a)
            R.append([p + r * (a * math.cos(q) + b * math.sin(q)) for q in np.linspace(0, 2 * np.pi, seg + 1)])
        self.grid(np.array(R).transpose(1, 0, 2), s)

    def slab(self, ring, y, down=False, s=None):
        """Horizontal cap over plan points (x, z)."""
        g = ring if hasattr(ring, 'geom_type') else Polygon(ring)
        with self.basis((0, y, 0), (1, 0, 0), (0, 0, -1)): self.shape(Polygon([(x, -z) for x, z in g.exterior.coords]), 0, down, s)

    def prism(self, ring, y0, y1, top=True, s=None, topS=None, bottom=False):
        g = ring if hasattr(ring, 'geom_type') else Polygon(ring)
        with self.basis((0, 0, 0), (1, 0, 0), (0, 0, -1)): self.extrude(Polygon([(x, -z) for x, z in g.exterior.coords]), y0, y1, False, bottom, s)
        if top: self.slab(g, y1, s=topS or s)

    def window(self, x0, y0, x1, y1, z=0., **w):
        self.wins.append(([self.X(p) for p in ((x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z))], w))

    def light(self, p, color='#ffd2a0', intensity=1., range=6., dir=None, **k):
        l = dict(pos=self.X(p), color=color, intensity=intensity, range=range, **k)
        if dir is not None: l['dir'] = unit(self.M[:3, :3] @ np.asarray(dir, float))
        self.lights.append(l)

    def arrays(self):
        """Flatten: P, N, U, I, surf index per triangle, surfaces."""
        P, N, U, I, S, o = [], [], [], [], [], 0; ss = list(self.G)
        for k, s in enumerate(ss):
            g = self.G[s]; i = np.vstack(g.I); P.append(np.vstack(g.P)); N.append(np.vstack(g.N)); U.append(np.vstack(g.U)); I.append(i + o); S.append(np.full(len(i), k)); o += g.n
        return np.vstack(P), np.vstack(N), np.vstack(U), np.vstack(I), np.concatenate(S), ss


def arch(cx, y0, w, spring, rise=None, n=12):
    """Outline of an arched opening, counter-clockwise."""
    r = w / 2; rise = r if rise is None else rise
    return [(cx - r, y0), (cx + r, y0)] + [(cx + r * math.cos(a), spring + rise * math.sin(a)) for a in np.linspace(0, math.pi, n + 1)]


def export(out, fr, meshes, atlas, look=None, fallback='#cfc6b4', maxSize=2048):
    os.makedirs(out, exist_ok=True); A, N, O = atlas
    for n, im in (('albedo', A), ('normal', N), ('orm', O)): cv2.imwrite(f'{out}/{n}.png', im[..., ::-1])
    surfs, idx, lods = [], {}, []
    R = lambda v: [round(float(a), 3) for a in v]
    for m in meshes:
        buf = [struct.pack('<I', len(m.G))]
        for s, g in m.G.items():
            if s not in idx: idx[s] = len(surfs); surfs.append(s.spec())
            P, Nn, U, I = np.vstack(g.P), np.vstack(g.N), np.vstack(g.U), np.vstack(g.I)
            U = final_uv(s, U)
            buf += [struct.pack('<3I', idx[s], len(P), I.size), fr.world(P).astype('<f4').tobytes(), fr.dir(Nn).astype('<f4').tobytes(), U.astype('<f4').tobytes(), I.astype('<u4').tobytes()]
        fn = f'lod{m.lod}.bin'; open(f'{out}/{fn}', 'wb').write(b''.join(buf))
        L = []
        for l in m.lights:
            l = dict(l, pos=R(fr.world(l['pos'])))
            if 'dir' in l: l['dir'] = R(fr.dir(l['dir']))
            L.append(l)
        lods.append(dict(mesh=fn, windows=[dict(q=[R(fr.world(p)) for p in q], w=w) for q, w in m.wins], lights=L))
    json.dump(dict(albedo='albedo.png', normal='normal.png', orm='orm.png', maxSize=maxSize, fallback=fallback, look=look or {}, surfaces=surfs, lods=lods), open(f'{out}/traced.json', 'w'))
    print('tris', [m.tris for m in meshes], 'surfaces', len(surfs))


def final_uv(s, U):
    if s.tex is None or s.mode == 'tile': return U
    if s.mode == 'sheet': return s.tex.uv(np.clip(U[:, 0], s.tex.x0, s.tex.x0 + s.tex.w), np.clip(U[:, 1], s.tex.y0, s.tex.y0 + s.tex.h))
    r = s.tex.rect; U = np.clip(U, 0, 1); return np.c_[r[0] + U[:, 0] * (r[2] - r[0]), r[1] + U[:, 1] * (r[3] - r[1])]


# ---------------- raster ----------------
_lib = None


def _raster():
    global _lib
    if _lib is None:
        src = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'raster.c'); h = hashlib.md5(open(src, 'rb').read()).hexdigest()[:8]
        so = os.path.join(tempfile.gettempdir(), f'traced-raster-{h}.so')
        if not os.path.exists(so): subprocess.check_call(['cc', '-O3', '-shared', '-fPIC', '-o', so, src, '-lm'])
        _lib = ctypes.CDLL(so); f = ctypes.POINTER(ctypes.c_float); i = ctypes.POINTER(ctypes.c_int)
        _lib.raster.argtypes = [ctypes.c_int, f, f, ctypes.c_int, ctypes.c_int, f, i, f, ctypes.c_int]
    return _lib


def raster(T, W, H, w=None, cull=False):
    T = np.ascontiguousarray(T, np.float32); n = len(T); w = np.ascontiguousarray(np.ones((n, 3)) if w is None else w, np.float32)
    zb = np.full((H, W), 1e9, np.float32); idb = np.full((H, W), -1, np.int32); bc = np.zeros((H, W, 2), np.float32)
    fp = lambda a: a.ctypes.data_as(ctypes.POINTER(ctypes.c_float))
    _raster().raster(n, fp(T), fp(w), W, H, fp(zb), idb.ctypes.data_as(ctypes.POINTER(ctypes.c_int)), fp(bc), int(cull))
    return zb, idb, bc


def depth_map(m, tex, M=None, zmax=3., zmin=-6., skip=()):
    """Outermost depth of the mesh over a sheet texture, in the frame M (frame→site)."""
    P, N, U, I, S, ss = m.arrays()
    keep = np.array([not (s.k.get('ghost') or s.k.get('cut')) and s not in skip for s in ss])[S]
    if M is not None: Mi = np.linalg.inv(M); P = P @ Mi[:3, :3].T + Mi[:3, 3]
    Q = np.c_[(P[:, 0] - tex.x0) / tex.w * tex.W, (1 - (P[:, 1] - tex.y0) / tex.h) * tex.H, zmax - P[:, 2]]
    T = Q[I[keep]]; T = T[(T[:, :, 2].min(1) > 0) & (T[:, :, 2].max(1) < zmax - zmin)]
    zb, _, _ = raster(T, tex.W, tex.H); return np.where(zb > 1e8, zmin, zmax - zb).astype(np.float32)


def height_ao(D, ppm, radius=.6, dirs=12, steps=8):
    """Horizon-based occlusion of a depth field."""
    occ = np.zeros_like(D); R = max(2, int(radius * ppm)); pad = np.pad(D, R, mode='edge'); H, W = D.shape
    for k in range(dirs):
        a = 2 * math.pi * (k + .5) / dirs; best = np.zeros_like(D)
        for r in np.unique(np.geomspace(1, R, steps).astype(int)):
            dx, dy = int(round(r * math.cos(a))), int(round(r * math.sin(a))); dist = math.hypot(dx, dy) / ppm
            dh = pad[R + dy:R + dy + H, R + dx:R + dx + W] - D
            best = np.maximum(best, dh / np.sqrt(dh * dh + dist * dist) * (1 - .5 * r / R))
        occ += best
    return np.clip(1 - occ / dirs, 0, 1)


def lamp_map(tex, D, lamps):
    """Irradiance on a depth field from [(x, y, z, power, radius)]."""
    E = np.zeros_like(D)
    for x, y, z, p, r in lamps:
        dz = np.maximum(z - D, .05); d2 = (tex.X - x) ** 2 + (tex.Y - y) ** 2 + dz ** 2; d = np.sqrt(d2)
        E += p * (dz / d) * .6 / (1 + d2 / (r * r) * 4) * np.clip(1 - d / (r * 3), 0, 1) + p * .4 / (1 + d2 / (r * r) * 4) * np.clip(1 - d / (r * 3), 0, 1)
    return E


def render(m, cam, atlas=None, bg=None, sun=(-.4, .7, .6), near=.2):
    """Quick preview through a pinhole camera. Returns BGR uint8 and the coverage mask."""
    P, N, U, I, S, ss = m.arrays()
    if m.wins:
        base = len(P); W = np.array([p for q, _ in m.wins for p in q]); wi = np.array([(base + 4 * i, base + 4 * i + 1, base + 4 * i + 2, base + 4 * i, base + 4 * i + 2, base + 4 * i + 3) for i in range(len(m.wins))]).reshape(-1, 3)
        wn = np.repeat(unit(np.cross(W[1::4] - W[0::4], W[3::4] - W[0::4])), 4, 0)
        P, N, U, I, S = np.vstack([P, W]), np.vstack([N, wn]), np.vstack([U, np.zeros((len(W), 2))]), np.vstack([I, wi]), np.r_[S, np.full(len(wi), len(ss))]
        ss = ss + [Surf(None, tint='#30363c')]
    V = (P - cam.c) @ cam.R.T; ok = (V[I][:, :, 2] > near).all(1); I, S = I[ok], S[ok]
    px = cam.pix(V); iz = 1 / np.maximum(V[:, 2], near); Q = np.c_[px, -iz]
    zb, idb, bc = raster(Q[I], cam.w, cam.h, iz[I], cull=True)
    mk = idb >= 0; t = idb[mk]; tri = I[t]; b = bc[mk]; w = np.c_[1 - b.sum(1), b]
    n = unit((N[tri] * w[..., None]).sum(1)); sid = S[t]
    col = np.array([s.avg() for s in ss], np.float32)[sid]; ao = np.ones(len(t), np.float32)
    if atlas is not None:
        A, _, O = atlas; size = A.shape[0]; uv = (U[tri] * w[..., None]).sum(1)
        for k, s in enumerate(ss):
            if s.tex is None: continue
            sel = sid == k
            if not sel.any(): continue
            q = uv[sel]
            if s.mode == 'tile': r = s.tex.rect; q = (q / [s.tex.w, s.tex.h]) % 1; q = np.c_[r[0] + q[:, 0] * (r[2] - r[0]), r[1] + q[:, 1] * (r[3] - r[1])]
            else: q = final_uv(s, q)
            xi = np.clip((q[:, 0] * size).astype(int), 0, size - 1); yi = np.clip(((1 - q[:, 1]) * size).astype(int), 0, size - 1)
            c = to_lin(A[yi, xi] / 255.); col[sel] = c * rgb(s.tint) if s.tint else c; ao[sel] = O[yi, xi, 0] / 255.
    L = (.45 + .75 * np.maximum(n @ unit(sun), 0)) * ao
    img = np.full((cam.h, cam.w, 3), 200, np.uint8) if bg is None else bg.copy()
    img[mk] = (to_srgb(col * L[:, None])[:, ::-1] * 255).astype(np.uint8)
    return img, mk, zb


def overlay(m, cam, photo):
    """Photo with the model's silhouette and depth edges drawn over it, beside a half blend."""
    img, mk, zb = render(m, cam)
    z = np.where(mk, -1 / np.minimum(zb, -1e-6), 1e4).astype(np.float32)
    e = (np.abs(cv2.Laplacian(np.log(z), cv2.CV_32F)) > .004).astype(np.uint8)
    o = photo.copy(); o[e > 0] = (0, 255, 255)
    return o, np.where(mk[..., None], (photo * .5 + img * .5).astype(np.uint8), photo)
