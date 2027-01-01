"""Packs the atlas of the satay stalls and dining tables on the Lau Pa Sat approach.
python3 satay.py ASSETS OUT_DIR   (needs Pillow and numpy)
ASSETS is public/__cursor/assets. Kitchens, food and stock come from the generated sheets of the Lau Pa Sat hall
(landmarks/lau-pa-sat/hero.webp) and of the Maxwell and Chinatown Complex interiors, and from the CC0 menu
photographs in landmarks/lau-pa-sat/photos.webp. Signs, menus and the grill bed are drawn here; every name is generic.
Writes satay.webp and satay.json.
"""
import re
import json, math, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

A, OUT = sys.argv[1:3]
os.makedirs(OUT, exist_ok=True)
W_, H_ = 1536, 1536
F = '/System/Library/Fonts/'
FONTS = {
    'black': (F + 'Supplemental/Arial Black.ttf', 0), 'boldit': (F + 'Supplemental/Arial Bold Italic.ttf', 0),
    'bold': (F + 'Supplemental/Arial Bold.ttf', 0), 'narrow': (F + 'Supplemental/Arial Narrow Bold.ttf', 0),
    'narrowit': (F + 'Supplemental/Arial Narrow Bold Italic.ttf', 0), 'din': (F + 'Supplemental/DIN Condensed Bold.ttf', 0),
    'dinalt': (F + 'Supplemental/DIN Alternate Bold.ttf', 0), 'futura': (F + 'Supplemental/Futura.ttc', 2),
    'futurac': (F + 'Supplemental/Futura.ttc', 4), 'gill': (F + 'Supplemental/GillSans.ttc', 1),
    'rock': (F + 'Supplemental/Rockwell.ttc', 2), 'serif': (F + 'Supplemental/Georgia Bold.ttf', 0),
    'serifit': (F + 'Supplemental/Georgia Bold Italic.ttf', 0), 'avenir': (F + 'Avenir Next.ttc', 8),
    'avenirc': (F + 'Avenir Next Condensed.ttc', 8), 'avenirci': (F + 'Avenir Next Condensed.ttc', 9),
    'treb': (F + 'Supplemental/Trebuchet MS Bold.ttf', 0), 'impact': (F + 'Supplemental/Impact.ttf', 0),
    'song': (F + 'Supplemental/Songti.ttc', 0), 'hei': (F + 'Hiragino Sans GB.ttc', 2), 'hand': (F + 'MarkerFelt.ttc', 1), 'chalk': (F + 'Supplemental/Chalkboard.ttc', 1),
}

def font(k, px):
    p, i = FONTS[k]
    return ImageFont.truetype(p, int(px), index=i)


