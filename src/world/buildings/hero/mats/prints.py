"""Printed and lit surfaces for the high-tier interiors: photographed menu boards, busier screens, packaging and notices.
Nothing here carries readable lettering, because the shader mirrors some rooms."""
import math
from urllib.parse import quote
import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
import fetch
from common import WORK, lin, srgb, lum, load, save, blur

D = f'{WORK}/roomassets'
# CC0 dish photographs on Wikimedia Commons: file -> author
AUTHORS = {
    'Apple_cake_with_vanilla_ice_cream_2.jpg': 'W.carter',
    'Beef_Belly_with_Noodles_Soup_-_Noodles_Soup_2023-10-24.jpg': 'Andy Li',
    'Braised_Pork_Rice_Bowl_-_Noodles_Street_2025-10-15.jpg': 'Andy Li',
    'Chicken_wing_rice_rolls.jpg': 'Fumikas Sagisavas',
    'Dumplings_3.jpg': 'Syced',
    'Handmade_Matcha_ice_cream_-_Rawlab.jpg': 'Andy Li',
    'Mee_goreng_mamak_20231114_133123.jpg': 'Wiki Farazi',
    'Mixed_Vegetables_with_Singapore_Laksa_Noodles_Soup_-_Noodles_Soup,_Brighton.jpg': 'Andy Li',
    'Nasi_Lemak_-_Roti_King_2025-09-19.jpg': 'Andy Li',
    'Noodle_soup_in_Asia_Bowl_2025-07-26.jpg': 'Andy Li',
    'Pad_Thai_with_Pork_-_Unithai.jpg': 'Andy Li',
    'Rice_with_roasted_chicken_and_char_siu_in_Singapore_-_20131004.jpg': 'ProjectManhattan',
    'Salt_and_Pepper_Pork_Chop_with_Rice_-_CK_Bistro.jpg': 'Andy Li',
    'Singapore_Fried_Noodles_-_Unithai_2025-05-07.jpg': 'Andy Li',
    'Spring_roll_001.jpg': 'Ocdp',
    'Vegetable_Satay_-_Bali_2025-11-19.jpg': 'Andy Li',
}
FOOD = list(AUTHORS)
SCANS = ['Concrete035', 'concrete_floor_worn_001', 'Carpet016', 'Marble012']


def food_url(f): return 'https://commons.wikimedia.org/wiki/File:' + quote(f)


