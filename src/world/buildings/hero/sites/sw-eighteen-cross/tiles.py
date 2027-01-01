"""Draws the slat, planting and sign tiles of 18 Cross and packs them.

    python tiles.py <data dir>        (needs numpy, scipy, PIL)
"""
import json, os, sys, tempfile, shutil
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage as nd

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../sculpt'))
import pack

rng = np.random.default_rng(1825)
TMP = tempfile.mkdtemp()
META = {}
FONTS = {
    'sans': ['/System/Library/Fonts/Supplemental/Arial Bold.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'],
    'reg': ['/System/Library/Fonts/Supplemental/Arial.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'],
}


def font(px, name='sans'):
    for f in FONTS[name]:
        if os.path.exists(f):
            return ImageFont.truetype(f, px)
    return ImageFont.load_default(px)


def noise(h, w, s, wrap=True):
    n = nd.gaussian_filter(rng.standard_normal((h, w)), s, mode='wrap' if wrap else 'reflect')
    return (n - n.mean()) / (n.std() + 1e-9)


def lin(c):
    c = np.asarray(c, np.float32) / 255
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def save(name, col, hgt, alpha, size, depth, ao=None, linear=False, **kw):
    hgt = np.clip(hgt, 0, 1)
    mode = 'wrap' if kw.get('map') == 'world' else 'nearest'
    if ao is None:
        ao = np.clip(1 - np.maximum(nd.gaussian_filter(hgt, 4, mode=mode) - hgt, 0) * 1.6, 0.45, 1)
    H, W = hgt.shape
    k = depth / (size[0] / W)
    gy = (np.roll(hgt, -1, 0) - np.roll(hgt, 1, 0)) * 0.5 if mode == 'wrap' else np.gradient(hgt, axis=0)
    gx = (np.roll(hgt, -1, 1) - np.roll(hgt, 1, 1)) * 0.5 if mode == 'wrap' else np.gradient(hgt, axis=1)
    n = np.dstack([-gx * k, gy * k])
    n = n / np.maximum(1, np.linalg.norm(n, axis=2, keepdims=True) / 0.9)
    pack.save_tile(TMP, name, col if linear else lin(np.clip(col, 0, 255)), np.clip(alpha, 0, 1), n, ao, hgt)
    META[name] = dict(size=list(size), depth=depth, **kw)



S = 3


class Art:
    def __init__(self, W, H, bg):
        self.W, self.H = W, H
        self.im = Image.new('RGB', (W * S, H * S), bg)
        self.gl = Image.new('L', (W * S, H * S), 0)
        self.d, self.g = ImageDraw.Draw(self.im), ImageDraw.Draw(self.gl)

    def text(self, xy, t, px, fill, f='sans', glow=255, maxw=None, stroke=0):
        F = font(px * S, f)
        while maxw and self.d.textlength(t, font=F) > maxw * S:
            px -= 1; F = font(px * S, f)
        p = (xy[0] * S, xy[1] * S)
        self.d.text(p, t, font=F, fill=fill, anchor='mm', stroke_width=stroke, stroke_fill=fill)
        self.g.text(p, t, font=F, fill=glow, anchor='mm', stroke_width=stroke, stroke_fill=glow)

    def shape(self, fn, box, fill, glow=0, **kw):
        b = [v * S for v in box]
        self.d.__getattribute__(fn)(b, fill=fill, **kw); self.g.__getattribute__(fn)(b, fill=glow, **kw)

    def done(self, name, size, lit=False, rough=0.5, tinted=False, **kw):
        col = np.asarray(self.im.resize((self.W, self.H), Image.LANCZOS)).astype(float)
        g = np.asarray(self.gl.resize((self.W, self.H), Image.LANCZOS)).astype(float) / 255
        hgt = np.full(g.shape, 0.5)
        if tinted:
            save(name, col, hgt, rough, size, 0.0, far=True)
        elif lit:
            save(name, col, hgt, g, size, 0.0, mode='color', glowMask=True, rough=rough, far=True, **kw)
        else:
            save(name, col, hgt, rough, size, 0.0, mode='color', **kw)



