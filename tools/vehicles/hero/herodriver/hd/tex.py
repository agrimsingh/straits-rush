"""Texel painting: scanned materials, shapes, seams and lettering."""
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage
from .core import *
from scans import SCANS

FONTS = {
    'bold': ['/System/Library/Fonts/Supplemental/Arial Bold Italic.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans-BoldOblique.ttf'],
    'heavy': ['/System/Library/Fonts/Supplemental/Arial Black.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'],
    'plain': ['/System/Library/Fonts/Supplemental/DIN Alternate Bold.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'],
}


def lum(c):
    c = np.asarray(c)
    return c[..., 0] * 0.3 + c[..., 1] * 0.59 + c[..., 2] * 0.11


def grade(c, saturation=0.85, gain=1.0):
    """Pull a design colour toward what dyed cloth and paint look like in photographs."""
    c = np.asarray(c, float)
    l = lum(c)
    return np.clip((l + (c - l) * saturation) * gain, 0.05, 0.84)


class Scan:
    def __init__(self, cache, role, res=512):
        _, aid, self.tile = SCANS[role]
        d = os.path.join(cache, aid)

        def load(k):
            p = os.path.join(d, k + '.jpg')
            if not os.path.exists(p):
                return None
            return np.asarray(Image.open(p).convert('L').resize((res, res), Image.LANCZOS), np.float32) / 255

        def z(a):
            return (a - a.mean()) / max(a.std(), 1e-3)
        h, c, r = load('hgt'), load('col'), load('rgh')
        if h is None:
            h = c
        if c is None:
            c = h
        self.res = res
        self.maps = [z(c), z(h), z(r)]

    def at(self, x, y, scale=1.0):
        """Normalised (colour, height, roughness) deviations at metre coordinates."""
        k = self.res / (self.tile * scale)
        q = np.stack([np.asarray(y) * k, np.asarray(x) * k]).astype(np.float32)
        return [ndimage.map_coordinates(m, q, order=1, mode='grid-wrap', prefilter=False).astype(np.float64) for m in self.maps]


class Scans(dict):
    def __init__(self, cache):
        super().__init__({r: Scan(cache, r) for r in SCANS})


_text = {}


def text_mask(s, font='bold'):
    key = (s, font)
    if key not in _text:
        path = next((p for p in FONTS[font] if os.path.exists(p)), None)
        F = ImageFont.truetype(path, 160) if path else ImageFont.load_default(160)
        box = F.getbbox(s)
        cap = F.getbbox('H')
        im = Image.new('L', (box[2] - box[0] + 20, cap[3] - cap[1] + 20), 0)
        ImageDraw.Draw(im).text((10 - box[0], 10 - cap[1]), s, fill=255, font=F)
        a = ndimage.gaussian_filter(np.asarray(im, np.float32) / 255, 1.2)
        _text[key] = (a, cap[3] - cap[1])
    return _text[key]


def text(s, x, y, h, maxw=None, font='bold', shear=0.0):
    """Coverage of lettering centred on the origin; h is cap height in metres."""
    if not s:
        return np.zeros_like(x)
    a, cap = text_mask(s, font)
    H, W = a.shape
    if maxw and W / cap * h > maxw:
        h = maxw * cap / W
    k = cap / h
    px = (x - y * shear) * k + W / 2
    py = -y * k + H / 2
    out = np.zeros_like(x, dtype=np.float64)
    m = (px > 0) & (px < W - 1) & (py > 0) & (py < H - 1)
    if m.any():
        out[m] = ndimage.map_coordinates(a, [py[m], px[m]], order=1)
    return out


def box(x, y, hw, hh, r=0.0):
    qx, qy = np.abs(x) - hw + r, np.abs(y) - hh + r
    return np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) - r


class Texels:
    def __init__(self, p, n, st, size, aa, scans):
        self.p, self.n, self.scans = p, n, scans
        self.x, self.y = st[:, 0], st[:, 1]
        self.W, self.H = size
        self.u, self.v = self.x / self.W, self.y / self.H
        self.aa = aa
        N = self.N = len(p)
        self.c = np.full((N, 3), 0.5)
        self.r = np.full(N, 0.8)
        self.m = np.zeros(N)
        self.ao = np.ones(N)
        self.h = np.zeros(N)
        self.rel = np.zeros(N)    # relief broad enough for the mesh
        self.stiff = np.zeros(N)  # padding that damps folds

    def base(self, c, r=0.8, m=0.0):
        self.c[:] = c
        self.r[:] = r
        self.m[:] = m

    def fill(self, d):
        return np.clip(0.5 - d / self.aa, 0, 1)

    def line(self, d, w):
        return self.fill(np.abs(d) - w / 2)

    def put(self, c, k, r=None, m=None):
        k = np.broadcast_to(np.asarray(k, float), (self.N,))
        self.c += (np.asarray(c, float) - self.c) * k[:, None]
        if r is not None:
            self.r += (r - self.r) * k
        if m is not None:
            self.m += (m - self.m) * k

    def shade(self, k):
        self.c *= np.broadcast_to(np.asarray(k, float), (self.N,))[:, None]

    def stitch(self, d, along, c, off=0.004, k=0.9, pitch=0.007):
        dash = sm(0.15, 0.3, (along / pitch) % 1.0) * sm(0.95, 0.8, (along / pitch) % 1.0)
        s = self.line(d - off, max(0.0018, self.aa * 1.1)) * dash * k
        self.put(c, s)
        self.h += s * 0.0004

    def seam(self, d, along, c=None, off=0.004, k=0.7, depth=0.0009, welt=0.0):
        """welt raises a modelled bead of seam allowance beside the stitch line."""
        if welt:
            self.rel = self.rel + welt * (gauss(d + 0.006, 0.0055) - 0.5 * gauss(d - 0.004, 0.005))
        g = gauss(d, max(0.0012, self.aa * 0.8))
        self.h -= g * depth
        self.h += gauss(np.abs(d) - 0.005, 0.004) * depth * 0.5
        self.ao *= 1 - 0.3 * g
        self.shade(1 - 0.18 * g)
        if c is not None:
            self.stitch(d, along, c, off, k)

    def panel(self, d, along, c, thread=None, r=None, lift=0.0006, raise_=0.002):
        k = self.fill(d)
        self.put(c, k, r)
        self.h += k * lift
        self.rel = self.rel + raise_ * sm(0.004, -0.008, d)
        self.seam(d, along, thread, -0.004)
        return k

    def pad(self, d, along, c, thread, r, thick=0.006):
        """A padded overlay with a rounded edge and a contact shadow around it."""
        k = self.fill(d)
        self.put(c, k, r)
        self.rel = self.rel + thick * (0.5 * sm(0.006, -0.008, d) + 0.5 * sm(0.0, -0.025, d))
        self.stiff = np.maximum(self.stiff, sm(0.01, -0.01, d))
        self.h += 0.0015 * sm(0.002, -0.003, d)
        edge = gauss(d - 0.003, 0.004)
        self.ao *= 1 - 0.35 * edge
        self.shade(1 - 0.15 * edge)
        self.seam(d, along, thread, -0.006, 0.9)
        return k

    def scan(self, role, x=None, y=None, scale=1.0, col=0.05, hgt=0.0002, rgh=0.04, mask=None):
        c, h, r = self.scans[role].at(self.x if x is None else x, self.y if y is None else y, scale)
        k = 1.0 if mask is None else mask
        self.shade(1 + np.clip(c, -3, 3) * col * k)
        self.h += np.clip(h, -3, 3) * hgt * k
        self.r += np.clip(r, -3, 3) * rgh * k
        return c, h, r
