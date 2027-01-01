"""Grades the rendered rooms and packs them, with printed menus and shelf stock, into one 8 x 4 sheet.
python3 pack.py <heroMatsDir> <rawDir> <out.jpg> [cell]"""
import math, os, sys
sys.path.insert(0, sys.argv[1])
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont
import rooms as G, prints
from common import lum, srgb, resize

# name: (photo class, log(red / blue) cast). Order matches LAYERS in ../../interiors.ts.
LAYERS = [
    ('kopi0', 'kopitiam', .35), ('kopi1', 'kopitiam', .2), ('kopi2', 'kopitiam', .4),
    ('dining0', 'restaurant', .35), ('dining1', 'restaurant', .5), ('dining2', 'restaurant', .6), ('dining3', 'restaurant', .7),
    ('cafe0', 'cafe', .65), ('cafe1', 'cafe', .6), ('bar0', 'restaurant', .8), ('bar1', 'cafe', .85), ('bakery0', 'cafe', .5),
    ('textile0', 'shop', .3), ('textile1', 'shop', .45), ('textile2', 'shop', .45),
    ('goods0', 'shop', .15), ('goods1', 'shop', .4), ('goods2', 'shop', .6), ('craft0', 'shop', .5), ('craft1', 'shop', .4),
    ('jewel0', 'shop', .5), ('jewel1', 'shop', .2), ('herbs0', 'shop', .45), ('herbs1', 'shop', .1),
    ('office0', 'office', .35), ('office1', 'office', .15), ('office2', 'home', .55),
    ('salon0', 'shop', .35), ('salon1', 'home', .7), ('gallery0', 'office', .3),
]
COLS = 8


def room(path, kind, cast, n):
    G.SHADER = 1.0
    img = G.filmic(G.read_hdr(path), .3, kind)
    cast *= .6; t = np.array([math.exp(cast / 2), 1, math.exp(-cast / 2)], np.float32)
    img = img * (t / lum(t))
    return Image.fromarray((srgb(G.tone(resize(img, n))) * 255 + .5).astype(np.uint8))


def menus():
    """Four portrait menu boards side by side."""
    rng = np.random.default_rng(7)
    S = Image.new('RGB', (1024, 512))
    looks = [((34, 36, 36), (214, 210, 198), (176, 140, 80), 'MENU'), ((222, 214, 196), (70, 60, 52), (140, 48, 40), 'LUNCH'),
             ((96, 36, 34), (222, 210, 186), (196, 160, 90), 'DINNER'), ((226, 224, 218), (50, 54, 60), (50, 80, 110), 'SPECIALS')]
    items = ['Laksa', 'Satay', 'Nasi lemak', 'Dumplings', 'Fried rice', 'Noodle soup', 'Spring rolls', 'Mee goreng', 'Chilli crab', 'Char siu', 'Kaya toast', 'Pad thai']
    font = lambda n: ImageFont.load_default(n)
    for k, (bg, ink, band, title) in enumerate(looks):
        im = Image.new('RGB', (256, 512), bg); d = ImageDraw.Draw(im)
        d.rectangle((0, 0, 256, 70), fill=band); d.text((128, 36), title, fill=bg, font=font(30), anchor='mm')
        y = 86
        if k % 2 == 0:
            for i in range(2):
                im.paste(prints.food((k * 4 + i * 3 + 1) % 16).resize((106, 106)), (16 + i * 118, y))
                d.text((69 + i * 118, y + 118), items[(k + i * 5) % 12], fill=ink, font=font(13), anchor='mm')
            y += 140
        else:
            im.paste(prints.food((k * 5) % 16).resize((224, 130)), (16, y)); y += 146
        i = 0
        while y < 480:
            if i % 6 == 0:
                d.text((20, y), ['Mains', 'Sides', 'Drinks'][(i // 6) % 3], fill=band, font=font(17)); y += 26
            d.text((20, y), items[(i + k * 3) % 12], fill=ink, font=font(13)); d.text((236, y), f'${int(rng.integers(6, 30))}', fill=ink, font=font(13), anchor='ra')
            y += 20; i += 1
        S.paste(im.filter(ImageFilter.GaussianBlur(.5)), (k * 256, 0))
    return S


def stock():
    """Four shelves of packed goods."""
    rng = np.random.default_rng(3)
    im = Image.new('RGB', (1024, 1024), (46, 40, 36)); d = ImageDraw.Draw(im)
    pal = [(176, 52, 40), (220, 168, 50), (50, 110, 76), (226, 220, 204), (48, 84, 140), (206, 110, 50), (110, 60, 110), (60, 140, 150)]
    for r in range(4):
        y1 = (r + 1) * 256 - 22; x = 6
        while x < 1000:
            c = pal[int(rng.integers(len(pal)))]; w = int(rng.integers(44, 96)); h = int(rng.integers(130, 215)); bottle = rng.random() < .3
            lab = [(240, 234, 220), (250, 220, 120), (40, 36, 34)][int(rng.integers(3))]
            for _ in range(int(rng.integers(2, 6))):
                if x + w > 1018: x = 1018; break
                if bottle:
                    d.rounded_rectangle((x + 4, y1 - h * .7, x + w - 4, y1), 10, fill=c); d.rectangle((x + w * .35, y1 - h, x + w * .65, y1 - h * .65), fill=c)
                    d.rectangle((x + w * .33, y1 - h, x + w * .67, y1 - h + 16), fill=lab)
                else: d.rectangle((x, y1 - h, x + w - 3, y1), fill=c)
                d.rectangle((x + 8, y1 - h * .55, x + w - 10, y1 - h * .22), fill=lab)
                d.ellipse((x + w * .3, y1 - h * .5, x + w * .7, y1 - h * .3), fill=c)
                d.rectangle((x + w - 12, y1 - h * (.7 if bottle else 1), x + w - 3, y1), fill=tuple(int(v * .7) for v in c))
                x += w
        d.rectangle((0, y1, 1024, y1 + 22), fill=(150, 148, 142))
        for t in range(30, 1000, 170): d.rectangle((t, y1 + 4, t + 40, y1 + 18), fill=(240, 220, 120))
    a = np.asarray(im, np.float32)
    shade = np.tile(np.linspace(.62, 1.05, 256), 4)[:, None, None]
    return Image.fromarray(np.clip(a * shade, 0, 255).astype(np.uint8))


if __name__ == '__main__':
    raw, out = sys.argv[2], sys.argv[3]; n = int(sys.argv[4]) if len(sys.argv) > 4 else 512
    cells = [room(f'{raw}/{k}.hdr', kind, cast, n) for k, kind, cast in LAYERS] + [menus().resize((n, n), Image.LANCZOS), stock().resize((n, n), Image.LANCZOS)]
    S = Image.new('RGB', (COLS * n, 4 * n))
    for i, c in enumerate(cells): S.paste(c, ((i % COLS) * n, (i // COLS) * n))
    os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
    S.save(out, quality=86)
