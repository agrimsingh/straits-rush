"""Packs the atlas of the Smith Street market stalls.
python3 market.py ASSETS OUT_DIR   (needs Pillow and numpy)
ASSETS is public/__cursor/assets. Kitchens, food and goods come from the generated sheets of the Chinatown Complex
and Maxwell interiors. Signs, menus and cut-out ornaments are drawn here; every name is generic.
Writes market.webp and market.json.
"""
import json, math, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

A, OUT = sys.argv[1:3]
os.makedirs(OUT, exist_ok=True)
W_, H_ = 2048, 2048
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

RED, DEEP, GOLD, CREAM, INK, JADE, NAVY = (158, 30, 28), (112, 20, 24), (222, 172, 70), (236, 226, 204), (30, 28, 30), (22, 78, 66), (28, 40, 78)


def fret(d, x0, y0, x1, h, col, wd):
    """Key-fret border."""
    x = x0
    while x + h <= x1 + 1:
        u = h / 4
        d.line([(x, y0 + h), (x, y0), (x + 3 * u, y0), (x + 3 * u, y0 + 2.4 * u), (x + 1.3 * u, y0 + 2.4 * u), (x + 1.3 * u, y0 + 1.2 * u), (x + 2 * u, y0 + 1.2 * u)], fill=col, width=wd)
        d.line([(x, y0 + h), (x + h, y0 + h)], fill=col, width=wd)
        x += h


def blossom(d, cx, cy, r, c1, c2):
    for i in range(5):
        a = i * 1.2566 - 1.5708; x, y = cx + math.cos(a) * r * 0.55, cy + math.sin(a) * r * 0.55
        d.ellipse((x - r * 0.42, y - r * 0.42, x + r * 0.42, y + r * 0.42), fill=c1)
    d.ellipse((cx - r * 0.25, cy - r * 0.25, cx + r * 0.25, cy + r * 0.25), fill=c2)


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


cells = []  # (group, image)


def add(group, im):
    cells.append((group, im.convert('RGBA')))


# ---- back walls: 3:2 windows of shop walls and kitchens
def wall(S, k, v=0.0, w=336, h=224):
    c = crop(S, k); hh = min(1, c.width / 1.5 / c.height)
    return fit(crop(S, k, (0, v, 1, v + hh)), w, h)