def text_layer(s, k, px, track=0.0, shear=0.0):
    f = font(k, px)
    w = int(sum(f.getlength(c) for c in s) + track * px * len(s) + px * 2)
    h = int(px * 2)
    m = Image.new('L', (w, h), 0)
    d = ImageDraw.Draw(m)
    if track == 0:
        d.text((px // 2, px // 3), s, font=f, fill=255)
    else:
        x = px // 2
        for c in s:
            d.text((x, px // 3), c, font=f, fill=255)
            x += f.getlength(c) + track * px
    if shear:
        m = m.transform(m.size, Image.AFFINE, (1, shear, -shear * h * 0.6, 0, 1, 0), Image.BICUBIC)
    return m.crop(m.getbbox())


def put(cell, s, k, box, col, track=0.0, shear=0.0, align='c', stretch=1.0):
    x0, y0, x1, y1 = box
    m = text_layer(s, k, 200, track, shear)
    sc = min((x1 - x0) / (m.width * stretch), (y1 - y0) / m.height)
    m = m.resize((max(1, int(m.width * sc * stretch)), max(1, int(m.height * sc))), Image.LANCZOS)
    x = {'c': (x0 + x1 - m.width) / 2, 'l': x0, 'r': x1 - m.width}[align]
    cell.paste(Image.new('RGB', m.size, col), (int(x), int((y0 + y1 - m.height) / 2)), m)
    return (x, (y0 + y1 - m.height) / 2, x + m.width, (y0 + y1 + m.height) / 2)


def noise(h, w, scale, seed, aniso=1.0):
    """Tileable value noise in 0..1."""
    r = np.random.default_rng(seed)
    gh, gw = max(2, int(h / scale)), max(2, int(w / (scale * aniso)))
    g = r.random((gh, gw)).astype(np.float32)
    y = np.arange(h) * gh / h; x = np.arange(w) * gw / w
    y0 = np.floor(y).astype(int); x0 = np.floor(x).astype(int)
    fy = (y - y0)[:, None]; fx = (x - x0)[None, :]
    fy = fy * fy * (3 - 2 * fy); fx = fx * fx * (3 - 2 * fx)
    y1 = (y0 + 1) % gh; x1 = (x0 + 1) % gw
    a = g[y0][:, x0]; b = g[y0][:, x1]; c = g[y1][:, x0]; d = g[y1][:, x1]
    return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy


def fbm(h, w, scale, seed, oct=4, aniso=1.0):
    o = np.zeros((h, w), np.float32); t = 0
    for i in range(oct):
        a = 0.5 ** i; o += a * noise(h, w, max(2, scale / 2 ** i), seed + i * 31, aniso); t += a
    return o / t


def age(cell, seed, k=1.0):
    """Sun fade, faint streaks and grime toward the lower edge of a printed panel."""
    a = np.asarray(cell).astype(np.float32) / 255
    h, w, _ = a.shape
    n = fbm(h, w, 90, seed); s = fbm(h, w, 10, seed + 5, 2, 0.25)
    v = np.linspace(0, 1, h)[:, None]
    lum = a.mean(2, keepdims=True)
    a = lum + (a - lum) * (1 - 0.10 * k)
    a = a * (0.95 + 0.08 * n[..., None])
    streak = np.clip((s - 0.55) * 3, 0, 1)[..., None] * (1 - v[..., None]) * 0.06 * k
    grime = (np.clip((v - 0.72) / 0.28, 0, 1) * (0.5 + n))[..., None] * 0.22 * k
    a = a * (1 - streak) * (1 - grime) + grime * np.array([0.10, 0.09, 0.08])
    return Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8))

def sheet(n):
    return Image.open(f'{A}/interiors/{n}/photo.webp').convert('RGB'), json.load(open(f'{A}/interiors/{n}/photo.json'))


C, M = sheet('chinatown-complex'), sheet('maxwell')


def crop(S, k, win=(0, 0, 1, 1)):
    """Window in 0..1 with v down."""
    im, d = S; r = d[k]['r']; w, h = im.size
    x0, y0, x1, y1 = r[0] * w, (1 - r[3]) * h, r[2] * w, (1 - r[1]) * h
    cw, ch = x1 - x0, y1 - y0
    return im.crop((round(x0 + win[0] * cw), round(y0 + win[1] * ch), round(x0 + win[2] * cw), round(y0 + win[3] * ch)))


def fit(im, w, h):
    """Centre crop to the aspect, then resize."""
    a = w / h
    if im.width / im.height > a:
        cw = im.height * a; im = im.crop((int((im.width - cw) / 2), 0, int((im.width + cw) / 2), im.height))
    else:
        ch = im.width / a; im = im.crop((0, int((im.height - ch) / 2), im.width, int((im.height + ch) / 2)))
    return im.resize((w, h), Image.LANCZOS)


CUTS = {'row', 'item', 'stock', 'fruit', 'ladles', 'hang', 'table', 'sack', 'carriers', 'heap'}
cells = []  # (group, image)


def add(group, im):
    im = im.convert('RGBA')
    if group not in CUTS: im.putalpha(255)
    cells.append((group, im))


def cutout(S, k, h):
    """Silhouette of a photographed object as an alpha cut-out."""
    p = S[1][k]; s = p['s']; n = len(s) // 2
    w = max(24, round(h * p['a']))
    im = crop(S, k).resize((w, h), Image.LANCZOS)
    L = [(s[j * 2] * w * 2, (1 - j / (n - 1)) * h * 2) for j in range(n)]
    R = [(s[j * 2 + 1] * w * 2, (1 - j / (n - 1)) * h * 2) for j in range(n)][::-1]
    m = Image.new('L', (w * 2, h * 2), 0); ImageDraw.Draw(m).polygon(L + R, fill=255)
    im = im.convert('RGBA'); im.putalpha(m.resize((w, h), Image.LANCZOS))
    return im


def canvas(seed, w=256, h=128):
    """Weathered canvas, tinted in the game."""
    n = fbm(h, w, 60, seed); f = fbm(h, w, 8, seed + 3, 2, 4)
    x = np.arange(w)[None, :]; y = np.linspace(0, 1, h)[:, None]
    v = .86 + .14 * n + .06 * (f - .5)
    v = v - .12 * (np.abs(((x + 32) % 64) - 32) < 1.5)
    v = v * (1 - .12 * np.clip((y - .7) / .3, 0, 1))
    return Image.fromarray((np.clip(np.repeat(v[..., None], 3, 2), 0, 1) * 255).astype(np.uint8))


def dish(k, w, h):
    c = crop(M, 'd_' + k)
    return fit(c.crop((int(c.width * .14), int(c.height * .14), int(c.width * .86), int(c.height * .86))), w, h)



# ---- the generated sheet of the hall
L = f'{A}/landmarks/lau-pa-sat/'
HERO = Image.open(L + 'hero.webp').convert('RGB')
MASK = Image.open(L + 'hero-mask.webp').convert('L').resize(HERO.size)
PHOTOS = Image.open(L + 'photos.webp').convert('RGB')
MAP = {k: [int(v) for v in r.split(',')] for k, r in re.findall(r"'([^']+)': \[([\d, ]+)\]", open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../../../landmarks/lau-pa-sat/heromap.ts')).read())}
HK = HERO.width / 4096


def hero(k, win=(0, 0, 1, 1), cut=False):
    x, y, w, h = [v * HK for v in MAP[k]]
    b = (round(x + win[0] * w), round(y + win[1] * h), round(x + win[2] * w), round(y + win[3] * h))
    c = HERO.crop(b)
    if cut:
        c = c.convert('RGBA'); c.putalpha(MASK.crop(b))
    return c


def tall(im, h):
    return im.resize((max(8, round(im.width * h / im.height)), h), Image.LANCZOS)


def wide(im, w):
    return im.resize((w, max(8, round(im.height * w / im.width))), Image.LANCZOS)


def calm(im, sat=0.75, k=0.92):
    a = np.asarray(im.convert('RGB')).astype(np.float32); l = a.mean(2, keepdims=True)
    return Image.fromarray(np.clip((l + (a - l) * sat) * k, 0, 255).astype(np.uint8))


def photo(i):
    """One of the CC0 menu photographs."""
    x, y = (i % 8) * 256, (i // 8) * 192
    return PHOTOS.crop((x + 6, y + 6, x + 250, y + 186))


def food(k, w, h):
    return fit(photo(k), w, h) if isinstance(k, int) else dish(k, w, h)


# Back of the stalls.
for k in ('d-wok', 'd-drinks', 'd-curry'):
    add('kitchen', fit(hero(k), 288, 162))
add('kitchen', fit(crop(M, 'shelfB'), 288, 162))
add('under', wide(crop(M, 'under'), 320))
add('under', fit(crop(M, 'drinks', (0, .72, 1, 1)), 320, 125))
add('chiller', hero('chiller').resize((110, 248), Image.LANCZOS))
add('steel', fit(hero('steel'), 192, 108))
add('cabinet', crop(M, 'cabinet').resize((128, 128), Image.LANCZOS))
add('mosaic', fit(hero('c-mosaic'), 256, 128))
add('canvas', canvas(11))

# Rows of stock on shelves and counters.
for k, u in (('band-c:0', 0), ('band-c:1', .5), ('band-a:1', 0), ('band-d:0', 0), ('band-d:0', .5), ('band-d:1', .5)):
    add('row', wide(hero(k, (u, 0, u + .5, 1), True), 256))
for k in ('x-sauce-bottles:0', 'x-bowls:0', 'shelf-a:2', 'shelf-a:4', 'shelf-b:8', 'shelf-b:9', 'shelf-a:1', 'shelf-a:6'):
    add('item', tall(hero(k, cut=True), 80))
for k in ('x-crates:0', 'shelf-c:8', 'shelf-b:6'):
    add('stock', tall(hero(k, cut=True), 112))
add('fruit', tall(hero('x-fruit:0', cut=True), 128))
add('ladles', tall(hero('x-ladles:0', cut=True), 112))
for k in ('x-plastic-bags:0', 'hang-utensils:7', 'hang-utensils:8'):
    add('hang', tall(hero(k, cut=True), 112))
for i in (4, 6, 7, 8, 9, 10, 11):
    add('table', tall(hero(f'table-food:{i}', cut=True), 64))
add('sack', cutout(M, 'sack', 128))
add('carriers', cutout(C, 'carriers', 80))

# Trays and plates seen from above.
for k in ('t_satay', 't_wings', 't_tapioca', 't_friedMee', 't_roastChicken', 't_sambalKangkong', 't_curry', 't_rendang'):
    add('tray', crop(M, k).resize((112, 112), Image.LANCZOS))
for k in ('d_satay', 'd_koreanChicken', 'd_chilliCrab', 'd_oysterOmelette', 'd_satay', 'd_rojak'):
    add('plate', crop(M, k).resize((96, 96), Image.LANCZOS))
for k in ('crateG', 'crateY', 'trayStack'):
    add('crate', calm(crop(M, k).resize((80, 80), Image.LANCZOS), .5, .8))
add('carton', crop(M, 'carton').resize((80, 96), Image.LANCZOS))
add('boxes', calm(crop(M, 'boxes').resize((80, 96), Image.LANCZOS), 1, .8))
add('cups', crop(M, 'cups').resize((72, 96), Image.LANCZOS))
add('pot', crop(M, 'cooker').resize((96, 72), Image.LANCZOS))
add('tub', calm(crop(M, 'tub').resize((96, 48), Image.LANCZOS), 1, .8))


def grill(seed, w=288, h=96):
    """Long charcoal grill from above: embers under rows of skewers whose sticks overhang one edge."""
    r = np.random.default_rng(seed)
    n = fbm(h, w, 14, seed, 3); m = fbm(h, w, 5, seed + 9, 2)
    heat = np.clip((n - .42) * 3.2, 0, 1) * (0.5 + m)
    bed = np.stack([40 + 215 * heat, 34 + 90 * heat ** 1.6, 30 + 20 * heat ** 3], -1) * (0.7 + 0.5 * m[..., None])
    im = Image.fromarray(np.clip(bed, 0, 255).astype(np.uint8))
    src = crop(M, 't_satay')
    x = 0
    while x < w:
        u = int(r.integers(0, 60)); t = src.crop((u, 30, u + 120, 150)).resize((96, 96), Image.LANCZOS)
        if r.random() < .5: t = t.transpose(Image.FLIP_LEFT_RIGHT)
        a = np.asarray(t).astype(np.float32) * r.uniform(.85, 1.08)
        if seed % 2: a = a * np.array([1.0, .82, .72])
        im.paste(Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)), (x, 10 + int(r.integers(0, 8))))
        x += 92
    d = ImageDraw.Draw(im)
    for i in range(0, w, 7):
        xx = i + int(r.integers(0, 3)); d.line((xx, 104, xx + int(r.integers(-3, 4)), h), fill=(196, 170, 120), width=2)
    return im


add('grill', grill(2)); add('grill', grill(3))


def skewers(seed, w=256, h=80):
    """Skewers heaped on a tray, seen from the side."""
    S = 2; W, H = w * S, h * S; r = np.random.default_rng(seed)
    src = crop(M, 't_satay').rotate(90, expand=True).resize((160, 160))
    c = Image.new('RGBA', (W, H), (120, 70, 30, 0))
    for row in range(4):
        y = H - 34 - row * 30; inset = row * 46
        for x in range(inset, W - inset - 100, 90):
            u = int(r.integers(0, 60)); t = src.crop((u, 20 + row * 30, u + 100, 54 + row * 30)).resize((130, 40))
            m = Image.new('L', t.size, 0); ImageDraw.Draw(m).rounded_rectangle((0, 2, 129, 38), 16, fill=255)
            c.paste(t, (x + int(r.integers(-8, 8)), y), m)
    d = ImageDraw.Draw(c)
    for i in range(26):
        x = int(r.integers(20, W - 60)); y = int(r.integers(70, H - 10)); s = -1 if x < W / 2 else 1
        d.line((x, y, x + s * 60, y + int(r.integers(-14, 10))), fill=(205, 180, 130, 255), width=4)
    return c.resize((w, h), Image.LANCZOS)


add('heap', skewers(1)); add('heap', skewers(4))

# ---- signs
INK, CREAM, OCHRE, BRICK, NAVY, GREEN = (34, 32, 32), (226, 216, 196), (206, 150, 58), (138, 40, 32), (36, 52, 86), (34, 78, 62)


def valance(t, bg, fg, seed, w=320, h=56):
    """Lettering printed on the hem of a gazebo."""
    S = 2; W, H = w * S, h * S
    c = Image.new('RGB', (W, H), bg)
    put(c, t, 'avenirc', (120, 22, W - 120, H - 22), fg, 0.08)
    return age(c.resize((w, h), Image.LANCZOS), seed, .5)


for i, (t, bg, fg) in enumerate((('SATAY  3', NAVY, (214, 176, 96)), ('SATAY  6', INK, (214, 176, 96)), ('SATAY  8', NAVY, CREAM), ('SATAY  9', INK, CREAM), ('CHARCOAL SATAY', (70, 34, 30), (214, 176, 96)), ('COLD DRINKS', GREEN, CREAM))):
    add('hem', valance(t, bg, fg, i))


def number(n, bg, fg, seed, w=112, h=128):
    S = 2; W, H = w * S, h * S
    c = Image.new('RGB', (W, H), bg); d = ImageDraw.Draw(c)
    d.rectangle((8, 8, W - 8, H - 8), outline=fg, width=5)
    put(c, 'SATAY', 'avenirc', (30, 26, W - 30, 70), fg, .06)
    put(c, str(n), 'avenir', (50, 92, W - 50, H - 30), fg)
    return age(c.resize((w, h), Image.LANCZOS), seed, .4)


for i, n in enumerate((3, 6, 8, 9, 10, 12)):
    add('num', number(n, *((CREAM, BRICK) if i % 2 == 0 else (OCHRE, INK)), i))

SETS = [
    ('SATAY', [('satay', 'Chicken', '1.00'), ('satay', 'Beef', '1.10'), ('koreanChicken', 'Chicken Wing', '2.50'), ('chilliCrab', 'Chilli Crab', '68')]),
    ('GRILLED', [(24, 'BBQ Wings', '2.50'), ('satay', 'Mutton Satay', '1.10'), ('grilledFish', 'Sambal Stingray', '18'), ('oysterOmelette', 'Oyster Omelette', '8')]),
    ('SATAY SET', [('satay', '20 Sticks', '20'), ('satay', '30 Sticks', '29'), ('koreanChicken', 'Wings x 4', '9'), ('rojak', 'Rojak', '7')]),
    ('SEAFOOD', [('chilliCrab', 'Chilli Crab', '68'), ('grilledFish', 'BBQ Fish', '16'), ('satay', 'Prawn Satay', '1.80'), ('oysterOmelette', 'Fried Oyster', '8')]),
    ('DRINKS', [(19, 'Sugarcane', '3.50'), (31, 'Watermelon', '4.50'), (27, 'Iced Lemon Tea', '3.50'), (26, 'Fresh Juice', '4.50')]),
]


def tower(title, items, bg, fg, ac, seed, w=144, h=288):
    """Tall backlit menu beside a stall."""
    W, H = 320, 640
    c = Image.new('RGB', (W, H), bg); d = ImageDraw.Draw(c)
    d.rectangle((0, 0, W, 96), fill=ac)
    put(c, title, 'avenirc', (24, 20, W - 24, 78), bg if sum(ac) > 450 else CREAM, .04)
    for i, (k, name, p) in enumerate(items):
        y = 112 + i * 130
        c.paste(food(k, 150, 112), (14, y))
        put(c, name.split(' ')[0], 'avenirc', (176, y + 6, W - 12, y + 36), fg, align='l')
        if ' ' in name: put(c, name.split(' ', 1)[1], 'avenirc', (176, y + 42, W - 12, y + 70), fg, align='l')
        put(c, '$' + p, 'avenirc', (176, y + 80, W - 40, y + 110), ac if sum(ac) > 300 else BRICK, align='l')
    return age(c.resize((w, h), Image.LANCZOS), seed, .3)


LOOKS = [((214, 206, 190), INK, BRICK), (INK, CREAM, OCHRE), ((206, 196, 176), INK, (150, 90, 30)), (NAVY, CREAM, OCHRE), ((210, 212, 204), INK, GREEN)]
for i, (t, items) in enumerate(SETS):
    add('tower', tower(t, items, *LOOKS[i], i))


def strip(items, bg, fg, ac, seed, w=320, h=96):
    S = 2; W, H = w * S, h * S
    c = Image.new('RGB', (W, H), bg); d = ImageDraw.Draw(c)
    for i, (k, name, p) in enumerate(items):
        x = i * 160
        c.paste(food(k, 144, 112), (x + 8, 10))
        put(c, name, 'avenirc', (x + 12, 130, x + 148, 154), fg)
        put(c, '$' + p, 'avenirc', (x + 40, 160, x + 120, 184), ac if sum(ac) > 300 else BRICK)
    return age(c.resize((w, h), Image.LANCZOS), seed, .3)


for i, (t, items) in enumerate(SETS):
    add('menu', strip(items, *LOOKS[i], 20 + i))


def fascia(t, bg, fg, ac, seed, w=320, h=72):
    S = 2; W, H = w * S, h * S
    c = Image.new('RGB', (W, H), bg); d = ImageDraw.Draw(c)
    d.rectangle((10, 10, W - 10, H - 10), outline=ac, width=5)
    put(c, t, 'avenirc', (50, 36, W - 50, H - 36), fg, .06)
    return age(c.resize((w, h), Image.LANCZOS), seed, .4)


for i, (t, bg, fg, ac) in enumerate((('SATAY STREET', GREEN, CREAM, OCHRE), ('CHARCOAL SATAY', INK, OCHRE, OCHRE), ('BBQ SEAFOOD', BRICK, CREAM, OCHRE), ('FRESH JUICES', (150, 96, 36), CREAM, CREAM))):
    add('sign', fascia(t, bg, fg, ac, 30 + i))

# Numbered boards carried over the canopies, as on the stands along Boon Tat Street.
def plate(t, bg, fg, ac, seed, w=240, h=80):
    S = 2; W, H = w * S, h * S
    c = Image.new('RGB', (W, H), bg); d = ImageDraw.Draw(c)
    d.rounded_rectangle((10, 10, W - 10, H - 10), 18, outline=ac, width=6)
    put(c, t, 'avenirc', (60, 40, W - 60, H - 40), fg, .05)
    return age(c.resize((w, h), Image.LANCZOS), seed, .3)


GOLD, COAL = (184, 136, 52), (48, 44, 42)
for i, n in enumerate((3, 6, 8, 9, 10)):
    add('board', plate(f'SATAY {n}', *((GOLD, (244, 236, 216), (110, 84, 44)) if i % 2 == 0 else (COAL, (232, 218, 188), (150, 120, 70))), 40 + i))
add('board', plate('COLD DRINKS', GREEN, (236, 228, 208), (150, 170, 150), 49))

# ---- shelf packing, tallest first
P = 3
img = Image.new('RGBA', (W_, H_), (90, 80, 70, 255))
rects = {}
x = y = rowh = 0
# Remember each cell's place in its group, since packing reorders them.
idx = {}
tagged = []
for g, im in cells:
    idx[g] = idx.get(g, -1) + 1; tagged.append((g, idx[g], im))
tagged.sort(key=lambda c: -c[2].height)
for g, k, im in tagged:
    w, h = im.size
    if x + w + 2 * P > W_: x = 0; y += rowh; rowh = 0
    if y + h + 2 * P > H_: print('full', g, sum((i.width + 8) * (i.height + 8) for _, i in cells) / W_); sys.exit(1)
    a = np.pad(np.asarray(im), ((P, P), (P, P), (0, 0)), mode='edge')
    if a[..., 3].min() < 255: a[:P, :, 3] = a[-P:, :, 3] = 0; a[:, :P, 3] = a[:, -P:, 3] = 0
    img.paste(Image.fromarray(a), (x, y))
    rects.setdefault(g, [None] * (idx[g] + 1))[k] = [round(v, 5) for v in ((x + P + 1) / W_, 1 - (y + P + h - 1) / H_, (x + P + w - 1) / W_, 1 - (y + P + 1) / H_)]
    x += w + 2 * P; rowh = max(rowh, h + 2 * P)
print('rows used', y + rowh, 'of', H_)
img.save(os.path.join(OUT, 'satay.webp'), quality=88, method=6, exact=True)
json.dump(rects, open(os.path.join(OUT, 'satay.json'), 'w'))

