"""Authored textures: foliage sprites composed from CC0 leaf scans, lettering and painted boards."""
import os, math, subprocess, urllib.parse
import numpy as np
import cv2
from PIL import Image, ImageDraw, ImageFont, ImageFilter
from scipy import ndimage
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
import scene as S

OUT = os.environ.get('BAKED_ART', '/tmp/baked/art')


def font(path, weight=None, **axes):
    """An OFL font from google/fonts."""
    d = f'{S.CACHE}/fonts'; os.makedirs(d, exist_ok=True); f = f"{d}/{os.path.basename(path)}"
    if not os.path.exists(f): subprocess.run(['curl', '-sfL', '-o', f, 'https://github.com/google/fonts/raw/main/ofl/' + urllib.parse.quote(path)], check=True)
    if weight is None: return f
    g = f"{f[:-4]}-{weight}{''.join(f'-{k}{v}' for k, v in axes.items())}.ttf"
    if not os.path.exists(g):
        t = TTFont(f); instantiateVariableFont(t, {a.axisTag: (weight if a.axisTag == 'wght' else axes.get(a.axisTag, a.defaultValue)) for a in t['fvar'].axes}).save(g)
    return g


def hexc(c): return np.array([int(c[i:i + 2], 16) for i in (1, 3, 5)], np.float32) / 255


def save(name, rgb, a=None):
    os.makedirs(OUT, exist_ok=True); f = f'{OUT}/{name}.png'
    img = rgb if a is None else np.dstack([rgb, a])
    cv2.imwrite(f, (np.clip(img, 0, 1)[..., [2, 1, 0] + ([3] if a is not None else [])] * 255 + .5).astype(np.uint8)); return f