def pair(a, b, w=336, h=224):
    """Two bays of shelving side by side, so small goods keep their scale."""
    c = Image.new('RGB', (w, h))
    c.paste(fit(a, w // 2, h), (0, 0)); c.paste(fit(b, w // 2, h), (w // 2, 0))
    ImageDraw.Draw(c).rectangle((w // 2 - 3, 0, w // 2 + 2, h), fill=(70, 52, 40))
    return c


def part(k, v):
    c = crop(C, k); hh = min(1, c.width / 0.75 / c.height)
    return crop(C, k, (0, min(v, 1 - hh), 1, min(v, 1 - hh) + hh))


add('wall', wall(C, 'wedding', .0))
add('wall', wall(C, 'textiles', .05))
add('wall', pair(part('gifts', .0), part('gifts', .25)))
add('wall', pair(part('souvenirs', .0), part('souvenirs', .3)))
add('wall', wall(C, 'toys', .0))
add('wall', wall(C, 'clothes', .0))
add('wall', pair(crop(C, 'gifts', (0, .56, 1, 1)), crop(C, 'gifts', (0, .56, 1, 1)).transpose(Image.FLIP_LEFT_RIGHT)))
add('wall', wall(C, 'bags', .0))
for k, win in (('souvenirs', (0, 0, 1, .82)), ('toys', (0, 0, .5, 1)), ('wedding', (0, 0, .5, 1)), ('textiles', (0, 0, .5, 1)),
               ('gifts', (0, .2, 1, 1)), ('bags', (.3, 0, .8, 1)), ('clothes', (0, 0, .5, 1))):
    add('peg', fit(crop(C, k, win), 128, 180))
for S, k, v in ((M, 'wok', .1), (M, 'dessert', .1), (C, 'drinks', .1), (M, 'curry', .1)):
    add('kitchen', wall(S, k, v, 270, 180))


# ---- rows of goods cut from single shelves
def skyline(c, mode, keep, thr):
    """Silhouette of one shelf of goods: each column is solid below its first solid run."""
    a = np.asarray(c).astype(np.float32); H, W, _ = a.shape
    R, G, B = a[..., 0], a[..., 1], a[..., 2]; lum = a.mean(2); sat = a.max(2) - a.min(2)
    if mode == 'red': fg = R - G > thr
    elif mode == 'dark': fg = (lum > thr) | (sat > thr * 0.9)
    else: fg = np.abs(a - np.median(a[:3].reshape(-1, 3), 0)).max(2) > thr
    fg = np.asarray(Image.fromarray((fg * 255).astype(np.uint8)).filter(ImageFilter.MedianFilter(5))) > 127
    fg = fg.copy(); fg[int(H * (1 - keep)):] = True
    run = fg[:-3] & fg[1:-2] & fg[2:-1] & fg[3:]
    top = np.where(run.any(0), run.argmax(0), H)
    top = np.array([np.median(top[max(0, i - 3):i + 4]) for i in range(W)])
    mask = Image.fromarray(((np.arange(H)[:, None] >= top[None, :]) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.8))
    out = c.convert('RGBA'); out.putalpha(mask)
    return out


def rows(group, k, v0, v1, mode, keep, thr, u0=0.02, u1=0.98, n=2, scale=0.66):
    for i in range(n):
        c = skyline(crop(C, k, (u0 + (u1 - u0) * i / n, v0, u0 + (u1 - u0) * (i + 1) / n, v1)), mode, keep, thr)
        bb = c.getchannel('A').getbbox(); c = c.crop((0, bb[1], c.width, c.height))
        add(group, c.resize((round(c.width * scale), round(c.height * scale)), Image.LANCZOS))


rows('rFest', 'wedding', .0, .175, 'red', .3, 60)
rows('rFest', 'wedding', .21, .375, 'red', .3, 60)
rows('rFest', 'wedding', .42, .54, 'red', .3, 55, .0, .5, 1)
rows('rFest', 'wedding', .81, .995, 'red', .45, 55)
rows('rToy', 'toys', .0, .22, 'bg', .4, 70, .27, 1.0, 1)
rows('rToy', 'toys', .42, .585, 'dark', .3, 70)
rows('rToy', 'toys', .61, .795, 'dark', .4, 70)
rows('rToy', 'toys', .83, 1.0, 'dark', .4, 70, .1, .62, 1)
for v in (.02, .225, .42):
    rows('rCloth', 'textiles', v, v + .17, 'dark', .6, 70)
rows('rCloth', 'clothes', .77, 1.0, 'dark', .6, 60)
rows('rGift', 'gifts', .215, .36, 'dark', .5, 100, .14, .86, 1, .6)
rows('rGift', 'gifts', .60, .70, 'dark', .3, 80, .03, .97, 2, .7)
rows('rGift', 'gifts', .74, .85, 'dark', .5, 60, .03, .97, 2, .7)
rows('rGift', 'gifts', .89, 1.0, 'dark', .5, 60, .03, .5, 1, .7)


def rack(v0, v1, u0, u1):
    """A rail of hanging clothes with a ragged hem."""
    c = crop(C, 'clothes', (u0, v0, u1, v1)); W, H = c.size
    a = np.asarray(c).astype(np.float32); lum = a.mean(2); sat = a.max(2) - a.min(2)
    fg = (lum > 55) | (sat > 50)
    fg = (np.asarray(Image.fromarray((fg * 255).astype(np.uint8)).filter(ImageFilter.MedianFilter(5))) > 127).copy()
    fg[:int(H * .7)] = True
    rev = fg[::-1]; run = rev[:-3] & rev[1:-2] & rev[2:-1] & rev[3:]
    bot = H - np.where(run.any(0), run.argmax(0), 0)
    mask = Image.fromarray(((np.arange(H)[:, None] < bot[None, :]) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(.8))
    out = c.convert('RGBA'); out.putalpha(mask)
    return out.resize((220, round(220 * H / W)), Image.LANCZOS)


for v0, v1 in ((.0, .36), (.39, .74)):
    for u in (0, .5): add('rack', rack(v0, v1, u, u + .5))

# Stock kept under the counters.
add('under', crop(C, 'under').resize((360, 140), Image.LANCZOS))
add('under', crop(M, 'under').resize((360, 140), Image.LANCZOS))
add('under', fit(crop(C, 'bags', (0, .66, 1, 1)), 360, 140))

# ---- trays of food and goods
for k in ('t_kueh', 't_satay', 't_angKu', 't_ondeh', 't_dumplings', 't_humJin', 't_pisang', 't_oysterCake', 't_popiah', 't_waffle',
          't_huatKueh', 't_charSiew', 't_friedMee', 't_wings'):
    add('food', crop(M, k).resize((96, 96), Image.LANCZOS))
for i in (26, 25, 17, 20, 27, 28, 12, 18):
    add('dry', crop(C, f'tray{i}').resize((96, 96), Image.LANCZOS))
add('wicker', crop(C, 'item4').resize((96, 96), Image.LANCZOS))
for i in (0, 1, 3, 5):
    add('cloth', crop(C, f'cloth{i}').resize((72, 120), Image.LANCZOS))
for S, k in ((C, 'crateBlue'), (C, 'crateRed'), (M, 'crateG')):
    c = np.asarray(crop(S, k).resize((80, 80), Image.LANCZOS)).astype(np.float32); l = c.mean(2, keepdims=True)
    add('crate', Image.fromarray(((l + (c - l) * .6) * .85).astype(np.uint8)))
add('carton', crop(M, 'carton').resize((80, 96), Image.LANCZOS))
add('carton', crop(C, 'carton').resize((80, 96), Image.LANCZOS))
for S, k in ((C, 'rims'), (C, 'rimsRed'), (C, 'pot'), (M, 'cups')):
    add(k, crop(S, k).resize((72, 96), Image.LANCZOS))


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


add('bag', cutout(C, 'pack', 112)); add('bag', cutout(M, 'pack', 112)); add('bag', cutout(C, 'tote', 96))
add('carriers', cutout(C, 'carriers', 80)); add('carriers', cutout(C, 'carriersRed', 80))
add('sauces', cutout(C, 'sauces', 56))
add('sack', cutout(M, 'sack', 128))
add('steamw', crop(C, 'steamer', (.25, .3, .75, .9)).resize((96, 128), Image.LANCZOS))


def glaze(base, ink, seed, w=192, h=96):
    """Painted porcelain wrapped around a jar."""
    S = 3; W, H = w * S, h * S
    c = Image.new('RGB', (W, H), base); d = ImageDraw.Draw(c)
    for y in (14, 30, H - 30, H - 14): d.line((0, y, W, y), fill=ink, width=5)
    n = 6; step = W / n
    for i in range(n):
        x = step * (i + .5)
        d.arc((x - step / 2, H / 2 - 40, x + step / 2, H / 2 + 40), 180 if i % 2 else 0, 360 if i % 2 else 180, fill=ink, width=6)
        blossom(d, x, H / 2 + (-28 if i % 2 else 28), 30, ink, base)
        for s in (-1, 1): d.ellipse((x + s * 36 - 12, H / 2 + (30 if i % 2 else -30) - 7, x + s * 36 + 12, H / 2 + (30 if i % 2 else -30) + 7), fill=ink)
        d.pieslice((x - 22, 30, x + 22, 80), 0, 180, outline=ink, width=4)
    return age(c.filter(ImageFilter.GaussianBlur(1.5)).resize((w, h), Image.LANCZOS), seed, .3)


add('glaze', glaze((226, 228, 222), (40, 66, 130), 1))
add('glaze', glaze((150, 176, 150), (96, 124, 104), 2))
add('glaze', glaze((214, 170, 80), (150, 50, 60), 3))
add('glaze', glaze((226, 222, 210), (160, 60, 50), 4))


def tin(base, ink, zh, seed, w=128, h=96):
    """Printed tea tin."""
    S = 3; W, H = w * S, h * S
    c = Image.new('RGB', (W, H), base); d = ImageDraw.Draw(c)
    d.rectangle((0, 0, W, 40), fill=ink); d.rectangle((0, H - 20, W, H), fill=ink)
    for x in (W * .25, W * .75):
        d.ellipse((x - 70, 80, x + 70, 220), fill=(232, 220, 190), outline=ink, width=6)
        put(c, zh, 'song', (x - 40, 110, x + 40, 190), base)
    return age(c.resize((w, h), Image.LANCZOS), seed, .4)


for i, (b, zh) in enumerate((((40, 84, 64), '茶'), ((140, 36, 30), '茶'), ((40, 50, 80), '香'), ((150, 100, 40), '茗'))):
    add('tin', tin(b, (200, 160, 80), zh, i))


def skirt(src, base, seed, w=300, h=100):
    """Pleated table skirt of patterned cloth."""
    t = fit(src, 100, 100); c = Image.new('RGB', (w, h))
    for i in range(3): c.paste(t if i % 2 == 0 else t.transpose(Image.FLIP_LEFT_RIGHT), (i * 100, 0))
    a = np.asarray(c).astype(np.float32)
    a = a * .55 + np.array(base, np.float32) * .45
    x = np.arange(w)[None, :]; y = np.linspace(0, 1, h)[:, None]
    ph = x / w * 2 * math.pi * 16 + 1.5 * fbm(h, w, 60, seed)
    fold = .78 + .22 * np.sin(ph) * (.5 + .5 * y)
    a = a * (fold * (1.05 - .35 * y))[..., None]
    a[:17] = np.array(base, np.float32) * 1.1; a[16:19] = (190, 150, 80); a[19:24] *= .7
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))


for i, (src, base) in enumerate(((crop(C, 'item0'), (120, 30, 28)), (crop(C, 'cloth1'), (40, 52, 90)), (crop(C, 'cloth3'), (100, 70, 40)), (crop(C, 'item2'), (110, 40, 50)))):
    add('skirt', skirt(src, base, i))


def canvas(seed, w=256, h=128):
    """Weathered canvas, tinted in the game."""
    n = fbm(h, w, 60, seed); f = fbm(h, w, 8, seed + 3, 2, 4)
    x = np.arange(w)[None, :]; y = np.linspace(0, 1, h)[:, None]
    v = .86 + .14 * n + .06 * (f - .5)
    v = v - .12 * (np.abs(((x + 32) % 64) - 32) < 1.5)
    v = v * (1 - .12 * np.clip((y - .7) / .3, 0, 1))
    return Image.fromarray((np.clip(np.repeat(v[..., None], 3, 2), 0, 1) * 255).astype(np.uint8))


add('canvas', canvas(7))


# ---- dishes for menus
def dish(k, w, h):
    c = crop(M, 'd_' + k)
    return fit(c.crop((int(c.width * .14), int(c.height * .14), int(c.width * .86), int(c.height * .86))), w, h)


FOOD = [  # zh, en, bg, fg, accent, dishes
    ('沙爹', 'SATAY', (150, 28, 24), (250, 236, 200), (240, 180, 60), [('satay', 'Chicken Satay', '0.80'), ('koreanChicken', 'Grilled Wings', '2.50'), ('kebab', 'Mutton Satay', '1.00'), ('rojak', 'Rojak', '6.00')]),
    ('点心', 'DIM SUM', (120, 36, 30), (240, 214, 170), (214, 160, 80), [('xiaoLongBao', 'Xiao Long Bao', '6.50'), ('gyoza', 'Pan Fried Dumpling', '5.50'), ('popiah', 'Spring Roll', '4.00'), ('freshRolls', 'Rice Roll', '4.50')]),
    ('娘惹糕', 'NYONYA KUEH', (28, 96, 96), (250, 236, 214), (232, 150, 150), [('angKu', 'Ang Ku Kueh', '1.50'), ('popiah', 'Popiah', '2.50'), ('oysterCake', 'Oyster Cake', '1.80'), ('humJin', 'Hum Chim Peng', '1.20')]),
    ('糖水', 'DESSERTS', (120, 40, 70), (252, 236, 230), (240, 190, 110), [('iceKachang', 'Ice Kachang', '4.00'), ('chendol', 'Chendol', '4.00'), ('mangoSago', 'Mango Sago', '4.50'), ('tauSuan', 'Tau Suan', '3.50')]),
    ('咖啡', 'KOPI & TOAST', (92, 56, 36), (246, 230, 200), (214, 150, 70), [('kayaToast', 'Kaya Toast', '2.80'), ('eggRice', 'Soft Boiled Eggs', '2.20'), ('prata', 'Roti Prata', '2.00'), ('waffle', 'Pandan Waffle', '2.50')]),
]


def sign(zh, en, bg, fg, ac, seed, w=248, h=60, num=None):
    S = 2; W, H = w * S, h * S
    c = Image.new('RGB', (W, H), bg); d = ImageDraw.Draw(c)
    st = seed % 3
    x0 = 30
    if st == 2 and len(en) > 11: st = 1
    if st == 0:
        d.rectangle((8, 8, W - 8, H - 8), outline=ac, width=6)
    elif st == 1:
        d.rectangle((0, H - 16, W, H), fill=ac)
    else:
        d.rectangle((0, 0, 110, H), fill=ac)
        put(c, f'{num or seed % 20 + 1:02d}', 'avenirc', (22, 40, 88, H - 40), bg); x0 = 130
    zw = min(190, 72 * len(zh))
    put(c, zh, 'song' if st != 1 else 'hei', (x0, 26, x0 + zw, H - 30), fg, 0.04)
    d.line((x0 + zw + 16, 34, x0 + zw + 16, H - 38), fill=ac, width=4)
    put(c, en, 'avenirc', (x0 + zw + 32, 38, W - 26, H - 42), fg, 0.02)
    return age(c.resize((w, h), Image.LANCZOS), seed, 0.35)


def strip(items, bg, fg, seed, w=320, h=88):
    """Row of backlit menu photographs."""
    S = 2; W, H = w * S, h * S
    c = Image.new('RGB', (W, H), bg); d = ImageDraw.Draw(c)
    n = len(items); cw = W / n
    for i, (k, name, price) in enumerate(items):
        x = int(i * cw)
        c.paste(dish(k, int(cw) - 12, H - 62), (x + 6, 6))
        put(c, name, 'avenirc', (x + 10, H - 48, x + cw - 70, H - 14), fg, align='l')
        put(c, '$' + price, 'avenirc', (x + cw - 66, H - 48, x + cw - 10, H - 14), fg, align='r')
    return age(c.resize((w, h), Image.LANCZOS), seed, 0.2)


def board(zh, en, bg, fg, ac, items, seed, w=112, h=168):
    """Upright menu board."""
    W, H = 320, 480
    light = seed % 2 == 0
    base, ink = ((214, 204, 186), (50, 40, 36)) if light else ((40, 36, 34), (240, 230, 210))
    c = Image.new('RGB', (W, H), base); d = ImageDraw.Draw(c)
    d.rectangle((0, 0, W, 96), fill=bg)
    put(c, zh, 'song', (40, 10, W - 40, 58), fg, 0.1); put(c, en, 'avenirc', (30, 64, W - 30, 88), fg, 0.05)
    c.paste(dish(items[0][0], W - 24, 150), (12, 108))
    put(c, items[0][1], 'avenirc', (16, 266, W - 110, 294), ink, align='l'); put(c, '$' + items[0][2], 'avenirc', (W - 100, 266, W - 16, 294), ac if not light else (170, 30, 30), align='r')
    for i, (k, name, price) in enumerate(items[1:4]):
        cw = (W - 24) / 3; x = int(12 + i * cw)
        c.paste(dish(k, int(cw) - 8, 96), (x + 4, 310))
        put(c, name, 'avenirc', (x + 6, 414, x + cw - 6, 434), ink); put(c, '$' + price, 'avenirc', (x + 20, 442, x + cw - 20, 464), ink)
    return age(c.resize((w, h), Image.LANCZOS), seed, 0.25)


def blade(zh, bg, fg, ac, seed, w=64, h=192):
    S = 2; W, H = w * S, h * S
    c = Image.new('RGB', (W, H), bg); d = ImageDraw.Draw(c)
    d.rectangle((8, 8, W - 8, H - 8), outline=ac, width=6)
    n = len(zh); step = min(150, (H - 60) / n); top = (H - step * n) / 2
    for i, ch in enumerate(zh):
        put(c, ch, 'song', (30, top + i * step + 10, W - 30, top + (i + 1) * step - 10), fg)
    return age(c.resize((w, h), Image.LANCZOS), seed, 0.3)


for i, (zh, en, bg, fg, ac, items) in enumerate(FOOD):
    add('fsign', sign(zh, en, bg, fg, ac, i, num=i + 3))
    add('menu', strip(items, bg, fg, 20 + i))
    add('board', board(zh, en, bg, fg, ac, items, 40 + i))

GOODS = [
    ('纪念品', 'SOUVENIRS', (160, 34, 30), (248, 232, 200), (226, 176, 70)),
    ('丝绸', 'SILK & BATIK', (36, 52, 100), (240, 232, 214), (200, 150, 80)),
    ('瓷器', 'CERAMICS', (34, 58, 104), (226, 226, 218), (150, 170, 200)),
    ('年货', 'FESTIVE GOODS', (150, 50, 30), (250, 226, 170), (226, 176, 70)),
    ('玩具', 'TOYS & BAGS', (150, 96, 34), (244, 232, 206), (226, 186, 110)),
    ('旗袍', 'CHEONGSAM', (120, 30, 60), (246, 226, 220), (220, 170, 110)),
    ('灯笼', 'LANTERNS', (150, 26, 24), (244, 200, 100), (244, 200, 100)),
    ('茶庄', 'TEA HOUSE', (40, 80, 60), (240, 230, 206), (200, 160, 90)),
    ('海味', 'DRIED GOODS', (110, 70, 40), (246, 232, 206), (220, 170, 90)),
    ('肉干', 'BAK KWA', (176, 40, 30), (255, 240, 220), (250, 200, 80)),
]
for i, (zh, en, bg, fg, ac) in enumerate(GOODS):
    add('gsign', sign(zh, en, bg, fg, ac, 10 + i, num=i + 14))
    if i % 2 == 0 or i == 7: add('gblade', blade(zh, bg, fg, ac, 80 + i))


def price(t, bg, fg, seed):
    c = Image.new('RGB', (240, 160), bg); d = ImageDraw.Draw(c)
    d.rectangle((6, 6, 234, 154), outline=fg, width=5)
    put(c, t, 'hand', (24, 30, 216, 130), fg)
    return age(c.resize((120, 80), Image.LANCZOS), seed, 0.3)


for i, (t, bg, fg) in enumerate((('3 for $10', (222, 190, 70), (150, 24, 20)), ('$5', (214, 208, 194), (170, 30, 30)), ('SALE', (170, 34, 30), (240, 226, 196)), ('$12', (40, 44, 42), (226, 226, 216)), ('2 for $8', (214, 140, 64), (40, 30, 30)))):
    add('price', price(t, bg, fg, 90 + i))


def chalk(lines, seed):
    c = Image.new('RGB', (320, 480), (38, 44, 42)); d = ImageDraw.Draw(c)
    put(c, lines[0], 'chalk', (30, 30, 290, 90), (240, 210, 120)); d.line((40, 110, 280, 110), fill=(220, 220, 210), width=3)
    for i, (a, b) in enumerate(lines[1:]):
        y = 140 + i * 62
        put(c, a, 'chalk', (26, y, 210, y + 34), (232, 232, 224), align='l'); put(c, b, 'chalk', (230, y, 296, y + 34), (240, 150, 130), align='r')
    return age(c.resize((128, 192), Image.LANCZOS), seed, 0.6)


add('chalk', chalk(['TODAY', ('Kopi O', '1.80'), ('Teh C', '2.20'), ('Kaya Toast', '2.80'), ('Soft Eggs', '2.20'), ('Barley', '2.00')], 5))
add('chalk', chalk(['SPECIALS', ('Laksa', '7.50'), ('Satay x10', '8.00'), ('Chendol', '4.00'), ('Popiah', '2.50'), ('Lime Juice', '3.00')], 6))


def chevron(direction, w=256, h=102):
    S = 2; W, H = w * S, h * S; bg, fg = (200, 156, 44), (26, 26, 26)
    c = Image.new('RGB', (W, H), bg); d = ImageDraw.Draw(c)
    d.rounded_rectangle((8, 8, W - 8, H - 8), 14, outline=fg, width=7)
    n = 3; step = (W - 50) / n
    for i in range(n):
        cx = 25 + step * (i + 0.5); a = step * 0.34; t = step * 0.4; m = H * 0.16
        pts = [(-a - t / 2, m), (-a + t / 2, m), (a + t / 2, H / 2), (-a + t / 2, H - m), (-a - t / 2, H - m), (a - t / 2, H / 2)]
        d.polygon([(cx + px * direction, py) for px, py in pts], fill=fg)
    return age(c.resize((w, h), Image.LANCZOS), 3, 0.5)


add('chevL', chevron(-1))


def race(zh, en, bg, fg, ac, seed, w=320, h=88):
    S = 2; W, H = w * S, h * S
    c = Image.new('RGB', (W, H), bg); d = ImageDraw.Draw(c)
    fret(d, 12, 10, W - 12, 20, ac, 3); fret(d, 12, H - 30, W - 12, 20, ac, 3)
    put(c, zh, 'song', (60, 56, 330, H - 56), fg, 0.1)
    d.line((360, 60, 360, H - 60), fill=ac, width=4)
    put(c, en, 'avenirc', (390, 76, W - 60, H - 76), fg, 0.04)
    return age(c.resize((w, h), Image.LANCZOS), seed, 0.6)


add('race', race('牛车水', 'CHINATOWN', (112, 22, 24), (222, 172, 70), (222, 172, 70), 1))
add('race', race('夜市', 'NIGHT MARKET', (30, 30, 32), (226, 180, 80), (160, 40, 34), 2))
add('race', race('美食街', 'FOOD STREET', (150, 32, 28), (240, 228, 204), (222, 172, 70), 3))


def banner(zh, bg, fg, ac, seed, w=80, h=240):
    S = 2; W, H = w * S, h * S
    c = Image.new('RGB', (W, H), bg); d = ImageDraw.Draw(c)
    d.rectangle((0, 0, W, 22), fill=ac); d.rectangle((0, H - 22, W, H), fill=ac)
    fret(d, 16, 36, W - 16, 32, ac, 4)
    n = len(zh); step = min(150, (H - 140) / n)
    for i, ch in enumerate(zh):
        put(c, ch, 'song', (36, 100 + i * step, W - 36, 100 + (i + 1) * step - 20), fg)
    a = np.asarray(c.resize((w, h), Image.LANCZOS)).astype(np.float32)
    fold = 1 + 0.07 * np.sin(np.linspace(0, 9, w) + seed)[None, :, None] + 0.08 * (fbm(h, w, 30, seed)[..., None] - .5)
    return Image.fromarray(np.clip(a * fold, 0, 255).astype(np.uint8))


for i, (zh, bg, fg, ac) in enumerate((('牛车水', RED, GOLD, GOLD), ('花灯会', (40, 70, 60), GOLD, GOLD), ('美食街', DEEP, CREAM, GOLD), ('吉祥如意', RED, GOLD, GOLD))):
    add('banner', banner(zh, bg, fg, ac, i))


def knot(seed, col=(190, 30, 28)):
    """Strings of Chinese knots and tassels."""
    W, H = 256, 512
    c = Image.new('RGBA', (W, H), col + (0,)); d = ImageDraw.Draw(c)
    gold = (226, 176, 70, 255); red = col + (255,); dk = tuple(int(v * .7) for v in col) + (255,)
    for i, x in enumerate((48, 128, 208)):
        y = 90 + ((i + seed) % 3) * 50
        d.line((x, 0, x, y), fill=red, width=6)
        d.polygon([(x, y - 40), (x + 38, y), (x, y + 40), (x - 38, y)], fill=red)
        for k in (-16, 0, 16):
            d.line((x + k - 14, y - 14 - k, x + k + 14, y + 14 - k), fill=dk, width=4)
            d.line((x + k + 14, y - 14 + k, x + k - 14, y + 14 + k), fill=dk, width=4)
        d.ellipse((x - 8, y + 44, x + 8, y + 60), fill=gold)
        d.polygon([(x - 8, y + 62), (x + 8, y + 62), (x + 16, y + 230), (x - 16, y + 230)], fill=red)
        for k in (-8, 0, 8): d.line((x + k * .6, y + 70, x + k * 1.3, y + 228), fill=dk, width=3)
    return c.resize((96, 192), Image.LANCZOS)


add('knot', knot(0)); add('knot', knot(1, (200, 60, 30)))


def crackers():
    W, H = 128, 512
    c = Image.new('RGBA', (W, H), (180, 30, 26, 0)); d = ImageDraw.Draw(c)
    d.line((64, 0, 64, 500), fill=(210, 160, 60, 255), width=6)
    for i in range(14):
        y = 30 + i * 32; s = 1 if i % 2 else -1
        pts = [(64, y), (64 + s * 50, y + 26), (64 + s * 42, y + 46), (64, y + 22)]
        d.polygon(pts, fill=(190 + (i % 3) * 10, 32, 28, 255))
        d.line([(64 + s * 44, y + 24), (64 + s * 37, y + 42)], fill=(230, 180, 70, 255), width=6)
    return c.resize((48, 192), Image.LANCZOS)


add('crackers', crackers())


def garment(src, seed):
    """Shirt cut from a photographed fabric."""
    W, H = 256, 320
    tex = fit(src, W, H)
    m = Image.new('L', (W, H), 0); d = ImageDraw.Draw(m)
    d.polygon([(92, 24), (164, 24), (250, 80), (222, 136), (192, 116), (196, 310), (60, 310), (64, 116), (34, 136), (6, 80)], fill=255)
    d.ellipse((100, 4, 156, 50), fill=0)
    a = np.asarray(tex).astype(np.float32)
    x = np.linspace(0, 1, W)[None, :]; y = np.linspace(0, 1, H)[:, None]
    sh = 0.86 + 0.14 * np.sin(x * 22 + seed + y * 2) * (0.4 + y) - 0.15 * np.abs(x - .5) * 2
    im = Image.fromarray(np.clip(a * sh[..., None], 0, 255).astype(np.uint8)).convert('RGBA'); im.putalpha(m)
    d = ImageDraw.Draw(im); d.line((128, 0, 128, 22), fill=(60, 50, 44, 255), width=6); d.line((70, 40, 128, 18, 186, 40), fill=(120, 90, 60, 255), width=8)
    return im.resize((104, 130), Image.LANCZOS)


for i, src in enumerate((crop(C, 'item0'), crop(C, 'cloth1'), crop(C, 'item2'), crop(C, 'cloth3'), crop(C, 'cloth0'))):
    add('shirt', garment(src, i))


def fan(src):
    W, H = 256, 160
    tex = fit(src, W, H)
    m = Image.new('L', (W, H), 0); d = ImageDraw.Draw(m)
    d.pieslice((8, 10, 248, 250), 190, 350, fill=255); d.pieslice((88, 90, 168, 170), 180, 360, fill=0)
    for k in range(9):
        a = math.radians(195 + k * 18.75); d.line((128, 130, 128 + 60 * math.cos(a), 130 + 60 * math.sin(a)), fill=255, width=5)
    a = np.asarray(tex).astype(np.float32)
    yy, xx = np.mgrid[0:H, 0:W]; ang = np.arctan2(yy - 130, xx - 128)
    a *= (0.85 + 0.15 * np.sin(ang * 40))[..., None]
    r = np.hypot(xx - 128, yy - 130); a[r < 42] = (120, 84, 50)
    im = Image.fromarray(a.astype(np.uint8)).convert('RGBA'); im.putalpha(m)
    return im.resize((128, 80), Image.LANCZOS)


add('fan', fan(crop(C, 'item0'))); add('fan', fan(crop(C, 'fabric', (.5, .3, .8, .6)))); add('fan', fan(crop(C, 'cloth3')))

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
img.save(os.path.join(OUT, 'market.webp'), quality=88, method=6, exact=True)
json.dump(rects, open(os.path.join(OUT, 'market.json'), 'w'))

