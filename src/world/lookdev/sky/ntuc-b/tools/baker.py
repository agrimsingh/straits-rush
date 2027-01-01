"""High-detail facade modelling and baking.

Each facade chart is modelled as thousands of 3D solids (mullions, transoms, fins, panels, tilted panes)
in front of a traced 3D office interior. The solids are rasterised into a supersampled G-buffer, ambient
occlusion is computed from the depth, and the result is filtered down into one shared atlas.
"""
import math, zlib, struct, json, io
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter


def lin(h):
    """sRGB hex to linear rgb."""
    c = np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)], np.float32)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4).astype(np.float32)


def srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)


def blur(a, r):
    """Separable box blur, three passes."""
    r = int(max(1, round(r)))
    for _ in range(3):
        for ax in (0, 1):
            pad = [(0, 0)] * a.ndim; pad[ax] = (r + 1, r)
            c = np.cumsum(np.pad(a, pad, mode='edge'), axis=ax, dtype=np.float64)
            n = a.shape[ax]
            hi = np.take(c, np.arange(2 * r + 1, 2 * r + 1 + n), axis=ax); lo = np.take(c, np.arange(0, n), axis=ax)
            a = ((hi - lo) / (2 * r + 1)).astype(np.float32)
    return a


def noise(h, w, cell, rng, cellx=None):
    cellx = cellx or cell
    gh, gw = max(2, int(h / cell) + 2), max(2, int(w / cellx) + 2)
    g = rng.random((gh, gw)).astype(np.float32)
    return np.asarray(Image.fromarray(g).resize((w, h), Image.BICUBIC), np.float32)


class Chart:
    """One planar region of the atlas. s runs right, t runs up, d runs out of the surface (metres)."""

    def __init__(self, name, w, h, style, weight=1.0, **kw):
        self.name, self.w, self.h, self.style, self.weight, self.kw = name, w, h, style, weight, kw
        self.rect = None  # x, y, pw, ph in atlas pixels


