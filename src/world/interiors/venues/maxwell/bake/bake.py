"""Offline baker: packs the generated photographs into one sheet and derives relief and silhouettes.

python bake.py <dir of generated images> <output dir>
Needs Pillow and numpy. Writes photo.webp and photo.json.
"""
import json, os, sys
import numpy as np
from PIL import Image, ImageFilter

SRC, OUT = sys.argv[1], sys.argv[2]
W, H, PAD = 4096, 3584, 8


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


def panel(name, im, w, h, nx=16, ny=12, **extra):
    add(name, im, w, h, h=relief(im, nx, ny), **extra)


# Kitchens and shelving.
for n in ['chicken', 'wok', 'noodle', 'curry', 'drinks', 'dessert']:
    panel(n, grade(load('k-' + n), 1.0), 832, 624, 20, 14)
panel('shelfA', grade(load('shelf-a'), 0.9), 640, 480)
panel('shelfB', grade(load('shelf-b'), 1.0), 640, 480)
panel('under', grade(crop(load('under2'), 0.0, 0.17, 1.0, 0.9), 1.0, 1.1), 768, 300, 16, 6)
# Chiller interiors, each cut into five equal shelf rows of about eight drinks.
for n, src, (x0, x1), edges, sat, gain in [
        ('chillA', 'chiller-c', (0.08, 0.92), [0.075, 0.19, 0.365, 0.53, 0.702, 0.905], 1.15, 1.35),
        ('chillB', 'chiller-b', (0.16, 0.71), [0.05, 0.18, 0.336, 0.494, 0.63, 0.768], 0.9, 0.95)]:
    im, out = load(src), Image.new('RGB', (320, 800))
    for i in range(5):
        out.paste(crop(im, x0, edges[i], x1, edges[i + 1]).resize((320, 160), Image.LANCZOS), (0, i * 160))
    add(n, grade(out, sat, gain), 320, 800)

sf, st = load('surfaces2'), load('stacks')
for i, n in enumerate(['cabinet', 'carton', 'crateY', 'crateG']):
    add(n, grade(cell(sf, 2, i, 0.02), 0.75), 192, 192)
add('rims', crop(st, 0.05, 0.12, 0.33, 0.42), 160, 160)
add('rimsRed', grade(crop(st, 0.55, 0.12, 0.85, 0.42), 0.75), 160, 160)
# Brushed, lightly used steel for stockpots.
rng = np.random.default_rng(5)
streak = np.repeat(blur(rng.random((8, 192)).astype(np.float32), 1.5)[4:5], 192, 0)
wear = blur(rng.random((192, 192)).astype(np.float32), 10)
wear = (wear - wear.mean()) * 14
v = np.linspace(0.66, 0.56, 192, dtype=np.float32)[:, None]
add('pot', img(np.repeat((v + (streak - 0.5) * 0.1 + wear * 0.05)[..., None], 3, -1) * [1.0, 0.99, 0.97]), 192, 192)
# Plain stock for pots, tinted per soup.
sw = blur(rng.random((128, 128)).astype(np.float32), 5)
sw = (sw - sw.mean()) * 8
fleck = blur((rng.random((128, 128)) > 0.985).astype(np.float32), 1.0)
add('stock', img(np.repeat((0.82 + sw * 0.08 - fleck * 0.5)[..., None], 3, -1)), 128, 128)
# Tray bed: a coarse moulded dimple pattern with scuffs.
yy, xx = np.mgrid[0:240, 0:320].astype(np.float32)
dimple = (np.abs(((xx + yy) / 16) % 1 - 0.5) + np.abs(((xx - yy) / 16) % 1 - 0.5)) - 0.5
scuff = blur(np.random.default_rng(3).random((240, 320)).astype(np.float32), 6)
scuff = (scuff - scuff.mean()) * 12
add('liner', img(np.repeat((0.2 + dimple * 0.16 + scuff * 0.04)[..., None], 3, -1)), 320, 240)

# Food. Each tray cell covers about 25 cm of food; each dish cell is one serving seen from above.
TRAYS = {
    'trays': 'sambalKangkong sweetSour - beeHoon friedMee - charSiew dumplings -',
    'trays2': 'whiteChicken roastChicken greens noodles - kueh curry braisedPork -',
    'trays3': 'oysterCake humJin pisang satay angKu ondeh biryani rendang wings',
    'trays4': 'braisedEgg fishballs waffle banhMi popiah tapioca braisedDuck huatKueh waKueh',
}
for src, names in TRAYS.items():
    im = load(src)
    for i, n in enumerate(names.split()):
        if n != '-':
            panel('t_' + n, grade(cell(im, 3, i, 0.05), 0.9), 192, 192, 8, 8)