def text_mask(text, fnt, w, h, track=0., stretch=True):
    """White-on-black mask of `text` fitted to w x h pixels."""
    F = ImageFont.truetype(fnt, 300); adv = [F.getlength(c) + track * 300 for c in text]
    im = Image.new('L', (int(sum(adv)) + 400, 600)); d = ImageDraw.Draw(im); x = 100
    for c, a in zip(text, adv): d.text((x, 100), c, font=F, fill=255); x += a
    im = im.crop(im.getbbox())
    if not stretch:
        s = min(w / im.width, h / im.height); im2 = im.resize((max(1, int(im.width * s)), max(1, int(im.height * s))), Image.LANCZOS)
        im = Image.new('L', (w, h)); im.paste(im2, ((w - im2.width) // 2, (h - im2.height) // 2))
    else: im = im.resize((w, h), Image.LANCZOS)
    return np.asarray(im, np.float32) / 255


_leaves = None
def leaves(src='LeafSet024'):
    global _leaves
    if _leaves: return _leaves
    f = S.scan(src); c = cv2.imread(f['diff'])[..., ::-1].astype(np.float32) / 255; a = cv2.imread(f['alpha'], 0).astype(np.float32) / 255
    lab, n = ndimage.label(a > .5); _leaves = []
    for i, sl in enumerate(ndimage.find_objects(lab)):
        m = a[sl] * (lab[sl] == i + 1)
        if m.sum() > 2000: _leaves.append(np.dstack([c[sl], m]))
    return _leaves


class Sprite:
    def __init__(self, w, h, seed=0):
        self.w, self.h = w, h; self.c = np.zeros((h, w, 3), np.float32); self.a = np.zeros((h, w), np.float32); self.r = np.random.default_rng(seed)

    def leaf(self, x, y, L, ang, col, wid=1.):
        """Stamp a leaf with its base at x, y pointing along `ang` (radians, image space)."""
        src = leaves()[self.r.integers(len(leaves()))]; L = max(4, int(L)); W = max(3, int(L * src.shape[1] / src.shape[0] * wid))
        s = cv2.resize(src, (W, L), interpolation=cv2.INTER_AREA)
        lum = s[..., :3].mean(2, keepdims=True); m = s[..., 3] > .5
        rgb = np.clip(col * (.55 + .45 * lum / max(lum[m].mean() if m.any() else .5, .05)) * np.linspace(1.12, .8, L)[:, None, None], 0, 1)
        s = np.dstack([rgb, s[..., 3]]).astype(np.float32)
        R = int(L * 1.1) + 2; ca, sa = math.cos(ang), math.sin(ang)
        # source base (W/2, L) -> (R, R); source up -> (ca, sa)
        M = np.array([[-sa, -ca, 0], [ca, -sa, 0]], np.float32); M[:, 2] = (R, R) - M[:, :2] @ (W / 2, L)
        t = cv2.warpAffine(s, M, (2 * R, 2 * R))
        x0, y0 = int(x) - R, int(y) - R; a0, b0, a1, b1 = max(x0, 0), max(y0, 0), min(x0 + 2 * R, self.w), min(y0 + 2 * R, self.h)
        if a1 <= a0 or b1 <= b0: return
        t = t[b0 - y0:b1 - y0, a0 - x0:a1 - x0]; al = t[..., 3:]
        self.c[b0:b1, a0:a1] = self.c[b0:b1, a0:a1] * (1 - al) + t[..., :3] * al; self.a[b0:b1, a0:a1] = np.maximum(self.a[b0:b1, a0:a1], al[..., 0])

    def blade(self, pts, wid, col, root=.12):
        """Tapered ribbon through pts."""
        pts = np.asarray(pts, np.float32); d = np.gradient(pts, axis=0); d /= np.linalg.norm(d, axis=1, keepdims=True) + 1e-6; n = np.stack([-d[:, 1], d[:, 0]], 1)
        t = np.linspace(0, 1, len(pts))[:, None]; w = wid * np.sin(np.pi * np.clip(t * (1 - root) + root, 0, 1)) ** .7
        for sg, k in ((1, 1.08), (-1, .82)):
            poly = np.concatenate([pts, (pts + n * w * sg)[::-1]]).astype(np.int32)
            cv2.fillPoly(self.c, [poly], tuple(float(v) for v in np.clip(col * k, 0, 1)), cv2.LINE_AA); cv2.fillPoly(self.a, [poly], 1., cv2.LINE_AA)

    def line(self, pts, wid, col):
        p = np.asarray(pts, np.int32); cv2.polylines(self.c, [p], False, tuple(map(float, col)), wid, cv2.LINE_AA); cv2.polylines(self.a, [p], False, 1., wid, cv2.LINE_AA)

    def save(self, name):
        m = self.a > .5; idx = ndimage.distance_transform_edt(~m, return_distances=False, return_indices=True)
        return save(name, self.c[idx[0], idx[1]], self.a)


def shrub(name, base='#4d6a30', flowers=None, seed=1, n=256, trail=False, count=260):
    s = Sprite(n, n, seed); r = s.r; b = hexc(base)
    if trail:
        for i in range(7):
            x = n * (.12 + .76 * i / 6); L = n * r.uniform(.35, .95); pts = [(x + 8 * math.sin(t * 5 + i), t * L) for t in np.linspace(0, 1, 12)]
            s.line(pts, 2, b * .6)
            for j, (px, py) in enumerate(pts[:-1]):
                for sg in (-1, 1): s.leaf(px, py, n * .09 * (1 - j / 16), math.pi / 2 + sg * r.uniform(.5, 1.2), b * r.uniform(.7, 1.2))
        for i in range(60): s.leaf(r.uniform(.05, .95) * n, r.uniform(0, .15) * n, n * .1, r.uniform(0, 3.14), b * r.uniform(.7, 1.2))
    else:
        for i in range(count):
            k = i / count; a = r.uniform(0, 6.28); d = math.sqrt(r.uniform()) * n * .36
            x, y = n / 2 + d * math.cos(a), n * .55 + d * .85 * math.sin(a)
            col = b * (.45 + .75 * k) * r.uniform(.85, 1.15) * np.array([r.uniform(.9, 1.15), 1, r.uniform(.85, 1.1)])
            s.leaf(x, y, n * r.uniform(.09, .14), a + r.uniform(-.8, .8), col)
    if flowers:
        f = hexc(flowers)
        for i in range(26):
            cx, cy = r.uniform(.2, .8) * n, r.uniform(.05, .5 if trail else .7) * n + (0 if trail else .12 * n)
            for j in range(5): s.leaf(cx + r.normal(0, 6), cy + r.normal(0, 6), n * .05, r.uniform(0, 6.28), f * r.uniform(.8, 1.15), 1.3)
    return s.save(name)


def fan(name, base='#5d7a2c', seed=2, n=512):
    """Pleated fan-palm leaf, stem at the bottom centre."""
    s = Sprite(n, n, seed); r = s.r; b = hexc(base); c = np.array([n / 2, n * .8]); k = 40
    s.line([(n / 2, n), c], 8, b * .9)
    for i in range(k):
        a = -math.pi / 2 + (i / (k - 1) - .5) * 4.8 + r.normal(0, .02); L = n * .5 * (1 - .3 * abs(i / (k - 1) - .5) * 2) * r.uniform(.88, 1.02)
        t = np.linspace(0, 1, 10)[:, None]; d = np.array([math.cos(a), math.sin(a)])
        pts = c + (d * L * t) * np.array([1.0, 1.5]) + np.array([0, n * .06]) * t ** 2
        s.blade(pts, n * .034, b * r.uniform(.75, 1.15) * np.array([r.uniform(.95, 1.2), 1, .9]), .4)
    return s.save(name)


def frond(name, base='#55702c', seed=3, w=256, h=512):
    """Pinnate palm frond, base at the bottom."""
    s = Sprite(w, h, seed); r = s.r; b = hexc(base)
    for i in range(30):
        t = .08 + .9 * i / 30; y = h * (1 - t); L = w * .55 * math.sin(math.pi * (t * .8 + .15))
        for sg in (-1, 1):
            q = np.linspace(0, 1, 6)[:, None]; pts = np.hstack([w / 2 + sg * L * .85 * q, y - L * .6 * q + L * .25 * q ** 2])
            s.blade(pts, w * .022, b * r.uniform(.75, 1.2))
    s.line([(w / 2, h), (w / 2, h * .05)], 4, b * 1.1)
    return s.save(name)


def spikes(name, base='#4f6b2e', seed=4, n=256):
    s = Sprite(n, n, seed); r = s.r; b = hexc(base)
    for i in range(46):
        a = -math.pi / 2 + r.normal(0, .55); L = n * r.uniform(.5, .95); t = np.linspace(0, 1, 8)[:, None]
        c = np.array([n / 2 + r.normal(0, 8), n - 2]); d = np.array([math.cos(a), math.sin(a)])
        s.blade(c + d * L * t + np.array([0, n * .25]) * t ** 2 * abs(d[0]) * 1.5, n * .018, b * r.uniform(.6, 1.25))
    return s.save(name)


def board(name, w, h, bg, lines, fnt, fg='#e8e2d4', frame=None):
    """Painted sign: lines = [(text, y0, y1, colour or None)] in 0..1."""
    im = np.ones((h, w, 3), np.float32) * hexc(bg)
    if frame:
        e = max(2, h // 30); f = np.ones_like(im) * hexc(frame); f[e:-e, e:-e] = im[e:-e, e:-e]; im = f
    for text, y0, y1, col in lines:
        a, b = int(y0 * h), int(y1 * h); m = text_mask(text, fnt, int(w * .84), b - a, .04, False)[..., None]; x = int(w * .08)
        im[a:b, x:x + m.shape[1]] = im[a:b, x:x + m.shape[1]] * (1 - m) + hexc(col or fg) * m
    return save(name, im)
