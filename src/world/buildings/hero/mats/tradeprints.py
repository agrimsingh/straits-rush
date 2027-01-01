"""Prints for the trade rooms in trades.py: packaging, book covers, paintings, rate boards, signboards and photographic adverts.
python3 tradeprints.py"""
import json, math, os
from urllib.parse import quote
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
import fetch, prints, room_assets
from common import WORK

D = f'{WORK}/tradeprints'
rng = np.random.default_rng(29)
# CC0 props beyond those in room_assets.py
MODELS = ['wicker_basket_01', 'wicker_basket_02']
# CC0 photographs on Wikimedia Commons for campaign adverts: print -> (file, author, horizontal centre of the crop)
ADVERTS = {
    'ad0': ('Reading_glasses_(30992132360).jpg', 'freestocks.org', .5),
    'ad1': ('Elegant_business_watch_(Unsplash).jpg', 'rawpixel.com', .5),
    'ad5': ('Green_latte_cup_and_sunglasses_(Unsplash).jpg', 'Blubel', .3),
}


def words(d, x, y, w, h, col):
    e = x + w; g = max(2, h * .5)
    while x < e - h:
        L = min(e - x, rng.uniform(2, 5) * h)
        for t in np.arange(x, x + L - g * .5, g * 1.4): d.rectangle((t, y + h * rng.choice([0, .3, .3]), t + g, y + h), fill=col)
        x += L + h * .9


def glyphs(d, x, y, n, s, col):
    """Square stroke clusters that read as characters from a distance."""
    for i in range(n):
        X = x + i * s * 1.3; w = max(2, int(s * .11))
        for _ in range(3):
            t = rng.uniform(.1, .9) * s; d.line((X + s * rng.uniform(0, .3), y + t, X + s * rng.uniform(.7, 1), y + t), fill=col, width=w)
            t = rng.uniform(.1, .9) * s; d.line((X + t, y + s * rng.uniform(0, .3), X + t, y + s * rng.uniform(.7, 1)), fill=col, width=w)
        d.line((X + s * .4, y + s * .5, X + s * .05, y + s), fill=col, width=w); d.line((X + s * .6, y + s * .5, X + s * .95, y + s), fill=col, width=w)


def out(im, name, soft=.8):
    (im.filter(ImageFilter.GaussianBlur(soft)) if soft else im).save(f'{D}/{name}.png')


def shade(c, k): return tuple(int(min(255, v * k)) for v in c)


def packs():
    sets = {
        'gp': [(196, 52, 44), (40, 92, 170), (232, 176, 40), (52, 140, 84), (226, 116, 40), (236, 232, 222), (150, 70, 140), (120, 76, 50), (60, 160, 190), (40, 40, 44)],
        'pp': [(238, 238, 236), (232, 236, 240), (240, 232, 232), (236, 240, 232), (60, 120, 190), (70, 160, 120), (230, 140, 160), (240, 190, 80)],
    }
    for key, pal in sets.items():
        for k, bg in enumerate(pal):
            acc = pal[(k + 4) % len(pal)] if key == 'pp' else pal[(k + 5) % len(pal)]
            fg = (240, 238, 232) if sum(bg) < 500 else (50, 54, 64)
            im = Image.new('RGB', (96, 144), bg); d = ImageDraw.Draw(im)
            m = k % 4
            if m == 0: d.rectangle((0, 90, 96, 144), fill=acc); d.ellipse((24, 36, 72, 84), fill=shade(acc, 1.1))
            elif m == 1: d.polygon([(0, 110), (96, 70), (96, 144), (0, 144)], fill=acc); d.rectangle((14, 40, 82, 64), fill=fg)
            elif m == 2: d.rectangle((0, 0, 96, 30), fill=acc); [d.ellipse((18 + i * 32, 60, 46 + i * 32, 88), fill=acc) for i in range(2)]
            else: d.rectangle((0, 50, 96, 96), fill=acc); d.rectangle((30, 58, 66, 88), fill=bg)
            words(d, 10, 12 if m != 2 else 38, 70, 10, fg); words(d, 12, 120, 60, 6, fg)
            out(im, f'{key}{k}')
    pal = [(170, 60, 50), (40, 70, 120), (220, 200, 150), (50, 110, 90), (230, 228, 220), (30, 30, 34), (210, 150, 50), (120, 80, 130)]
    for k, bg in enumerate(pal):
        fg = (235, 230, 220) if sum(bg) < 500 else (40, 40, 44)
        im = Image.new('RGB', (128, 180), bg); d = ImageDraw.Draw(im)
        words(d, 16, 20, 96, 14, fg); words(d, 16, 44, 70, 10, fg)
        if k % 2: d.ellipse((34, 80, 94, 140), fill=pal[(k + 3) % 8])
        else: d.rectangle((20, 80, 108, 140), fill=pal[(k + 3) % 8])
        words(d, 30, 156, 68, 7, fg); out(im, f'cover{k}')