def disc(im):
    """Tight square around the plate in a cell."""
    a = arr(im)
    bg = np.median(np.concatenate([a[:6].reshape(-1, 3), a[-6:].reshape(-1, 3)]), 0)
    m = np.abs(a - bg).max(-1) > 0.14
    ys, xs = np.where(m.mean(1) > 0.12)[0], np.where(m.mean(0) > 0.12)[0]
    cx, cy, r = (xs[0] + xs[-1]) / 2, (ys[0] + ys[-1]) / 2, max(xs[-1] - xs[0], ys[-1] - ys[0]) / 2 * 0.97
    return im.crop((round(cx - r), round(cy - r), round(cx + r), round(cy + r)))


DISHES = {
    'a': '- soyChickenRice roastPorkRice kwayTeow friedRice - wontonMee braisedRice xiaoLongBao',
    'b': 'laksa fishballNoodle beefNoodle banMian congee ribSoup - - curryBowl',
    'c': 'chickenRice hokkienMee kayaToast nasiLemak chickenChop - fishPorridge chendol rojak',
    'd': 'oysterCake humJin pisang popiah satay waffle angKu appam gyoza',
    'e': 'biryani padThai banhMi mongolian eggRice steamedFish kebab pepperBeef grilledFish',
    'f': 'spinachNoodle fishballSoup fishSoup fishHead lorMee mala bibimbap greenCurry mapo',
    'g': 'beancurd peanutSoup redBean iceKachang tauSuan mangoSago oysterOmelette carrotCake horFun',
    'h': 'charSiewRice duckRice choySum sprouts wontonSoup bakChorMee tomYum basilRice prata',
    'i': 'pho ramen danDan kungPao chilliCrab fishChips kimchiRice koreanChicken kimchiStew',
    'j': 'lotusSoup seafoodSoup centuryEgg bubur blackRice mungBean mangoRice freshRolls bunThit',
}
for k, names in DISHES.items():
    im = load('dishes-' + k)
    for i, n in enumerate(names.split()):
        if n != '-':
            d = grade(disc(cell(im, 3, i)), 0.92)
            # Mean colour of the serving, used to tint the stock in its pot.
            mean = arr(d.resize((96, 96)))[28:68, 28:68].reshape(-1, 3).mean(0)
            panel('d_' + n, d, 192, 192, 6, 6, c=int(''.join('%02x' % int(q * 255) for q in mean), 16))

# The close-up bowl is assembled from parts: broth, two lettuce leaves and fishball skin.
parts = load('soup-parts')
# Noodles sit under a clear, lightly tinted broth.
br = arr(grade(cell(parts, 2, 0, 0.02), 0.55))
add('broth', img(br * 0.62 + np.array([0.68, 0.62, 0.5]) * 0.38), 448, 448)
add('fishball', grade(cell(parts, 2, 3, 0.25), 1.0, 1.0), 96, 96)


def keyed(a, key, thr=0.25):
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    k = {'m': np.minimum(r, b) - g, 'b': b - np.maximum(r, g), 'g': g - np.maximum(r, b)}[key]
    return k < thr


def fill(c, mm, key):
    """Remove key spill and bleed colour outward, row by row then column by column."""
    c = c.copy()
    mm = np.asarray(Image.fromarray(mm).filter(ImageFilter.MinFilter(5)))
    if key == 'm':
        s = np.minimum(c[..., 0], c[..., 2]) - c[..., 1]
        c[..., 2] -= np.clip(s, 0, 1)
    elif key == 'b':
        c[..., 2] = np.minimum(c[..., 2], np.maximum(c[..., 0], c[..., 1]) + 0.03)
    else:
        c[..., 1] = np.minimum(c[..., 1], np.maximum(c[..., 0], c[..., 2]) + 0.02)
    hh, ww = mm.shape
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
    return c, mm


