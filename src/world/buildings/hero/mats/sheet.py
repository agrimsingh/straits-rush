"""Contact sheets: each material tiled 2x2 under raking light, and every interior at its real aspect."""
import glob, json, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from common import WORK, lin, srgb, load

FONTS = ['/System/Library/Fonts/Supplemental/Arial.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf']


def font(n):
    for f in FONTS:
        if os.path.exists(f): return ImageFont.truetype(f, n)
    return ImageFont.load_default()


def lit(base, n=256):
    a = lin(load(base + '_a.png', n))
    nm = load(base + '_n.png', n) * 2 - 1
    o = load(base + '_o.png', n)
    L = np.array([-.55, .6, .58], np.float32); L /= np.linalg.norm(L)
    d = np.clip((nm * L).sum(-1), 0, 1)
    H = L + [0, 0, 1]; H /= np.linalg.norm(H)
    p = 2 / np.maximum(o[..., 1] ** 4, .002)
    spec = np.clip((nm * H).sum(-1), 0, 1) ** p * (1 - o[..., 1]) * .25
    return srgb(a * (1.25 * d + .35 * o[..., 0])[..., None] + spec[..., None])


def img(a):
    return Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8))


def materials(out, t=200, cols=4):
    rows = json.load(open(f'{WORK}/materials.json'))
    S = Image.new('RGB', (cols * t * 2, (len(rows) + cols - 1) // cols * (t + 20)), (24, 24, 24)); d = ImageDraw.Draw(S)
    for k, r in enumerate(rows):
        base = f'{WORK}/layers/{k:02}_{r["name"]}'
        x, y = (k % cols) * t * 2, (k // cols) * (t + 20)
        S.paste(img(lit(base, t)), (x, y))
        S.paste(img(np.tile(load(base + '_a.png', t // 2), (2, 2, 1))), (x + t, y))
        d.text((x + 4, y + t + 2), f'{r["name"]}  {r["size"]} m  {r["src"]}', font=font(14), fill='white')
    S.save(out, quality=88)


def rooms(out, h=150):
    sets = json.load(open(f'{WORK}/rooms.json'))
    files = sorted(glob.glob(f'{WORK}/rooms/*.png'))
    per = max(s['count'] for s in sets)
    w = 1600 // per
    S = Image.new('RGB', (1600, len(sets) * (h + 4)), (24, 24, 24)); d = ImageDraw.Draw(S)
    for j, s in enumerate(sets):
        for v in range(s['count']):
            tw = min(w - 4, int(h * s['aspect'])); th = int(tw / s['aspect'])
            S.paste(Image.open(files[s['first'] + v]).convert('RGB').resize((tw, th), Image.LANCZOS), (v * w, j * (h + 4)))
        d.text((6, j * (h + 4) + 4), s['name'], font=font(16), fill='white', stroke_width=2, stroke_fill='black')
    S.save(out, quality=88)


if __name__ == '__main__':
    o = sys.argv[1]; os.makedirs(o, exist_ok=True)
    materials(f'{o}/materials.jpg')
    if os.path.exists(f'{WORK}/rooms.json'):
        rooms(f'{o}/rooms.jpg')
        a, b = Image.open(f'{o}/materials.jpg'), Image.open(f'{o}/rooms.jpg')
        c = Image.new('RGB', (a.width, a.height + b.height)); c.paste(a); c.paste(b, (0, a.height)); c.save(f'{o}/contact-sheet.jpg', quality=85)