class GBuf:
    """Supersampled G-buffer of one chart. Row 0 is the top."""

    def __init__(self, ch, ss):
        _, _, pw, ph = ch.rect
        self.ch, self.ss = ch, ss
        self.W, self.H = pw * ss, ph * ss
        self.kx, self.ky = self.W / ch.w, self.H / ch.h
        z = lambda *c: np.zeros((self.H, self.W, *c), np.float32)
        self.alb, self.emit, self.nrm = z(3), z(3), z(3)
        self.nrm[..., 2] = 1
        self.depth, self.rough, self.glass, self.ao = z(), z() + 0.7, z(), z() + 1
        self.s = ((np.arange(self.W) + 0.5) / self.kx).astype(np.float32)[None, :]
        self.t = (ch.h - (np.arange(self.H) + 0.5) / self.ky).astype(np.float32)[:, None]
        self.solids = 0

    def span(self, s0, t0, s1, t1):
        x0 = int(round(s0 * self.kx)); x1 = int(round(s1 * self.kx))
        y0 = int(round((self.ch.h - t1) * self.ky)); y1 = int(round((self.ch.h - t0) * self.ky))
        if x1 == x0 and s1 > s0: x1 += 1
        if y1 == y0 and t1 > t0: y1 += 1
        return slice(max(0, y0), max(0, min(self.H, y1))), slice(max(0, x0), max(0, min(self.W, x1)))

    def fill(self, alb, rough=0.7, glass=0.0, depth=0.0, emit=None):
        self.alb[:] = alb; self.rough[:] = rough; self.glass[:] = glass; self.depth[:] = depth
        if emit is not None: self.emit[:] = emit

    def box(self, s0, t0, s1, t1, d, alb, rough=0.5, glass=0.0, emit=None, bevel=0.0, tilt=(0, 0), mask=None):
        """A solid whose front face stands d metres proud of the chart plane."""
        ys, xs = self.span(s0, t0, s1, t1)
        if ys.stop <= ys.start or xs.stop <= xs.start: return
        self.solids += 1
        m = self.depth[ys, xs] <= d
        if mask is not None: m = m & mask
        if not m.any(): return
        n = np.zeros((*m.shape, 3), np.float32); n[..., 0], n[..., 1], n[..., 2] = tilt[0], tilt[1], 1
        if bevel > 0:
            S, T = self.s[:, xs], self.t[ys]
            bx, by = max(bevel, 1 / self.kx), max(bevel, 1 / self.ky)
            l = np.clip(1 - (S - s0) / bx, 0, 1); r = np.clip(1 - (s1 - S) / bx, 0, 1)
            b = np.clip(1 - (T - t0) / by, 0, 1); u = np.clip(1 - (t1 - T) / by, 0, 1)
            n[..., 0] += (r - l) * 0.9; n[..., 1] += (u - b) * 0.9
        n /= np.linalg.norm(n, axis=-1, keepdims=True)
        for arr, v in ((self.alb, alb), (self.emit, emit if emit is not None else 0), (self.rough, rough), (self.glass, glass), (self.depth, d), (self.nrm, n)):
            sub = arr[ys, xs]
            v = np.asarray(v, np.float32)
            if v.ndim == sub.ndim: sub[m] = v[m]
            else: sub[m] = v

    def occlude(self, radius=0.5, strength=1.0):
        """Horizon occlusion from the depth buffer."""
        D = self.depth; occ = np.zeros_like(D)
        k = self.kx
        for a in range(8):
            dx, dy = math.cos(a * math.pi / 4), math.sin(a * math.pi / 4)
            best = np.zeros_like(D)
            for f in (0.15, 0.35, 0.65, 1.0):
                ox, oy = int(round(dx * f * radius * k)), int(round(dy * f * radius * self.ky))
                if ox == 0 and oy == 0: continue
                sh = np.roll(D, (oy, ox), (0, 1))
                dist = math.hypot(ox / k, oy / self.ky)
                best = np.maximum(best, (sh - D) / np.sqrt((sh - D) ** 2 + dist * dist))
            occ += best
        self.ao *= np.clip(1 - occ / 8 * 1.6 * strength, 0.25, 1)

    def down(self):
        ss = self.ss
        def r(a):
            sh = (self.H // ss, ss, self.W // ss, ss) + a.shape[2:]
            return a.reshape(sh).mean((1, 3))
        n = r(self.nrm); n /= np.maximum(np.linalg.norm(n, axis=-1, keepdims=True), 1e-4)
        return dict(alb=r(self.alb), emit=r(self.emit), nrm=n, ao=r(self.ao), rough=r(self.rough), glass=r(self.glass))


def pack(charts, size, pad=4):
    """Skyline-pack charts at the highest density that fits."""
    def attempt(k):
        dims = [(c, max(8, int(math.ceil(c.w * k * c.weight / 4)) * 4), max(8, int(math.ceil(c.h * k * c.weight / 4)) * 4)) for c in charts]
        dims.sort(key=lambda d: (-d[2], -d[1]))
        sky = np.zeros(size // 4, int)
        for c, pw, ph in dims:
            W, H = (pw + 2 * pad) // 4, ph + 2 * pad
            if W > len(sky): return False
            win = np.lib.stride_tricks.sliding_window_view(sky, W).max(1)
            x = int(np.argmin(win)); y = int(win[x])
            if y + H > size: return False
            c.rect = (x * 4 + pad, y + pad, pw, ph); sky[x:x + W] = y + H
        return True
    area = sum(c.w * c.h * c.weight ** 2 for c in charts)
    k = math.sqrt(size * size / area)
    while not attempt(k): k *= 0.97
    return k


class Atlas:
    def __init__(self, size, pad=4):
        self.size, self.pad = size, pad
        z = lambda: np.zeros((size, size, 3), np.float32)
        self.alb, self.emit, self.nrm, self.dat = z(), z(), z(), z()
        self.nrm[..., 2] = 1; self.dat[..., 0] = 1; self.dat[..., 1] = 0.7

    def put(self, ch, m):
        x, y, w, h = ch.rect; p = self.pad
        dat = np.stack([m['ao'], m['rough'], m['glass']], -1)
        for dst, src in ((self.alb, m['alb']), (self.emit, m['emit']), (self.nrm, m['nrm']), (self.dat, dat)):
            dst[y - p:y + h + p, x - p:x + w + p] = np.pad(src, ((p, p), (p, p), (0, 0)), mode='edge')


def uv_of(ch, s, t, size):
    x, y, w, h = ch.rect
    return ((x + s / ch.w * w) / size, (y + (1 - t / ch.h) * h) / size)


# ---------------- mesh ----------------

class Mesh:
    def __init__(self, size):
        self.size = size
        self.P, self.N, self.UV, self.A, self.I = [], [], [], [], []
        self.n = 0

    def vert(self, p, n, uv, a):
        self.P.append(p); self.N.append(n); self.UV.append(uv); self.A.append(a); self.n += 1
        return self.n - 1

    def quad(self, p, uv, a, n=None):
        """p: four corners counter-clockwise seen from outside (bl, br, tr, tl)."""
        p = [np.asarray(q, float) for q in p]
        if n is None:
            n = np.cross(p[1] - p[0], p[3] - p[0]); l = np.linalg.norm(n)
            if l < 1e-9: return
            n = n / l
        if not isinstance(a[0], (tuple, list, np.ndarray)): a = [a] * 4
        i = [self.vert(p[k], n, uv[k], a[k]) for k in range(4)]
        self.I += [i[0], i[1], i[2], i[0], i[2], i[3]]

    def face(self, p, ch, st=None, a=(1, 1, 0, 0)):
        if st is None: st = [(0, 0), (ch.w, 0), (ch.w, ch.h), (0, ch.h)]
        self.quad(p, [uv_of(ch, s, t, self.size) for s, t in st], a)

    def box(self, lo, hi, ch, a=(1, 1, 0, 0), skip=(), top=None, bottom=None, sides=None):
        (x0, y0, z0), (x1, y1, z1) = lo, hi
        F = {
            '+x': [(x1, y0, z1), (x1, y0, z0), (x1, y1, z0), (x1, y1, z1)],
            '-x': [(x0, y0, z0), (x0, y0, z1), (x0, y1, z1), (x0, y1, z0)],
            '+z': [(x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)],
            '-z': [(x1, y0, z0), (x0, y0, z0), (x0, y1, z0), (x1, y1, z0)],
            '+y': [(x0, y1, z1), (x1, y1, z1), (x1, y1, z0), (x0, y1, z0)],
            '-y': [(x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1)],
        }
        for k, p in F.items():
            if k in skip: continue
            c = (sides or {}).get(k) or (top if k == '+y' and top else bottom if k == '-y' and bottom else ch)
            self.face(p, c, a=a)

    def cyl(self, x, z, y0, y1, r, ch, seg=12, a=(1, 1, 0, 0)):
        base = self.n
        for i in range(seg + 1):
            th = 2 * math.pi * i / seg; nx, nz = math.cos(th), -math.sin(th)
            for j, y in enumerate((y0, y1)):
                self.vert((x + nx * r, y, z + nz * r), (nx, 0, nz), uv_of(ch, ch.w * i / seg, ch.h * j, self.size), a)
        for i in range(seg):
            b = base + 2 * i
            self.I += [b, b + 2, b + 3, b, b + 3, b + 1]

    def blob(self, c, r, ch, rng, sub=1, a=(1, 1, 0, 0), rough=0.25):
        V, T = icosphere(sub)
        c = np.asarray(c, float); r = np.asarray(r, float)
        ph = rng.random(3) * 6.28
        k = 1 + rough * (np.sin(V @ np.array([3.1, 2.3, 1.7]) + ph[0]) * 0.6 + np.sin(V @ np.array([-2.1, 4.3, 3.3]) + ph[1]) * 0.4 + (rng.random(len(V)) - 0.5) * 0.8)
        P = c + V * r * k[:, None]
        base = self.n
        for v, p in zip(V, P):
            n = v / r; n = n / np.linalg.norm(n)
            s = (0.5 + 0.45 * (v[0] * 0.8 + v[2] * 0.5) / 1.3) * ch.w; t = (0.5 + 0.45 * v[1]) * ch.h
            self.vert(p, n, uv_of(ch, s, t, self.size), (a[0] * (0.55 + 0.45 * (v[1] * 0.5 + 0.5)), a[1], a[2], a[3]))
        for i, j, l in T: self.I += [base + i, base + j, base + l]

    @property
    def tris(self): return len(self.I) // 3


_ico = {}
def icosphere(sub):
    if sub in _ico: return _ico[sub]
    t = (1 + 5 ** 0.5) / 2
    V = [(-1, t, 0), (1, t, 0), (-1, -t, 0), (1, -t, 0), (0, -1, t), (0, 1, t), (0, -1, -t), (0, 1, -t), (t, 0, -1), (t, 0, 1), (-t, 0, -1), (-t, 0, 1)]
    V = [np.array(v, float) / np.linalg.norm(v) for v in V]
    T = [(0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11), (1, 5, 9), (5, 11, 4), (11, 10, 2), (10, 7, 6), (7, 1, 8), (3, 9, 4), (3, 4, 2), (3, 2, 6), (2, 4, 8), (4, 8, 9), (4, 9, 5), (2, 4, 11), (4, 11, 10), (10, 5, 11), (5, 1, 9), (1, 7, 5)]
    for _ in range(sub):
        mid, N = {}, []
        def m(i, j):
            k = (min(i, j), max(i, j))
            if k not in mid:
                v = V[i] + V[j]; V.append(v / np.linalg.norm(v)); mid[k] = len(V) - 1
            return mid[k]
        for i, j, l in T:
            a, b, c = m(i, j), m(j, l), m(l, i)
            N += [(i, a, c), (j, b, a), (l, c, b), (a, b, c)]
        T = N
    _ico[sub] = (np.array(V), T)
    return _ico[sub]


def write_pack(path, meshes, maps, meta, xform):
    """One container: header json, deflated meshes, encoded maps."""
    body = bytearray(); lods = []
    allp = np.concatenate([xform(np.array(m.P)) for m in meshes])
    lo, hi = allp.min(0), allp.max(0); ext = np.maximum(hi - lo, 1e-3)
    for m, R in meshes_rot(meshes, meta):
        P = xform(np.array(m.P)); N = np.array(m.N) @ R.T
        N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-6)
        q = np.zeros((m.n, 4), np.uint16); q[:, :3] = np.round((P - lo) / ext * 65535)
        n8 = np.zeros((m.n, 4), np.int8); n8[:, :3] = np.round(N * 127)
        uv = np.round(np.clip(np.array(m.UV), 0, 1) * 65535).astype(np.uint16)
        a8 = np.round(np.clip(np.array(m.A), 0, 1) * 255).astype(np.uint8)
        wide = m.n > 65535
        I = np.array(m.I, np.uint32 if wide else np.uint16)
        start = len(body)
        for arr in (q, n8, uv, a8, I):
            body += arr.tobytes(); body += b'\0' * (-len(body) % 4)
        lods.append(dict(nv=m.n, ni=len(I), off=start, wide=wide))
    geo = zlib.compress(bytes(body), 9)
    blobs = [('geo', geo)] + list(maps.items())
    head = dict(meta, lo=lo.tolist(), ext=ext.tolist(), lods=lods, blobs={})
    off = 0
    for k, b in blobs: head['blobs'][k] = [off, len(b)]; off += len(b)
    h = json.dumps(head).encode(); h += b' ' * (-len(h) % 4)
    with open(path, 'wb') as f:
        f.write(b'NTB1' + struct.pack('<I', len(h)) + h)
        for _, b in blobs: f.write(b)
    return head


def meshes_rot(meshes, meta):
    c, s = meta['rot']
    R = np.array([[c, 0, -s], [0, 1, 0], [s, 0, c]])
    return [(m, R) for m in meshes]


def encode(a, fmt='WEBP', **kw):
    im = Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8))
    b = io.BytesIO(); im.save(b, fmt, **kw); return b.getvalue()