def silhouette(n, c, mm, key, rows, size=256):
    c, mm = fill(c, mm, key)
    hh, ww = mm.shape
    prof = []
    for j in range(rows + 1):
        yc = int((1 - j / rows) * (hh - 1))
        e = max(4, hh // (rows * 2)) if 0 < j < rows else 8
        band = mm[max(0, yc - e):yc + e + 1].mean(0) > 0.5
        xs = np.where(band)[0]
        if len(xs) == 0:
            xs = np.array([ww // 2 - 2, ww // 2 + 2])
        prof += [round(xs[0] / ww, 3), round((xs[-1] + 1) / ww, 3)]
    sc = size / max(ww, hh)
    add(n, img(c), max(32, round(ww * sc)), max(32, round(hh * sc)), s=prof, a=round(ww / hh, 3))


for i, n, turn in [(1, 'leafA', -40), (2, 'leafB', 40)]:
    # Stand each leaf upright with its stem at the bottom.
    a = arr(cell(parts, 2, i, 0.02).rotate(turn, Image.BICUBIC, expand=True, fillcolor=(230, 60, 140)))
    m = a[..., 1] > a[..., 0] * 0.92
    ys, xs = np.where(m.sum(1) > 3)[0], np.where(m.sum(0) > 3)[0]
    sl = (slice(ys[0], ys[-1] + 1), slice(xs[0], xs[-1] + 1))
    silhouette(n, a[sl], m[sl], 'm', 24, 256)

# Props. Only solid bodies are lofted or clad; handles, legs, wheels and bottles are modelled separately.
# Each entry: name, source, key, box in a 1024 x 576 frame, silhouette rows (0 for a plain skin).
PROPS = [
    # Poultry is cut where the legs part from the body; each leg and tail is its own piece.
    ('hen', 'hanging', 'm', (40, 118, 245, 362), 10),
    ('henLeg', 'hanging', 'm', (60, 366, 109, 442), 5),
    ('henTail', 'hanging', 'm', (112, 362, 172, 400), 3),
    ('soyHen', 'hanging', 'm', (260, 120, 448, 356), 10),
    ('soyHenLeg', 'hanging', 'm', (270, 360, 312, 450), 5),
    ('soyHenTail', 'hanging', 'm', (320, 356, 386, 402), 3),
    ('duck', 'hanging', 'm', (466, 100, 648, 364), 10),
    ('duckLeg', 'hanging', 'm', (464, 376, 500, 444), 5),
    ('duckTail', 'hanging', 'm', (512, 364, 604, 452), 4),
    ('charSiew', 'hanging', 'm', (675, 94, 772, 470), 8),
    ('belly', 'hanging', 'm', (826, 142, 946, 440), 0),
    ('steamer', 'counter-items', 'g', (280, 215, 420, 405), 0),
    ('basket', 'counter-items', 'g', (52, 312, 210, 398), 0),
    ('caddy', 'counter-items', 'g', (612, 300, 762, 412), 0),
    ('bucket', 'floor-items', 'm', (62, 300, 150, 415), 0),
    ('tub', 'floor-items', 'm', (215, 205, 356, 275), 0),
    ('sack', 'floor-items', 'm', (388, 152, 584, 422), 8),
    ('wheelie', 'floor-items', 'm', (628, 222, 746, 410), 0),
    ('trayStack', 'floor-items', 'm', (812, 185, 974, 400), 0),
    ('boxes', 'counter-items2', 'b', (250, 215, 370, 365), 0),
    ('cooker', 'counter-items2', 'b', (415, 300, 555, 400), 0),
    ('jar', 'counter-items2', 'b', (168, 350, 214, 420), 0),
    ('basketY', 'counter-items2', 'b', (612, 365, 785, 428), 0),
    ('carriers', 'counter-items2', 'b', (840, 265, 960, 420), 0),
    ('pack', 'bags2', 'g', (62, 196, 230, 436), 10),
    ('tote', 'bags2', 'g', (280, 250, 456, 432), 0),
    ('trolley', 'bags2', 'g', (502, 222, 626, 412), 0),
    ('carriersRed', 'bags2', 'g', (690, 260, 800, 410), 0),
    ('cups', 'bags2', 'g', (872, 215, 955, 430), 0),
]
cache = {}
for n, src, key, (x0, y0, x1, y1), rows in PROPS:
    a = cache.setdefault(src, arr(load(src)))
    H0, W0 = a.shape[:2]
    c = a[round(y0 / 576 * H0):round(y1 / 576 * H0), round(x0 / 1024 * W0):round(x1 / 1024 * W0)]
    m = keyed(c, key)
    if rows:
        ys, xs = np.where(m.sum(1) > 2)[0], np.where(m.sum(0) > 2)[0]
        sl = (slice(ys[0], ys[-1] + 1), slice(xs[0], xs[-1] + 1))
        silhouette(n, c[sl], m[sl], key, rows, 64 if rows < 6 else 224)
    else:
        c, _ = fill(c, m, key)
        if n == 'carriersRed':
            c = arr(grade(img(c), 0.7))
        hh, ww = c.shape[:2]
        sc = min(1.5, 192 / max(ww, hh))
        add(n, img(c), max(48, round(ww * sc)), max(48, round(hh * sc)), a=round(ww / hh, 3))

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