def paintings():
    pals = [[(214, 200, 176), (176, 84, 52), (40, 60, 80), (214, 160, 70)], [(30, 44, 70), (70, 120, 150), (220, 214, 200), (190, 120, 80)],
            [(226, 222, 212), (40, 40, 42), (150, 140, 126), (170, 50, 40)], [(60, 90, 70), (200, 180, 110), (230, 220, 200), (120, 60, 50)],
            [(200, 150, 140), (90, 60, 80), (236, 220, 200), (60, 90, 110)], [(236, 230, 214), (50, 50, 50), (120, 120, 116), (170, 40, 36)]]
    for k, p in enumerate(pals):
        W, H = 512, 384
        im = Image.new('RGB', (W, H), p[0]); d = ImageDraw.Draw(im)
        if k in (0, 3):
            for i in range(7):
                x, y = rng.uniform(-50, W - 100), rng.uniform(-40, H - 80)
                d.rectangle((x, y, x + rng.uniform(80, 260), y + rng.uniform(60, 200)), fill=p[1 + i % 3])
            d.ellipse((250, 90, 400, 240), fill=p[3])
        elif k in (1, 4):
            for i in range(60):
                y = rng.uniform(0, H); c = shade(p[rng.integers(1, 4)], rng.uniform(.8, 1.15)); x = rng.uniform(-100, W)
                d.line((x, y, x + rng.uniform(100, 400), y + rng.uniform(-40, 40)), fill=c, width=int(rng.uniform(8, 40)))
        elif k == 2:
            d.arc((100, 60, 400, 360), 180, 400, fill=p[1], width=40); d.rectangle((300, 200, 380, 280), fill=p[3]); d.line((60, 300, 450, 280), fill=p[2], width=10)
        else:  # ink landscape
            for j, (base, c) in enumerate(((220, (170, 168, 160)), (280, (120, 120, 116)), (340, (60, 60, 60)))):
                xs = np.arange(0, W + 16, 16); ys = base - 60 * np.sin(xs / 70 + j * 2) - 25 * np.sin(xs / 23 + j) - 40
                d.polygon([(0, H)] + list(zip(xs.tolist(), ys.tolist())) + [(W, H)], fill=c)
            d.rectangle((430, 40, 456, 66), fill=p[3])
        a = np.asarray(im.filter(ImageFilter.GaussianBlur(3)), np.float32)
        a += rng.normal(0, 7, (H, W, 1))
        out(Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)), f'paint{k}', 1)