def slats():
    """Horizontal timber-look slats over 2.4 m of run, mapped along the rolled cladding."""
    H, W, n = 384, 96, 24
    y, x = np.mgrid[0:H, 0:W].astype(float)
    t = (y + 0.5) / H * n
    i = t.astype(int) % n; f = t % 1
    gap = np.clip(np.minimum(f, 1 - f) / 0.22, 0, 1)
    hgt = 0.3 + 0.7 * gap
    tone = rng.normal(0, 0.025, n)[i]
    grain = noise(H, W, (1.0, 20)) * 0.02
    v = 0.5 * (1 + tone + grain) * (0.78 + 0.22 * gap)
    col = np.dstack([v, v * 0.99, v * 0.97])
    save('slats', col, hgt, 0.55 + 0.15 * (1 - gap), (8.0, 2.4), 0.0, ao=0.75 + 0.25 * gap, linear=True)


def grain():
    """Lengthwise timber grain over 6 m of run, with one cross joint."""
    H, W = 384, 256
    y, x = np.mgrid[0:H, 0:W].astype(float)
    g = noise(H, W, (60, 0.6)) * 0.025 + noise(H, W, (120, 3)) * 0.015
    joint = np.clip(np.minimum(y, H - 1 - y) / 2.0, 0, 1)
    v = 0.5 * (1 + g) * (0.7 + 0.3 * joint)
    col = np.dstack([v, v * 0.99, v * 0.97])
    save('grain', col, 0.5 + g * 2, 0.55, (8.0, 6.0), 0.0, ao=0.8 + 0.2 * joint, linear=True)


def boards():
    """Upright boards for the rear wall."""
    H = W = 192
    y, x = np.mgrid[0:H, 0:W].astype(float)
    t = (x + 0.5) / W * 8; i = t.astype(int) % 8; f = t % 1
    gap = np.clip(np.minimum(f, 1 - f) / 0.1, 0, 1)
    v = 0.5 * (1 + rng.normal(0, 0.04, 8)[i] + noise(H, W, (30, 1)) * 0.03) * (0.7 + 0.3 * gap)
    save('boards', np.dstack([v, v, v]), 0.3 + 0.7 * gap, 0.6, (2.0, 2.0), 0.01, ao=0.7 + 0.3 * gap, linear=True, map='world')


def leafwall():
    H = W = 384
    im = Image.new('RGB', (W, H), (34, 52, 26)); d = ImageDraw.Draw(im)
    hm = Image.new('L', (W, H), 40); e = ImageDraw.Draw(hm)
    pal = np.array([(62, 96, 40), (84, 116, 46), (48, 78, 36), (110, 132, 58), (70, 104, 52)])
    for k in range(2600):
        cx, cy = rng.uniform(0, W, 2); a = rng.uniform(0, 6.283); L = rng.uniform(9, 20); w = L * 0.3
        ca, sa = np.cos(a), np.sin(a)
        pts = [(cx + ca * u - sa * v, cy + sa * u + ca * v) for u, v in ((-L, 0), (0, -w), (L, 0), (0, w))]
        c = pal[rng.integers(len(pal))] * (0.6 + 0.5 * k / 2600) * rng.uniform(0.85, 1.1)
        d.polygon(pts, fill=tuple(int(q) for q in c)); e.polygon(pts, fill=int(60 + 190 * k / 2600))
    col = np.asarray(im).astype(float); hgt = nd.gaussian_filter(np.asarray(hm) / 255.0, 1)
    save('leafwall', col, hgt, 0.8, (4.0, 4.0), 0.08, ao=0.5 + 0.5 * hgt, mode='color', far=True)


def signs():
    a = Art(320, 80, (222, 222, 218)); a.text((160, 38), 'groupm', 60, (52, 62, 84), 'reg', maxw=280); a.done('groupm', (5, 1.25), lit=True)
    a = Art(128, 128, (38, 40, 44)); a.text((64, 56), 'JUST', 40, (235, 235, 235), maxw=100); a.text((64, 92), 'co', 30, (235, 235, 235)); a.done('justco', (1.8, 1.8), lit=True)
    H, W = 128, 192
    y, x = np.mgrid[0:H, 0:W] / 128.0
    v = 0.5 + 0.5 * np.sin(x * 5 + 2 * np.sin(y * 4))
    col = np.dstack([40 + 150 * v * y, 50 + 60 * (1 - v), 90 + 120 * (1 - y)])
    save('screen', col, np.full((H, W), 0.5), np.ones((H, W)), (3.5, 2.4), 0.0, mode='color', glowMask=True, rough=0.3)


slats(); grain(); boards(); leafwall(); signs()
json.dump(META, open(f'{TMP}/tiles.json', 'w'))
pack.main(TMP, sys.argv[1], 1024)
shutil.rmtree(TMP)
