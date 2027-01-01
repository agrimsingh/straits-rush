"""Offline baker: packs the generated photographs into one sheet and derives relief and silhouettes.

python bake.py <dir of generated images> <output dir>
Needs Pillow and numpy. Writes photo.webp and photo.json.
"""
import json, os, sys
import numpy as np
from PIL import Image, ImageFilter

SRC, OUT = sys.argv[1], sys.argv[2]
W, H, PAD = 4096, 3072, 6


def load(n):
    return Image.open(os.path.join(SRC, n + '.jpg')).convert('RGB')


def crop(im, x0, y0, x1, y1):
    w, h = im.size
    return im.crop((round(x0 * w), round(y0 * h), round(x1 * w), round(y1 * h)))


def cell(im, n, i, inset=0.0):
    x, y = i % n, i // n
    a, b = inset / n, (1 - inset) / n
    return crop(im, x / n + a, y / n + a, x / n + b, y / n + b)


def arr(im):
    return np.asarray(im, dtype=np.float32) / 255


def img(a):
    return Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8))


def blur(a, r):
    return arr(img(a).filter(ImageFilter.GaussianBlur(r)))


def grade(im, sat=0.9, gain=1.0):
    a = arr(im)
    l = (a * [0.3, 0.59, 0.11]).sum(-1, keepdims=True)
    return img((l + (a - l) * sat) * gain)


def relief(im, nx, ny):
    """Multi-scale luminance relief on an (nx+1) x (ny+1) grid, rows from the bottom."""
    l = arr(im.convert('L').resize((256, 256)))
    d = (blur(l, 3) - blur(l, 24)) * 2.5 + (blur(l, 8) - 0.5) * 0.6 + 0.5
    g = arr(img(d).resize((nx + 1, ny + 1), Image.BILINEAR))[::-1]
    return [nx, ny] + [int(v * 99) for v in g.ravel()]


items = []  # name, image, size, extra


def add(name, im, w, ht, **extra):
    items.append((name, im.resize((w, ht), Image.LANCZOS), extra))


def panel(name, im, w, h, nx=16, ny=12):
    add(name, im, w, h, h=relief(im, nx, ny))


# Stall interiors and goods.
for n, s in [('wok', 'kitchen-wok2'), ('noodle', 'kitchen-noodle'), ('prep', 'kitchen-prep'), ('drinks', 'kitchen-drinks')]:
    panel(n, grade(load(s), 0.92), 768, 576)