def boards():
    im = Image.new('RGB', (768, 320), (12, 14, 18)); d = ImageDraw.Draw(im)
    d.rectangle((0, 0, 768, 40), fill=(20, 90, 60)); words(d, 200, 12, 360, 16, (240, 240, 230))
    flags = [(200, 40, 40), (40, 80, 180), (230, 180, 40), (40, 140, 80), (230, 230, 230), (230, 120, 40)]
    for r in range(8):
        for c in range(2):
            x, y = 20 + c * 380, 54 + r * 33
            d.rectangle((x, y, x + 34, y + 20), fill=flags[(r + c * 3) % 6]); d.rectangle((x, y + 10, x + 34, y + 20), fill=flags[(r * 2 + c + 1) % 6])
            words(d, x + 48, y + 4, 80, 13, (230, 230, 230)); words(d, x + 150, y + 4, 80, 13, (90, 230, 120)); words(d, x + 250, y + 4, 80, 13, (250, 120, 70))
    out(im, 'rates')
    for k, (bg, fg) in enumerate((((120, 20, 18), (230, 190, 90)), ((24, 20, 18), (220, 180, 90)), ((30, 70, 50), (230, 210, 150)), ((200, 160, 60), (120, 20, 16)))):
        im = Image.new('RGB', (768, 160), bg); d = ImageDraw.Draw(im)
        d.rectangle((8, 8, 760, 152), outline=fg, width=6); glyphs(d, 384 - 2.6 * 96 + 14, 32, 4, 96, fg); out(im, f'plaque{k}', 1.5)
    for k, (bg, fg) in enumerate((((20, 110, 70), (245, 245, 240)), ((20, 130, 130), (245, 245, 240)), ((24, 60, 130), (245, 245, 240)), ((240, 238, 232), (40, 40, 44)), ((90, 56, 34), (236, 214, 170)), ((230, 150, 30), (60, 30, 20)))):
        im = Image.new('RGB', (1024, 128), bg); d = ImageDraw.Draw(im)
        d.ellipse((330, 34, 390, 94), outline=fg, width=10); words(d, 420, 46, 300, 36, fg); out(im, f'brand{k}', 1.5)
    # campaign and service posters
    for k, (a, b) in enumerate((((226, 206, 186), (120, 80, 60)), ((30, 40, 60), (200, 170, 120)), ((236, 236, 232), (40, 120, 170)), ((226, 196, 120), (160, 50, 40)), ((200, 220, 210), (50, 100, 90)))):
        im = Image.new('RGB', (256, 384), a); d = ImageDraw.Draw(im)
        if k < 2: words(d, 40, 320, 176, 16, b)  # replaced by adverts()
        elif k == 3:
            d.ellipse((48, 90, 208, 250), fill=b); words(d, 80, 150, 96, 40, a); words(d, 40, 36, 176, 22, b); words(d, 50, 300, 156, 14, b)
        else:
            d.rectangle((0, 0, 256, 70), fill=b); words(d, 24, 26, 180, 18, a)
            for r in range(6): d.ellipse((24, 96 + r * 44, 52, 124 + r * 44), fill=b); words(d, 66, 104 + r * 44, 150, 10, (60, 64, 70))
        out(im, f'ad{k}', 1.2)
    # devotional print
    im = Image.new('RGB', (256, 320), (150, 40, 30)); d = ImageDraw.Draw(im)
    for i in range(24):
        t = i * math.pi / 12; d.line((128, 130, 128 + 200 * math.cos(t), 130 + 200 * math.sin(t)), fill=(190, 80, 30), width=8)
    d.ellipse((58, 50, 198, 190), fill=(240, 190, 70)); d.ellipse((104, 86, 152, 140), fill=(200, 120, 70))
    d.polygon([(128, 50), (108, 96), (148, 96)], fill=(250, 220, 110)); d.polygon([(128, 140), (70, 260), (186, 260)], fill=(40, 110, 90))
    d.ellipse((50, 240, 206, 290), fill=(230, 120, 150)); out(im, 'shrine', 2)


def lay(photo, name, cx, band=(236, 232, 224), ink=(50, 46, 44)):
    """Campaign poster: a photograph over a band of type."""
    W, H, ph = 384, 576, 470
    sc = max(W / photo.width, ph / photo.height)
    photo = photo.resize((max(W, round(photo.width * sc)), max(ph, round(photo.height * sc))), Image.LANCZOS)
    x = int(min(photo.width - W, max(0, cx * photo.width - W / 2))); y = (photo.height - ph) // 2
    im = Image.new('RGB', (W, H), band); im.paste(photo.crop((x, y, x + W, y + ph)), (0, 0))
    d = ImageDraw.Draw(im); words(d, 70, ph + 30, 250, 22, ink); words(d, 120, ph + 70, 150, 10, ink)
    out(im, name, .6)


def adverts():
    for name, (f, _, cx) in ADVERTS.items():
        p = fetch.cached(f'https://commons.wikimedia.org/wiki/Special:FilePath/{quote(f)}?width=800', f'{fetch.CACHE}/adverts/{name}.jpg')
        lay(Image.open(p).convert('RGB'), name, cx, *(((28, 26, 24), (214, 180, 110)) if name == 'ad1' else ()))
    lay(prints.food(0), 'ad6', .5, (230, 200, 204), (110, 50, 60))
    lay(prints.food(3), 'ad7', .5, (200, 50, 30), (245, 235, 220))


def main():
    os.makedirs(D, exist_ok=True); packs(); paintings(); boards(); adverts()
    p = f'{room_assets.D}/assets.json'; a = json.load(open(p))
    a['models'].update(zip(MODELS, fetch.pmap(fetch.model, MODELS))); json.dump(a, open(p, 'w'))


if __name__ == '__main__':
    main()
