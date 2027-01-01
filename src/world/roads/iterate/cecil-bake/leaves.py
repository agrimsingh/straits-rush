"""Packs a 4 x 4 foliage sheet from cells of the vegetation atlases, which are built from CC0 leaf scans.

  python3 leaves.py public/__cursor/assets/vegetation/atlas <out.webp>
"""
import json, math, random, sys
import numpy as np
from PIL import Image, ImageFilter

SRC, OUT = sys.argv[1:3]
C = 256
cache = {}


def cell(atlas, name):
    if atlas not in cache:
        cache[atlas] = (Image.open(f'{SRC}/{atlas}.albedo.webp').convert('RGBA'), json.load(open(f'{SRC}/{atlas}.json'))['cells'])
    im, cells = cache[atlas]
    u0, v0, u1, v1 = cells[name]['rect']; W, H = im.size
    c = im.crop((round(u0 * W), round((1 - v1) * H), round(u1 * W), round((1 - v0) * H)))
    box = c.getchannel('A').point(lambda a: 255 if a > 60 else 0).getbbox()
    return c.crop(box)


def tint(im, k):
    a = np.asarray(im).astype(np.float32)
    a[..., :3] = np.clip(a[..., :3] * np.array(k), 0, 255)
    return Image.fromarray(a.astype(np.uint8))


ASPECT = []


def fit(im, bottom=False):
    """Fills the cell; ASPECT keeps width over height for the cards."""
    out = Image.new('RGBA', (C, C))
    ASPECT.append(round(im.width / im.height, 2))
    out.alpha_composite(im.resize((C - 12, C - 12), Image.LANCZOS), (6, 6))
    return out


def tuft(seed, n=150, spread=1.3, k=(1, 1, 1)):
    """A fountain of strap leaves, drawn blade by blade from one scanned leaf."""
    R = random.Random(seed)
    blade = cell('hero-c/city', 'strap')
    S = 512
    out = Image.new('RGBA', (S, S))
    for i in range(n):
        depth = i / n
        a = (R.random() * 2 - 1) * spread
        L = int(S * R.uniform(0.55, 0.95) * (1 - 0.25 * abs(a)))
        w = int(S * R.uniform(0.022, 0.036))
        b = tint(blade.resize((w, L), Image.LANCZOS), [c * (0.55 + 0.6 * depth) * R.uniform(0.9, 1.1) for c in k])
        # bend the blade outward
        bent = Image.new('RGBA', (w + L // 2, L))
        bend = R.uniform(0.2, 0.5) * L
        for y in range(0, L, 4):
            t = 1 - y / L
            bent.paste(b.crop((0, y, w, y + 4)), (int(bend * t * t), y))
        if a < 0: bent = bent.transpose(Image.FLIP_LEFT_RIGHT); px = bent.width - w // 2
        else: px = w // 2
        pad = Image.new('RGBA', (2 * L + 8, 2 * L + 8))
        pad.paste(bent, (L + 4 - px, 4))
        rot = pad.rotate(-math.degrees(a) * 0.7, resample=Image.BICUBIC)
        x = S // 2 + int(R.gauss(0, 50)) - (L + 4); y = S - 8 - (L + 4)
        layer = Image.new('RGBA', (S, S)); layer.paste(rot, (x, y))
        out.alpha_composite(layer)
    return out.crop(out.getbbox())


def heap(seed, names, n=7, k=(1, 1, 1)):
    """Several clusters massed into one wider clump."""
    R = random.Random(seed)
    out = Image.new('RGBA', (512, 320))
    src = [cell(*q) for q in names]
    for i in range(n):
        c = R.choice(src); h = int(R.uniform(150, 210)); w = int(c.width * h / c.height)
        g = 0.7 + 0.4 * i / n
        c = tint(c.resize((w, h), Image.LANCZOS), [v * g for v in k])
        if R.random() < 0.5: c = c.transpose(Image.FLIP_LEFT_RIGHT)
        x = int((i * 0.618 % 1) * (512 - w)); y = 320 - h - int(R.uniform(0, 90) * (1 - abs(x + w / 2 - 256) / 256))
        out.alpha_composite(c, (x, max(0, y)))
    return out


T, Y, G, H = 'hero-d-corridor/leaves', 'hero-c/city', 'hero-c/shrubs', 'hero-c/leaves'
cells = [
    fit(cell(T, 'hopea-mid0')), fit(cell(T, 'hopea-mid1')), fit(cell(T, 'hopea-mid2')), fit(cell(T, 'hopea-far0')),
    fit(cell(T, 'hopea-far1')), fit(cell(T, 'sterculia-far0')),
    fit(tuft(1), True), fit(tuft(2, 150, 1.45, (1.1, 1.05, 0.85)), True),
    fit(heap(3, [(G, 'gc0'), (G, 'gc1'), (G, 'gc2')], 9), True),
    fit(heap(4, [(Y, 'turf0'), (Y, 'turf1'), (G, 'gc1')], 9), True),
    fit(cell(H, 'lod-cluster.murraya0')), fit(cell(H, 'lod-cluster.duranta0')),
    fit(cell(Y, 'lod-cluster.deep0')), fit(cell(Y, 'lod-cluster.gold0')),
    fit(cell(Y, 'lod-cluster.fern'), True), fit(cell(Y, 'lod-cluster.broad0')),
]
sheet = Image.new('RGBA', (4 * C, 4 * C))
for i, c in enumerate(cells): sheet.paste(c, ((i % 4) * C, (i // 4) * C))

# Bleed colour into clear texels so mips keep no dark fringe.
a = np.asarray(sheet).astype(np.float32)
m = (a[..., 3] > 100).astype(np.float32)
rgb = a[..., :3] * m[..., None]
mean = rgb.sum((0, 1)) / m.sum()
blur = lambda x: np.asarray(Image.fromarray(x.astype(np.uint8)).filter(ImageFilter.GaussianBlur(12))).astype(np.float32)
wsum = blur(m * 255) / 255
fillc = np.stack([blur(rgb[..., i]) for i in range(3)], -1) / np.maximum(wsum, 0.02)[..., None]
fillc = np.where(wsum[..., None] > 0.05, fillc, mean)
a[..., :3] = np.where(m[..., None] > 0, a[..., :3], np.clip(fillc, 0, 255))
Image.fromarray(a.astype(np.uint8)).save(OUT, quality=88, exact=True)
print('mean', mean, 'aspect', ASPECT)