panel('shelves', grade(crop(load('shelves'), 0.02, 0.04, 0.98, 0.88), 0.9), 560, 490)
panel('under', grade(crop(load('under-counter'), 0.03, 0.24, 0.97, 0.88), 0.9), 640, 250, 16, 6)
# Market walls: crop, then the lines of the shelves in the source image, from the top.
WALLS = {
    'gifts': ('goods-a', (0.03, 0.03, 0.568, 0.975), [0.19, 0.54, 0.69, 0.835, 0.975]),
    'bags': ('goods-b', (0, 0.04, 1, 0.92), [0.205, 0.37, 0.545, 0.675, 0.92]),
    'wedding': ('goods-d', (0.035, 0.01, 0.97, 0.95), [0.175, 0.365, 0.52, 0.735, 0.95]),
    'toys': ('goods-e', (0.02, 0.0, 0.985, 0.88), [0.198, 0.337, 0.508, 0.697, 0.88]),
    'textiles': ('goods-f', (0.005, 0.01, 0.995, 0.935), [0.18, 0.37, 0.56, 0.745, 0.935]),
}
def skyline(im, l, cols=48):
    """Top of the goods in each column of each shelf row, as a share of the row's height."""
    a = arr(im.resize((cols * 8, 400), Image.BILINEAR))[::-1]
    out = []
    for j, v0 in enumerate(l):
        v1 = l[j - 1] - 0.015 if j else 1
        row = a[int(v0 * 400):int(v1 * 400)]
        bg = np.median(row[-max(2, len(row) // 12):].reshape(-1, 3), 0)
        m = (np.abs(row - bg).max(-1) > 0.16).reshape(len(row), cols, 8).mean(-1) > 0.5
        for i in range(cols):
            hit = np.where(m[:int(len(row) * 0.92), i])[0]
            out.append(int(np.clip((hit[-1] + 1) / len(row) if len(hit) else 0.3, 0.3, 0.92) * 99))
    return out


for n, (s, c, lines) in WALLS.items():
    im = grade(crop(load(s), *c), 0.82)
    w, h = (536, 670) if n == 'gifts' else (768, 536)
    l = [round(1 - (v - c[1]) / (c[3] - c[1]), 3) for v in lines]
    add(n, im, w, h, l=l, t=skyline(im, l))
panel('clothes', grade(crop(load('goods-c'), 0, 0.06, 1, 0.97), 0.82), 576, 396)
add('souvenirs', grade(load('souvenirs'), 0.82), 320, 568)
si = load('shelf-items')
for i in range(8):
    u, v = (i % 4) / 4, (i // 4) / 2
    add(f'item{i}', grade(crop(si, u + 0.03, v + 0.06, u + 0.22, v + 0.44), 0.8), 128, 128)
add('rowRed', grade(crop(load('vista-red'), 0.005, 0.0, 0.995, 0.86), 0.85), 896, 434)
add('rowGreen', grade(crop(load('vista-green'), 0.0, 0.02, 1.0, 0.93), 0.9), 896, 458)

# Surfaces.
sf, st = load('surfaces'), load('stacks')
for i, n in enumerate(['carton', 'crateBlue', 'crateRed', 'cabinet']):
    add(n, grade(cell(sf, 2, i, 0.02), 0.85), 192, 192)
add('rims', crop(st, 0.05, 0.12, 0.33, 0.42), 192, 192)
add('rimsRed', grade(crop(st, 0.55, 0.12, 0.85, 0.42), 0.8), 192, 192)
add('pot', crop(st, 0.0, 0.56, 0.2, 0.98), 192, 192)
panel('fabric', grade(crop(st, 0.51, 0.51, 0.99, 0.99), 0.65, 1.1), 256, 256, 6, 6)
cl = load('cloth')
for i in range(6):
    u, v = (i % 3) / 3, (i // 3) / 2
    add(f'cloth{i}', grade(crop(cl, u + 0.01, v + 0.01, u + 0.32, v + 0.49), 0.85), 96, 160)

def extend(a, tile):
    """Append `tile` to the right of `a` where the two overlap best."""
    n = tile.shape[1]
    ov = n // 10
    p = min(range(len(a[0]) - int(n * 0.45), len(a[0]) - ov), key=lambda p: ((a[:, p:p + ov] - tile[:, :ov]) ** 2).mean())
    w = np.linspace(0, 1, ov)[None, :, None]
    return np.concatenate([a[:, :p], a[:, p:p + ov] * (1 - w) + tile[:, :ov] * w, tile[:, ov:]], 1)


def shrink(im, f, N=240):
    """Make the pieces in a tray picture f times smaller, filling the frame with more of the same food."""
    a, need = arr(im.resize((N, N), Image.LANCZOS)), int(N * f)
    for _ in range(2):
        tile = a
        while a.shape[1] < need:
            a = extend(a, tile)
        a = a[:, :need].transpose(1, 0, 2)
    return img(a)


# Trays whose pictures show food larger than life on a 0.46 m tray.
SHRINK = {10: 1.4, 11: 1.3, 12: 1.5, 14: 1.5, 15: 1.9, 16: 1.3, 21: 1.25, 23: 1.5, 24: 1.25, 25: 1.3, 27: 1.4, 28: 1.6}
k = 0
for s, n, inset in [('trays', 3, 0.09), ('trays-b', 3, 0.04), ('trays-c', 3, 0.04), ('trays-d', 2, 0.04)]:
    tr = load(s)
    for i in range(n * n):
        im = cell(tr, n, i, inset)
        panel(f'tray{k}', grade(shrink(im, SHRINK[k]) if k in SHRINK else im, 0.75), 176, 176, 6, 6)
        k += 1


def disc(im):
    """Tight square around the plate in a cell."""
    a = arr(im)
    bg = np.median(np.concatenate([a[:6].reshape(-1, 3), a[-6:].reshape(-1, 3)]), 0)
    m = np.abs(a - bg).max(-1) > 0.16
    ys, xs = np.where(m.mean(1) > 0.12)[0], np.where(m.mean(0) > 0.12)[0]
    cx, cy, r = (xs[0] + xs[-1]) / 2, (ys[0] + ys[-1]) / 2, max(xs[-1] - xs[0], ys[-1] - ys[0]) / 2 * 0.97
    return im.crop((round(cx - r), round(cy - r), round(cx + r), round(cy + r)))


for k, s in enumerate('abcdef'):
    sheet = load('dishes-' + s)
    for i in range(9):
        panel(f'dish{k * 9 + i}', grade(disc(cell(sheet, 3, i)), 0.85), 192, 192, 8, 8)

# The close-up bowl: meatballs and coriander are raised where they sit in the photograph.
X0, Y0, S = 0.07, 0.08, 0.86
BALLS = [(0.405, 0.302, 0.085), (0.281, 0.401, 0.082), (0.456, 0.441, 0.085), (0.495, 0.779, 0.086)]
a = arr(crop(load('soup-hero'), X0, Y0, X0 + S, Y0 + S))
# Tone down the fried garlic and warm the broth a little.
l = (a * [0.3, 0.59, 0.11]).sum(-1, keepdims=True)
orange = np.clip((a[..., 0:1] - a[..., 1:2]) * 8 - 0.4, 0, 1)
a = l + (a - l) * (1.0 - 0.55 * orange)
a = ((a - 0.6) * 1.15 + 0.6) * [1.06, 1.05, 1.03]
soup = img(a)
N = 64
yy, xx = np.mgrid[0:N + 1, 0:N + 1] / N
a = arr(soup.resize((N + 1, N + 1), Image.BILINEAR))
hgt = blur(np.clip((a[..., 1] - a[..., 0]) * 8, 0, 1), 1) * 0.25
for cx, cy, r in BALLS:
    cx, cy, r = (cx - X0) / S, (cy - Y0) / S, r / S
    q = ((xx - cx) ** 2 + (yy - cy) ** 2) / r ** 2
    hgt = np.maximum(hgt, np.sqrt(np.clip(1 - q, 0, 1)))
add('soup', soup, 640, 640, h=[N, N] + [int(v * 99) for v in hgt[::-1].ravel()])


def cutouts(src, names, key, rows=14, size=256, sat=0.9, gain=1.0, keep=()):
    """Loft silhouettes. PARTS splits an object into pieces so that gaps between them stay open."""
    a = arr(load(src))
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    k = {'m': np.minimum(r, b) - g, 'b': b - np.maximum(r, g), 'g': g - np.maximum(r, b)}[key]
    m = k < 0.25
    cols = m.sum(0) > 2
    spans, x = [], 0
    while x < len(cols):
        if cols[x]:
            e = x
            while e < len(cols) and cols[e:e + 6].any():
                e += 1
            if e - x > 40:
                spans.append((x, e))
            x = e
        x += 1
    assert len(spans) == len(names), (src, spans)
    for n, (x0, x1) in zip(names, spans):
        if not n:
            continue
        ys = np.where(m[:, x0:x1].sum(1) > 1)[0]
        y0, y1 = ys[0], ys[-1] + 1
        c, mm = a[y0:y1, x0:x1].copy(), m[y0:y1, x0:x1].copy()
        mm = np.asarray(Image.fromarray(mm).filter(ImageFilter.MinFilter(5)))
        # Remove key spill and bleed colour outward.
        if key == 'm':
            s = np.minimum(c[..., 0], c[..., 2]) - c[..., 1]
            c[..., 2] -= np.clip(s, 0, 1)
        elif key == 'b':
            edge = ~np.asarray(Image.fromarray(mm).filter(ImageFilter.MinFilter(9))) if n in keep else np.ones_like(mm)
            c[..., 2] = np.where(edge, np.minimum(c[..., 2], np.maximum(c[..., 0], c[..., 1]) + 0.03), c[..., 2])
        else:
            c[..., 1] = np.minimum(c[..., 1], np.maximum(c[..., 0], c[..., 2]) + 0.02)
        H0, W0 = mm.shape
        for suffix, (u0, v0, u1, v1), nr, *opt in PARTS.get(n, [('', (0, 0, 1, 1), rows)]):
            i0, j0, i1, j1 = round(u0 * W0), round(v0 * H0), round(u1 * W0), round(v1 * H0)
            cc, mk = c[j0:j1, i0:i1].copy(), mm[j0:j1, i0:i1].copy()
            if opt:
                # Below this line only the middle of the body remains.
                below, l0, l1 = opt[0]
                jb = round(below * H0) - j0
                mk[jb:, :round(l0 * W0) - i0] = False
                mk[jb:, round(l1 * W0) - i0:] = False
            piece(n + suffix, cc, mk, nr, size * max(i1 - i0, j1 - j0) / max(W0, H0), sat, gain,
                  [round((i0 + i1) / 2 / H0 - W0 / 2 / H0, 3), round(1 - j1 / H0, 3), round((j1 - j0) / H0, 3)] if n in PARTS else None)


def piece(n, c, mm, rows, size, sat, gain, at):
    hh, ww = mm.shape
    prof = []
    for j in range(rows + 1):
        yc = int((1 - j / rows) * (hh - 1))
        e = hh // (rows * 2) if 0 < j < rows else 6
        band = mm[max(0, yc - e):yc + e + 1].any(0)
        xs = np.where(band)[0]
        if len(xs) == 0:
            xs = np.array([ww // 2 - 2, ww // 2 + 2])
        prof += [round(xs[0] / ww, 3), round((xs[-1] + 1) / ww, 3)]
    # Fill the background row by row, then column by column.
    idx = np.arange(ww)
    filled = np.zeros(hh, bool)
    for y in range(hh):
        xs = np.where(mm[y])[0]
        if len(xs):
            for ch in range(3):
                c[y, :, ch] = np.interp(idx, xs, c[y, xs, ch])
            filled[y] = True
    fy = np.where(filled)[0]
    for y in np.where(~filled)[0]:
        c[y] = c[fy[np.abs(fy - y).argmin()]]
    sc = size / max(ww, hh)
    extra = dict(s=prof, a=round(ww / hh, 3))
    if at:
        extra['o'] = at
    add(n, grade(img(c), sat, gain), max(32, round(ww * sc)), max(32, round(hh * sc)), **extra)


def bird(top, cut_, bottom, mid, left, right):
    return [('', (0, 0, 1, bottom), 14, (cut_, *mid)), ('L', (left[0], top, left[1], 0.99), 5), ('R', (right[0], top, right[1], 0.99), 5)]


# suffix, window in the object's box (top-left origin), rows, optional trim of the body.
PARTS = {
    'hen': bird(0.68, 0.765, 0.87, (0.33, 0.68), (0.08, 0.33), (0.65, 0.92)),
    'soyHen': bird(0.66, 0.745, 0.86, (0.3, 0.68), (0.03, 0.26), (0.72, 0.96)),
    'duck': bird(0.7, 0.765, 0.99, (0.24, 0.77), (0.0, 0.2), (0.81, 1.0)),
    'carriers': [('', (0, 0.27, 1, 0.94), 8)],
    'carriersRed': [('', (0, 0.29, 1, 0.93), 8)],
    'tote': [('', (0, 0.35, 1, 0.94), 6)],
    'pack': [('', (0, 0.11, 0.81, 0.96), 8)],
    'sauces': [('', (0, 0.5, 1, 0.92), 4)],
    'caddy': [('', (0, 0.45, 1, 0.92), 4)],
}
cutouts('hanging', ['hen', 'soyHen', 'duck', 'charSiew', 'belly'], 'm', 20)
cutouts('clutter', [None, 'carriers', 'carriersRed', 'tote', 'pack'], 'b')
cutouts('counter-items', ['sauces', 'steamer', 'cups', 'caddy', None], 'g', 10)
cutouts('chang-single', ['chang0', 'chang1', 'chang2', 'chang3'], 'b', 5, 128, 0.75, 1.08, keep=('chang0',))

# Shelf packing, tallest first.
items.sort(key=lambda t: -t[1].size[1])
sheet = np.zeros((H, W, 3), np.uint8)
meta, x, y, rowh = {}, 0, 0, 0
for n, im, extra in items:
    w, h = im.size
    if x + w + 2 * PAD > W:
        x, y, rowh = 0, y + rowh, 0
    assert y + h + 2 * PAD <= H, n
    sheet[y:y + h + 2 * PAD, x:x + w + 2 * PAD] = np.pad(np.asarray(im), ((PAD, PAD), (PAD, PAD), (0, 0)), mode='edge')
    u0, v1 = (x + PAD) / W, 1 - (y + PAD) / H
    meta[n] = dict(r=[round(v, 5) for v in (u0, v1 - h / H, u0 + w / W, v1)], **extra)
    x += w + 2 * PAD
    rowh = max(rowh, h + 2 * PAD)
os.makedirs(OUT, exist_ok=True)
Image.fromarray(sheet).save(os.path.join(OUT, 'photo.webp'), quality=82, method=6)
json.dump(meta, open(os.path.join(OUT, 'photo.json'), 'w'), separators=(',', ':'))
print(len(meta), 'images, rows used', y + rowh)
