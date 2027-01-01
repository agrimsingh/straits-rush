"""Draws the plaster and sign tiles of the Airview Building and packs them.

    python tiles.py <data dir>        (needs numpy, scipy, PIL)
"""
import json, os, sys, tempfile, shutil
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage as nd

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../sculpt'))
import pack

rng = np.random.default_rng(1924)
TMP = tempfile.mkdtemp()
META = {}
FONTS = {
    'serif': ['/System/Library/Fonts/Supplemental/Times New Roman.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf'],
    'serifb': ['/System/Library/Fonts/Supplemental/Georgia Bold.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf'],
    'sans': ['/System/Library/Fonts/Supplemental/Arial Bold.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'],
    'zh': ['/System/Library/Fonts/Supplemental/Songti.ttc', '/usr/share/fonts/opentype/noto/NotoSerifCJK-Bold.ttc'],
    'ko': ['/System/Library/Fonts/Supplemental/AppleMyungjo.ttf', '/usr/share/fonts/opentype/noto/NotoSerifCJK-Bold.ttc'],
    'kob': ['/System/Library/Fonts/AppleSDGothicNeo.ttc', '/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc'],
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



def plaster():
    H = W = 256
    n = noise(H, W, 30) * 0.012 + noise(H, W, 6) * 0.006
    col = np.repeat((0.5 * (1 + n))[..., None], 3, 2)
    save('plaster', col, 0.5 + noise(H, W, 3) * 0.03, 0.86, (4.0, 4.0), 0.002, linear=True, map='world')


def bay():
    """One window column from the cornice (5.0 m) to the balcony (15.95 m): faint grime and contact occlusion."""
    W, H = 144, 540
    y, x = np.mgrid[0:H, 0:W].astype(float)
    X, Y = ((x + 0.5) / W - 0.5) * 2.9, 15.95 - (y + 0.5) / H * 10.95
    dx = np.abs(X)

    def box(hw, y0, y1):
        return np.hypot(np.maximum(dx - hw, 0), np.maximum(np.maximum(y0 - Y, Y - y1), 0))

    def below(hw, y0, fall):
        return np.clip((hw - dx) / 0.25, 0, 1) * (Y < y0) * np.exp(-np.maximum(y0 - Y, 0) / fall)
    dist = np.minimum.reduce([box(0.8, 5.75, 8.3), box(0.8, 9.75, 11.9), box(0.92, 9.55, 9.77), box(0.8, 13.55, 15.15),
                              np.maximum(13.3 - Y, 0) + 9 * (Y > 13.4), np.maximum(Y - 13.55, 0) + 9 * (Y < 13.5),
                              np.maximum(15.7 - Y, 0), np.maximum(Y - 5.0, 0)])
    ao = 1 - 0.45 * np.exp(-dist / 0.1)
    ao *= 1 - 0.25 * np.exp(-np.maximum(15.8 - Y, 0) / 0.6)
    st = nd.gaussian_filter(rng.standard_normal((H, W)), (14, 2))
    st = np.clip(0.6 + 0.4 * st / st.std(), 0, 1.5)
    dirt = (0.07 * below(0.85, 5.75, 0.3) + 0.09 * below(0.95, 9.55, 0.45) + 0.06 * below(9, 13.3, 0.4)) * st
    v = 0.5 * (1 - dirt) * (1 + noise(H, W, 25, False) * 0.01)
    col = np.dstack([v, v * (1 - dirt * 0.1), v * (1 - dirt * 0.3)])
    save('bay', col, np.full_like(v, 0.5), 0.86, (2.9, 10.95), 0.0, ao=ao, linear=True)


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


WALLC = (188, 188, 188)


def names():
    a = Art(640, 64, WALLC)
    t = 'AIRVIEW BUILDING'
    F = font(52 * S, 'serif')
    ws = [a.d.textlength(ch, font=F) / S for ch in t]
    gap = (620 - sum(ws)) / (len(t) - 1); x = 10
    for ch, w in zip(t, ws):
        a.text((x + w / 2 + 1.5, 34), ch, 52, (90, 90, 90), 'serif', stroke=2)
        a.text((x + w / 2, 32), ch, 52, (140, 136, 128), 'serif', stroke=2)
        x += w + gap
    a.done('name', (4.9, 0.5), rough=0.86, tinted=True)
    a = Art(256, 48, WALLC)
    for i, ch in enumerate('天一景大厦'):
        a.text((28 + i * 50 + 1, 25), ch, 34, (90, 90, 90), 'zh', stroke=3)
        a.text((28 + i * 50, 24), ch, 34, (140, 136, 128), 'zh', stroke=3)
    a.done('namezh', (2.1, 0.4), rough=0.86, tinted=True)


def signs():
    red, gold = (128, 26, 28), (222, 178, 92)
    a = Art(256, 108, red)
    a.shape('rectangle', (0, 0, 256, 108), red, 25)
    a.d.rectangle((5 * S, 5 * S, 251 * S, 103 * S), outline=gold, width=2 * S)
    a.text((128, 46), '황실', 64, gold, 'ko', stroke=4)
    a.text((128, 90), 'HWANG SIL KOREAN RESTAURANT', 13, gold, 'serifb', maxw=220)
    a.done('hwang', (1.7, 0.72), True)
    a = Art(96, 192, red)
    a.shape('rectangle', (0, 0, 96, 192), red, 25)
    a.d.rectangle((4 * S, 4 * S, 92 * S, 188 * S), outline=gold, width=2 * S)
    a.text((48, 58), '황', 62, gold, 'ko', stroke=4); a.text((48, 128), '실', 62, gold, 'ko', stroke=4)
    a.done('hwangv', (0.75, 1.5), True)
    a = Art(256, 114, (30, 26, 24))
    a.text((128, 38), '地茂馆', 58, (226, 190, 130), 'zh', stroke=4)
    a.text((128, 80), 'MOUTH', 24, (226, 190, 130), 'serifb')
    a.text((128, 101), 'RESTAURANT', 14, (226, 190, 130), 'serifb')
    a.done('mouth', (1.9, 0.85), True)
    a = Art(224, 112, (236, 236, 232))
    a.shape('rectangle', (0, 0, 224, 112), (236, 236, 232), 150)
    a.shape('ellipse', (22, 26, 66, 70), (190, 40, 50), 150)
    a.text((118, 50), '미미', 44, (40, 40, 44), 'kob', 60, stroke=2)
    a.text((182, 58), 'MIMI', 20, (40, 40, 44), 'sans', 60)
    a.text((112, 90), 'KOREAN BBQ RESTAURANT', 12, (90, 90, 90), 'sans', 80, maxw=190)
    a.done('mimi', (1.6, 0.8), True)
    a = Art(224, 98, (236, 234, 228))
    a.shape('rectangle', (0, 0, 224, 98), (236, 234, 228), 150)
    a.text((112, 38), 'Hyang Yeon', 30, (50, 90, 60), 'serifb', 60, maxw=200)
    a.text((112, 72), 'Korean BBQ Restaurant', 15, (170, 50, 45), 'sans', 80, maxw=200)
    a.done('hyang', (1.6, 0.7), True)


def food(a, cx, cy, r):
    a.shape('ellipse', (cx - r, cy - r, cx + r, cy + r), (225, 220, 210))
    a.shape('ellipse', (cx - r * .8, cy - r * .8, cx + r * .8, cy + r * .8), (150, 60, 30))
    for _ in range(26):
        t, q = rng.uniform(0, 6.28), r * .65 * np.sqrt(rng.uniform())
        x, y, s = cx + q * np.cos(t), cy + q * np.sin(t), r * rng.uniform(.1, .22)
        c = [(190, 90, 40), (120, 45, 25), (210, 150, 70), (90, 120, 50), (170, 40, 30)][rng.integers(5)]
        a.shape('ellipse', (x - s, y - s * .7, x + s, y + s * .7), c)


def posters():
    a = Art(80, 200, (150, 60, 36)); food(a, 40, 70, 34)
    for i in range(4): a.shape('rectangle', (14, 125 + i * 14, 66 - (i % 2) * 14, 131 + i * 14), (230, 200, 160))
    a.done('dish', (0.5, 1.25))
    for name, bg in (('ban1', (40, 34, 32)), ('ban2', (120, 36, 32))):
        a = Art(80, 240, bg)
        a.shape('rectangle', (12, 12, 68, 24), (235, 225, 210))
        for j in range(3):
            for i in range(2): food(a, 22 + i * 36, 52 + j * 42, 16)
        for i in range(5): a.shape('rectangle', (12, 170 + i * 12, 68 - (i % 3) * 10, 175 + i * 12), (220, 210, 200))
        a.done(name, (0.6, 1.8), rough=0.6)


plaster(); bay(); names(); signs(); posters()


def endwall():
    """The northwest end wall, 11.3 m wide and 22 m high: rain streaks under the eaves and sills, splash at the foot."""
    W, H, L, T = 180, 352, 11.3, 22.0
    y, x = np.mgrid[0:H, 0:W].astype(float)
    X, Y = (x + 0.5) / W * L, T - (y + 0.5) / H * T
    i = X / 1.3124
    eave = 19.1 + 0.42 * (np.minimum(i, 8.8 - i) + 0.9)
    c = L - 2.4
    dx = np.abs(X - c)
    st = nd.gaussian_filter(rng.standard_normal((H, W)), (10, 2.2))
    st = np.clip(0.55 + 0.45 * st / st.std(), 0, 1.6)
    under = np.maximum(eave - Y, 0)
    dirt = 0.08 * np.exp(-under / 1.6) * st
    ao = 1 - 0.35 * np.exp(-under / 0.5)
    for y0, h in ((5.75, 2.55), (9.75, 1.6), (13.55, 1.6), (16.9, 1.5)):
        d = np.hypot(np.maximum(dx - 0.7, 0), np.maximum(np.maximum(y0 - 0.12 - Y, Y - y0 - h), 0))
        ao *= 1 - 0.4 * np.exp(-d / 0.12)
        dirt += 0.12 * np.clip((0.8 - dx) / 0.3, 0, 1) * (Y < y0) * np.exp(-np.maximum(y0 - Y, 0) / 0.9) * st
    dirt += 0.16 * np.exp(-Y / 1.1) * (0.7 + 0.3 * st)
    dirt += 0.06 * np.exp(-np.abs(X - (L - 0.6)) / 0.35) * st
    dirt += 0.025 * np.clip(noise(H, W, 14, False), 0, 3)
    v = 0.5 * (1 - dirt) * (1 + noise(H, W, 20, False) * 0.015)
    col = np.dstack([v, v * (1 - dirt * 0.12), v * (1 - dirt * 0.35)])
    save('endwall', col, np.full_like(v, 0.5), 0.88, (L, T), 0.0, ao=ao, linear=True)


endwall()
json.dump(META, open(f'{TMP}/tiles.json', 'w'))
pack.main(TMP, sys.argv[1], 1024)
shutil.rmtree(TMP)