def food(k):
    p = fetch.cached(f'https://commons.wikimedia.org/wiki/Special:FilePath/{quote(FOOD[k])}?width=500', f'{fetch.CACHE}/food/{k:02}.jpg')
    im = Image.open(p).convert('RGB'); s = min(im.size)
    return im.crop(((im.width - s) // 2, (im.height - s) // 2, (im.width + s) // 2, (im.height + s) // 2))


def words(d, x, y, w, h, col, rng):
    """A line of dashes that reads as type from across a room."""
    e = x + w; g = max(2, h * .45)
    while x < e - h:
        L = min(e - x, rng.uniform(2, 5) * h)
        for t in np.arange(x, x + L - g * .5, g * 1.35): d.rectangle((t, y + h * rng.choice([0, .25, .25]), t + g, y + h), fill=col)
        x += L + h * .8


def crop(k, w, h):
    im = Image.open(f'{D}/art{k}.png').convert('RGB'); b = int(im.width * .07)
    im = im.crop((b, b, im.width - b, im.height - b))
    return im.resize((w, h), Image.LANCZOS)


def menu(k, rng):
    W, H = 1152, 320
    bg, band, ink = [((232, 224, 204), (150, 40, 34), (60, 50, 44)), ((140, 34, 30), (222, 176, 70), (236, 226, 204)),
                     ((226, 180, 70), (44, 42, 40), (50, 42, 36)), ((34, 68, 60), (220, 210, 184), (232, 226, 210))][k]
    im = Image.new('RGB', (W, H), bg); d = ImageDraw.Draw(im)
    d.rectangle((0, 0, W, 62), fill=band)
    words(d, 300, 18, 560, 26, bg, rng)
    n = 6; cw = W // n
    for i in range(n):
        x = i * cw + 10
        im.paste(food((k * 5 + i * 3) % 14).resize((cw - 20, 170), Image.LANCZOS), (x, 76))
        words(d, x + 8, 260, cw - 60, 14, ink, rng); words(d, x + 8, 286, 60, 16, ink, rng)
    im.filter(ImageFilter.GaussianBlur(.8)).save(f'{D}/menu{k}.png')


def screen(k, rng):
    W, H = 640, 360
    acc = [(58, 104, 170), (52, 130, 112), (180, 110, 60), (110, 90, 160), (70, 120, 150), (150, 80, 80)][k]
    dark = k in (0, 3)
    bg, fg, side = ((30, 34, 42), (140, 150, 165), (42, 47, 58)) if dark else ((228, 230, 232), (120, 126, 134), (206, 210, 216))
    im = Image.new('RGB', (W, H), bg); d = ImageDraw.Draw(im)
    if k == 1:  # photograph in a viewer
        im.paste(crop(1, W, H)); d = ImageDraw.Draw(im)
    elif k == 5:  # video call tiles without faces
        d.rectangle((0, 0, W, H), fill=(34, 36, 40))
        for i in range(6):
            x, y = 20 + (i % 3) * 204, 30 + (i // 3) * 150
            d.rounded_rectangle((x, y, x + 192, y + 138), 8, fill=(70 + i * 6, 74, 84 - i * 4)); d.ellipse((x + 70, y + 42, x + 122, y + 94), fill=(130, 136, 150))
    else:
        d.rectangle((0, 0, W, 20), fill=side); d.rectangle((0, 20, 110, H), fill=side)
        for j in range(12): words(d, 14, 40 + j * 22, rng.uniform(40, 80), 6, acc if j == 2 else fg, rng)
        words(d, 136, 40, 200, 12, fg, rng)
        if k in (2, 3):
            for i in range(3):
                d.rectangle((136 + i * 164, 70, 288 + i * 164, 130), fill=side); d.rectangle((150 + i * 164, 90, 210 + i * 164, 108), fill=acc)
            pts = [(140 + i * 40, 300 - 40 - 90 * abs(math.sin(i * .5 + k)) - rng.uniform(0, 30)) for i in range(13)]
            for j in range(5): d.line((136, 160 + j * 40, 620, 160 + j * 40), fill=side, width=2)
            d.line(pts, fill=acc, width=4)
        elif k == 4:
            for j in range(16):
                for i in range(7):
                    d.rectangle((136 + i * 70, 70 + j * 17, 204 + i * 70, 85 + j * 17), fill=side if j == 0 else bg, outline=side)
                    d.rectangle((142 + i * 70, 76 + j * 17, 142 + i * 70 + rng.uniform(15, 55), 80 + j * 17), fill=fg)
        else:
            for j in range(22): words(d, 136 + (j // 4 % 3) * 20, 70 + j * 12, rng.uniform(120, 460), 5, acc if j % 5 == 0 else fg, rng)
    d.rectangle((0, H - 14, W, H), fill=(40, 44, 52))
    im.filter(ImageFilter.GaussianBlur(.6)).save(f'{D}/screen{k}.png')


def board(k, rng):
    """Whiteboard with loose marker strokes and a ghost of earlier erasing."""
    W, H = 1024, 512
    im = Image.new('RGB', (W, H), (236, 237, 236)); d = ImageDraw.Draw(im)
    for _ in range(14):
        x, y = rng.uniform(0, W), rng.uniform(0, H); d.ellipse((x, y, x + rng.uniform(100, 300), y + rng.uniform(30, 90)), fill=(226, 228, 230))
    im = im.filter(ImageFilter.GaussianBlur(14)); d = ImageDraw.Draw(im)
    inks = [(40, 70, 150), (160, 50, 50), (40, 40, 44), (40, 110, 80)]

    def scribble(x, y, w, c):
        e = x + w
        while x < e:
            L = rng.uniform(25, 70); pts = [(x + t, y + rng.uniform(-5, 5)) for t in np.arange(0, L, 6)]
            d.line(pts, fill=c, width=3); x += L + 14
    for c in range(3):
        x0 = 60 + c * 320; ink = inks[int(rng.integers(4))]
        if (c + k) % 2:
            for j in range(int(rng.integers(5, 10))): scribble(x0, 60 + j * 34, rng.uniform(120, 260), ink)
        else:
            for j in range(4):
                bx, by = x0 + (j % 2) * 140, 70 + (j // 2) * 120
                d.rectangle((bx, by, bx + 100, by + 60), outline=ink, width=3); scribble(bx + 14, by + 30, 60, ink)
            d.line((x0 + 100, 100, x0 + 140, 100), fill=ink, width=3); d.line((x0 + 50, 130, x0 + 50, 190), fill=ink, width=3)
    for _ in range(int(rng.integers(4, 12))):
        x, y = rng.uniform(80, W - 120), rng.uniform(370, 450)
        d.rectangle((x, y, x + 40, y + 40), fill=[(232, 214, 110), (230, 160, 160), (150, 200, 170)][int(rng.integers(3))])
    im.filter(ImageFilter.GaussianBlur(.8)).save(f'{D}/board{k}.png')


def pack(k, rng):
    """Packaging front without lettering."""
    pal = [(150, 70, 56), (60, 86, 124), (196, 176, 146), (74, 110, 92), (226, 224, 218), (176, 136, 138), (50, 50, 52), (190, 154, 80)]
    bg = pal[k % 8]; fg = (236, 232, 224) if sum(bg) < 480 else (70, 64, 60)
    im = Image.new('RGB', (128, 192), bg); d = ImageDraw.Draw(im)
    if k % 3 == 0:
        im.paste(food(14 + k % 2).resize((104, 90)), (12, 70)); d = ImageDraw.Draw(im); words(d, 16, 24, 96, 14, fg, rng); words(d, 16, 48, 60, 7, fg, rng)
    elif k % 3 == 1:
        d.rectangle((0, 110, 128, 192), fill=pal[(k + 3) % 8]); d.ellipse((34, 40, 94, 100), outline=fg, width=6); words(d, 24, 140, 80, 10, fg, rng)
    else:
        d.rectangle((14, 50, 114, 130), fill=fg); words(d, 26, 70, 76, 12, bg, rng); words(d, 26, 96, 56, 6, bg, rng); words(d, 20, 160, 50, 7, fg, rng)
    im.filter(ImageFilter.GaussianBlur(1)).save(f'{D}/pack{k}.png')


def notices(rng):
    # cork notice board
    im = Image.new('RGB', (512, 340), (150, 112, 78)); d = ImageDraw.Draw(im)
    for i in range(9):
        x, y = 20 + (i % 5) * 98 + rng.uniform(-8, 8), 20 + (i // 5) * 160 + rng.uniform(-6, 10)
        w, h = rng.uniform(70, 92), rng.uniform(100, 130)
        d.rectangle((x, y, x + w, y + h), fill=[(232, 230, 224), (232, 230, 224), (214, 224, 232), (236, 226, 190)][i % 4])
        d.rectangle((x + 8, y + 10, x + w - 8, y + 24), fill=[(150, 60, 50), (60, 90, 140), (70, 110, 80)][i % 3])
        for j in range(7): words(d, x + 8, y + 36 + j * 9, w - 16 - rng.uniform(0, 20), 3, (120, 120, 120), rng)
    im.save(f'{D}/notice.png')
    # exit sign: a lit green field with a doorway pictogram
    im = Image.new('RGB', (256, 112), (20, 130, 70)); d = ImageDraw.Draw(im)
    d.rectangle((96, 16, 160, 96), outline=(240, 250, 240), width=8); d.rectangle((112, 32, 144, 96), fill=(240, 250, 240))
    d.polygon([(180, 44), (210, 44), (210, 30), (240, 56), (210, 82), (210, 68), (180, 68)], fill=(240, 250, 240))
    im.save(f'{D}/exit.png')
    # directory panel
    im = Image.new('RGB', (256, 512), (36, 38, 40)); d = ImageDraw.Draw(im)
    d.rectangle((24, 30, 150, 50), fill=(200, 190, 170))
    for j in range(14):
        y = 90 + j * 28; d.rectangle((24, y, 48, y + 12), fill=(200, 180, 140)); words(d, 64, y + 2, rng.uniform(90, 160), 8, (190, 190, 186), rng)
        d.line((24, y + 20, 232, y + 20), fill=(70, 72, 74), width=2)
    im.save(f'{D}/directory.png')
    # small wall sign and a safety placard
    im = Image.new('RGB', (256, 128), (220, 220, 216)); d = ImageDraw.Draw(im)
    d.rectangle((0, 0, 70, 128), fill=(60, 84, 110)); d.ellipse((18, 46, 52, 80), outline=(230, 230, 230), width=5)
    words(d, 88, 44, 140, 16, (60, 60, 60), rng); words(d, 88, 74, 100, 9, (110, 110, 110), rng); im.save(f'{D}/sign.png')
    im = Image.new('RGB', (192, 256), (232, 230, 224)); d = ImageDraw.Draw(im)
    d.rectangle((0, 0, 192, 50), fill=(160, 44, 38)); words(d, 20, 18, 150, 14, (240, 240, 240), rng)
    for j in range(12): words(d, 18, 70 + j * 14, 156 - rng.uniform(0, 40), 5, (100, 100, 100), rng)
    im.save(f'{D}/placard.png')


def scroll(k, rng):
    """Ink landscape taken from a photographed skyline, mounted on silk."""
    W, H = 384, 768
    im = Image.new('RGB', (W, H), (128, 112, 88) if k else (78, 90, 84))
    a = lum(np.asarray(crop(4 if k else 2, 300, 560), np.float32) / 255)
    a = np.clip((a - np.percentile(a, 5)) / (np.percentile(a, 80) - np.percentile(a, 5) + 1e-3), 0, 1)
    yy = np.linspace(0, 1, 560)[:, None]
    a = 1 - (1 - a) * np.clip((yy - .1) * 3, 0, 1) * .85
    paper = np.array([.86, .82, .72]) * (.25 + .75 * a[..., None])
    im.paste(Image.fromarray((paper * 255).astype(np.uint8)), (42, 110))
    ImageDraw.Draw(im).rectangle((300, 610, 318, 632), fill=(150, 50, 40))
    im.filter(ImageFilter.GaussianBlur(1)).save(f'{D}/scroll{k}.png')


def lightbox(k):
    """Backlit retail poster: a photograph with a plain band."""
    im = crop(k, 768, 470); d = ImageDraw.Draw(im)
    d.rectangle((0, 380, 768, 470), fill=(228, 226, 220)); words(d, 60, 414, 320, 22, (60, 62, 66), np.random.default_rng(k))
    im.save(f'{D}/poster.png')


def surface(key, rel, size):
    """Store a tiling surface around the fixed mean the renderer tints from."""
    rel = np.clip(rel / rel.mean(), .1, 2.3).astype(np.float32)
    save(srgb(rel * .4), f'{D}/{key}_c.jpg'); save(np.clip(.5 + (rel - 1) * .3, 0, 1), f'{D}/{key}_r.jpg')
    return key, size


def surfaces(rng):
    """Carpets and wall coverings seen in Singapore offices and hotels, built over a scanned pile."""
    n = 1024
    pile = lum(lin(load(fetch.texture('Carpet016', '1k', ['diff'])['diff'], n))); pile = pile / pile.mean()
    y, x = np.mgrid[0:n, 0:n] / n
    out = {}
    # plank carpet tiles with long streaks and the odd dark accent tile
    st = blur(rng.standard_normal((n, n)), (1.5, 60)); st /= st.std()
    rows, cols = 8, 4
    off = (np.floor(y * rows) % 2) * .5
    ci = np.floor(x * cols + off).astype(int) % cols; ri = np.floor(y * rows).astype(int)
    tone = rng.uniform(.85, 1.12, (rows, cols)); tone[2, 1] = .55; tone[6, 3] = .6
    out.update([surface('streak', pile * (1 + .16 * st) * tone[ri, ci], 2.0)])
    # hotel corridor-style grid carpet
    g = np.maximum(abs((x * 8) % 1 - .5), abs((y * 8) % 1 - .5))
    grid = np.where(g > .44, 1.9, .9) * np.where(((x * 32 + y * 32) % 1) < .3, 1.15, .95)
    out.update([surface('gridcarpet', pile * blur(grid, 1.2), 1.6)])
    # mottled hotel carpet with scattered leaves
    im = Image.new('L', (n, n), 128); d = ImageDraw.Draw(im)
    for _ in range(90):
        cx, cy, a = rng.uniform(0, n), rng.uniform(0, n), rng.uniform(0, 6.3)
        for k in range(5):
            b = a + (k - 2) * .5; L = rng.uniform(30, 60)
            for ox in (-n, 0, n):
                for oy in (-n, 0, n):
                    d.line((cx + ox, cy + oy, cx + ox + L * math.cos(b), cy + oy + L * math.sin(b)), fill=70, width=5)
    out.update([surface('leafcarpet', pile * np.asarray(im.filter(ImageFilter.GaussianBlur(1.5)), np.float32) / 128, 2.0)])
    # textured wallcovering with soft vertical bands
    band = blur(rng.standard_normal((n, n)), (80, 6)); band /= band.std()
    out.update([surface('wallcover', pile * (1 + .06 * band) * np.where((x * 4) % 1 < .01, .7, 1), 2.0)])
    # acoustic felt panels in a diamond quilt
    q = np.maximum(abs(((x + y) * 6) % 1 - .5), abs(((x - y) * 6) % 1 - .5))
    out.update([surface('quilt', pile * (.93 + .12 * np.clip((.5 - q) * 3, 0, 1)), .8)])
    # slab floor with dark inlay strips
    e = np.maximum(abs((x * 2) % 1 - .5), abs((y * 2) % 1 - .5))
    stone = lum(lin(load(fetch.texture('Marble012', '1k', ['diff'])['diff'], n))); stone = 1 + (stone / stone.mean() - 1) * .6
    out.update([surface('inlay', np.where(e > .46, .12, stone), 1.8)])
    # large slabs with hairline joints
    e = np.maximum(abs((x * 2) % 1 - .5), abs((y * 3) % 1 - .5))
    t2 = rng.uniform(.95, 1.05, (3, 2))[np.floor(y * 3).astype(int), np.floor(x * 2).astype(int)]
    out.update([surface('slabs', np.where(e > .496, .65, stone * t2), 2.4)])
    return out


def rug(k, rng):
    """Knotted rug: border bands around a medallion field."""
    W, H = 600, 800
    field, edge, acc = [((120, 34, 30), (40, 44, 70), (200, 170, 120)), ((60, 50, 60), (130, 50, 40), (190, 160, 120))][k]
    y, x = np.mgrid[0:H, 0:W].astype(np.float32)
    u, v = (x - W / 2) / (W / 2), (y - H / 2) / (W / 2)
    r = np.hypot(u, v * .8); th = np.arctan2(v, u)
    img = np.empty((H, W, 3), np.float32); img[:] = field
    cell = np.sin(u * 22) * np.sin(v * 22) + .5 * np.sin((u + v) * 40)
    img[cell > .9] = edge; img[cell < -1.1] = acc
    m = r < .42 + .08 * np.cos(12 * th); img[m] = edge; img[r < .3 + .05 * np.cos(8 * th)] = acc; img[r < .16] = field
    b = np.minimum(np.minimum(x, W - x), np.minimum(y, H - y))
    img[b < 70] = edge; img[(b > 20) & (b < 50) & (np.sin((x + y) / 9) > .3)] = acc; img[(abs(b - 60) < 3) | (abs(b - 12) < 3)] = acc
    img *= rng.uniform(.85, 1.1, (H, W, 1))
    Image.fromarray(np.clip(img, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.2)).save(f'{D}/rug{k}.png')


def carving(rng):
    """Gilded fretwork panel of a shophouse screen."""
    W, H = 512, 256
    im = Image.new('RGB', (W, H), (30, 18, 12)); d = ImageDraw.Draw(im); gold = (196, 150, 70)
    d.rectangle((4, 4, W - 4, H - 4), outline=gold, width=10); d.rectangle((24, 24, W - 24, H - 24), outline=(150, 105, 50), width=4)
    for i in range(9):
        cx, cy = 60 + i * 49, H / 2 + 40 * math.sin(i * 1.1)
        for k in range(6):
            a = k * 1.047; d.ellipse((cx + 16 * math.cos(a) - 9, cy + 16 * math.sin(a) - 9, cx + 16 * math.cos(a) + 9, cy + 16 * math.sin(a) + 9), outline=gold, width=4)
        d.arc((cx - 30, cy - 60, cx + 60, cy + 60), 200, 340, fill=gold, width=5); d.arc((cx - 60, cy - 60, cx + 30, cy + 60), 20, 160, fill=gold, width=5)
    im.filter(ImageFilter.GaussianBlur(1)).save(f'{D}/carving.png')
    # red and gold embroidered valance
    im = Image.new('RGB', (W, H), (130, 30, 26)); d = ImageDraw.Draw(im)
    d.rectangle((0, 0, W, 20), fill=gold); d.rectangle((0, H - 30, W, H - 18), fill=gold)
    for i in range(8):
        cx = 32 + i * 64
        for k in range(8):
            a = k * .785; d.ellipse((cx + 14 * math.cos(a) - 7, 120 + 14 * math.sin(a) - 7, cx + 14 * math.cos(a) + 7, 120 + 14 * math.sin(a) + 7), fill=(220, 170, 150) if i % 2 else gold)
        d.polygon([(cx - 20, H - 18), (cx + 20, H - 18), (cx, H)], fill=gold)
    im.filter(ImageFilter.GaussianBlur(1)).save(f'{D}/valance.png')


def canvas(k, rng):
    """Painted canvases: ink branches, a watercolour street and an abstract field."""
    W, H = 768, 512
    if k == 0:
        im = Image.new('RGB', (W, H), (226, 220, 204)); d = ImageDraw.Draw(im)
        def branch(x, y, a, L, w):
            if w < 1.5: return
            x2, y2 = x + L * math.cos(a), y + L * math.sin(a); d.line((x, y, x2, y2), fill=(40, 38, 36), width=int(w))
            if w < 6:
                for _ in range(5):
                    px, py, r = x2 + rng.uniform(-30, 30), y2 + rng.uniform(-30, 30), rng.uniform(6, 16)
                    d.ellipse((px - r, py - r, px + r, py + r), fill=(190, 60, 40) if rng.random() < .6 else (60, 58, 54))
            for _ in range(3 if w > 8 else 2): branch(x2, y2, a + rng.uniform(-.8, .8), L * .78, w * .72)
        branch(260, H, -1.9, 120, 20); branch(420, H, -1.4, 120, 18); branch(520, H, -1.1, 100, 14)
    elif k == 1:
        a = np.asarray(crop(5, W, H), np.float32) / 255
        a = cv2.bilateralFilter(a, 9, .3, 9); a = .35 + .65 * a
        im = Image.fromarray((np.clip(a * [1.02, 1, .95], 0, 1) * 255).astype(np.uint8))
    else:
        a = np.asarray(crop(2, W, H), np.float32) / 255
        im = Image.fromarray((a * 255).astype(np.uint8))
    im.filter(ImageFilter.GaussianBlur(1)).save(f'{D}/canvas{k}.png')


def idle(rng):
    """Meeting-room display waiting for a call, and a retail promotion card."""
    im = Image.new('RGB', (640, 360), (36, 74, 150)); d = ImageDraw.Draw(im)
    d.rectangle((60, 150, 180, 190), fill=(220, 228, 240)); words(d, 60, 210, 200, 12, (180, 196, 226), rng)
    im.save(f'{D}/screen6.png')
    im = Image.new('RGB', (256, 384), (236, 232, 226)); d = ImageDraw.Draw(im)
    d.rectangle((0, 0, 256, 110), fill=(170, 40, 40)); words(d, 30, 40, 196, 30, (240, 240, 240), rng)
    for j in range(8): words(d, 24, 140 + j * 28, 200 - rng.uniform(0, 60), 12, (60, 60, 64), rng)
    im.save(f'{D}/promo.png')


def main():
    rng = np.random.default_rng(11)
    for k in range(len(FOOD)): food(k)
    for k in range(4): menu(k, rng)
    for k in range(6): screen(k, rng)
    idle(rng); carving(rng)
    for k in range(2): rug(k, rng)
    for k in range(3): canvas(k, rng)
    for k in range(2): board(k, rng); scroll(k, rng)
    for k in range(16): pack(k, rng)
    notices(rng); lightbox(4)
    # broad, seamless field of smudges and traffic wear for floors and walls
    a = lum(lin(load(fetch.texture('concrete_floor_worn_001', '1k', ['diff'])['diff'], 1024)))
    b = lum(lin(load(fetch.texture('Concrete035', '1k', ['diff'])['diff'], 1024)))
    f = (a - a.mean()) / a.std() + .5 * (b - b.mean()) / b.std()
    f = f - blur(f, 160)
    save(np.clip(.5 + f / f.std() * .18, 0, 1), f'{D}/field.png')
    return surfaces(rng)
