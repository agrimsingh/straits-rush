#!/usr/bin/env python3
"""Downloads CC0 Poly Haven scans and prepares the hero texture layers and sign atlas.

usage: textures.py <cacheDir> <workDir>
Writes <layer>_a.png (albedo, mean 0.5 linear), <layer>_n.png (normal xy, roughness) and atlas.png.
"""
import json, math, os, random, sys
from concurrent.futures import ThreadPoolExecutor
from urllib import request

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

CACHE, WORK = sys.argv[1], sys.argv[2]
N = 512
# name, scan, albedo contrast, normal strength, roughness mean, roughness spread, keep chroma
LAYERS = [
    ('paint', 'blue_metal_plate', 0.35, 0.6, 0.42, 0.12, 0.0),
    ('steel', 'metal_plate_02', 0.3, 0.5, 0.38, 0.14, 0.0),
    ('iron', 'granular_concrete', 0.5, 0.7, 0.5, 0.12, 0.0),
    ('wood', 'teak_veneer', 1.0, 1.0, 0.55, 0.12, 0.3),
    ('concrete', 'concrete_wall_008', 0.8, 1.0, 0.85, 0.1, 0.3),
    ('granite', 'rock_surface', 0.8, 0.8, 0.6, 0.12, 0.3),
    ('clay', 'clay_plaster', 0.8, 1.0, 0.82, 0.1, 0.5),
    ('soil', 'wood_chips', 1.0, 1.2, 0.92, 0.06, 0.3),
    ('leaf', 'leafy_grass', 1.1, 1.0, 0.62, 0.15, 0.15),
    ('plastic', 'green_metal_rust', 0.3, 0.4, 0.45, 0.15, 0.0),
    ('worn', 'dirty_concrete', 1.0, 0.6, 0.8, 0.1, 0.0),
]


def fetch(u):
    return request.urlopen(request.Request(u, headers={'User-Agent': 'roads-hero/1.0'}), timeout=120).read()


def download(i):
    d = f'{CACHE}/{i}'
    if os.path.exists(d + '/ok'):
        return
    os.makedirs(d, exist_ok=True)
    f = json.loads(fetch(f'https://api.polyhaven.com/files/{i}'))
    for k, v in {'Diffuse': 'diff', 'nor_gl': 'nor', 'Rough': 'rough'}.items():
        e = f[k]['1k']
        open(f'{d}/{v}.jpg', 'wb').write(fetch((e.get('jpg') or e['png'])['url']))
    open(d + '/ok', 'w').close()


def load(p):
    return np.asarray(Image.open(p).convert('RGB').resize((N, N), Image.LANCZOS), dtype=np.float32) / 255


def save(a, p):
    Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)).save(p)


def lin(c): return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
def srgb(c): return np.where(c <= 0.0031308, c * 12.92, 1.055 * np.maximum(c, 0) ** (1 / 2.4) - 0.055)


os.makedirs(WORK, exist_ok=True)
with ThreadPoolExecutor(6) as ex:
    list(ex.map(download, [l[1] for l in LAYERS]))

for i, (name, scan, con, ns, rm, rs, chroma) in enumerate(LAYERS):
    d = f'{CACHE}/{scan}'
    a = lin(load(d + '/diff.jpg'))
    a = a / a.reshape(-1, 3).mean(0)
    g = a.mean(-1, keepdims=True)
    a = g + (a - g) * chroma
    a = np.clip(0.5 * (1 + (a - 1) * con), 0.05, 1.0)
    save(srgb(a), f'{WORK}/{i:02}_a.png')
    n = (load(d + '/nor.jpg')[..., :2] * 2 - 1) * ns
    n -= n.reshape(-1, 2).mean(0)
    r = load(d + '/rough.jpg')[..., 0]
    r = rm + np.clip((r - r.mean()) / (r.std() + 1e-4), -2.5, 2.5) * rs * 0.6
    save(np.concatenate([n * 0.5 + 0.5, r[..., None]], -1), f'{WORK}/{i:02}_n.png')

# ---- sign atlas, 1024 x 1024. Rects must match RECTS in kit.py.
A = Image.new('RGB', (1024, 1024), (60, 64, 68))
D = ImageDraw.Draw(A)
rng = random.Random(4)


def font(s, bold=True):
    for p in (['/System/Library/Fonts/Supplemental/Arial Bold.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'] if bold else
              ['/System/Library/Fonts/Supplemental/Arial.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf']):
        if os.path.exists(p):
            return ImageFont.truetype(p, s)
    return ImageFont.load_default(s)


def poster(x, y, w, h, top, bot, title, sub):
    for k in range(h):
        t = k / h
        D.line([(x, y + k), (x + w, y + k)], fill=tuple(int(top[c] + (bot[c] - top[c]) * t) for c in range(3)))
    cx, cy = x + w // 2, y + int(h * 0.55)
    for k in range(9):
        r = int(w * (0.42 - k * 0.04))
        col = tuple(min(255, int(c * (0.7 + k * 0.08))) for c in (230, 150 + 8 * k, 60 + 10 * k))
        D.ellipse([cx - r + k * 4, cy - r, cx + r + k * 4, cy + r], fill=col)
    for k in range(14):
        px, py, r = x + rng.randint(20, w - 20), y + rng.randint(int(h * .3), int(h * .8)), rng.randint(6, 22)
        D.ellipse([px - r, py - r, px + r, py + r], fill=(250, 235 - k * 6, 200 - k * 10))
    D.rectangle([x, y + h - 70, x + w, y + h], fill=(30, 40, 60))
    D.text((cx, y + 50), title, font=font(38), fill='white', anchor='mm')
    D.text((cx, y + h - 35), sub, font=font(22, False), fill='white', anchor='mm')


poster(0, 0, 320, 480, (150, 170, 60), (70, 110, 50), 'GARDEN DAYS', 'Open every weekend')
poster(320, 0, 320, 480, (40, 110, 170), (20, 50, 110), 'RIVER LIGHTS', 'Along the promenade')
# timetable
x, y, w, h = 640, 0, 384, 480
D.rectangle([x, y, x + w, y + h], fill=(236, 238, 236))
D.rectangle([x, y, x + w, y + 44], fill=(30, 90, 150))
D.text((x + 14, y + 22), '03011  Fullerton Sq', font=font(22), fill='white', anchor='lm')
svc = ['10', '10e', '57', '70', '100', '107', '130', '131', '167', '196', '196e', '652']
for k, s in enumerate(svc):
    cx, cy = x + 10 + (k % 3) * 124, y + 54 + (k // 3) * 105
    D.rectangle([cx, cy, cx + 116, cy + 98], fill=(250, 250, 248), outline=(170, 175, 180))
    D.rectangle([cx, cy, cx + 116, cy + 20], fill=(40, 130, 80))
    D.text((cx + 6, cy + 10), s, font=font(16), fill='white', anchor='lm')
    D.line([(cx + 12, cy + 28), (cx + 12, cy + 92)], fill=(200, 60, 50), width=3)
    for j in range(8):
        D.line([(cx + 20, cy + 30 + j * 8), (cx + 40 + rng.randint(20, 68), cy + 30 + j * 8)], fill=(120, 125, 130), width=3)
# route map
x, y, w, h = 0, 480, 384, 400
D.rectangle([x, y, x + w, y + h], fill=(225, 230, 220))
D.polygon([(x, y + 250), (x + 150, y + 180), (x + w, y + 230), (x + w, y + 300), (x + 150, y + 240), (x, y + 320)], fill=(140, 185, 220))
for k in range(40):
    px, py = x + rng.randint(0, w - 50), y + rng.randint(50, 170)
    D.rectangle([px, py, px + rng.randint(15, 40), py + rng.randint(12, 30)], fill=(200, 200, 190) if k % 4 else (170, 205, 150))
for col in [(210, 50, 50), (40, 140, 70), (230, 150, 30), (120, 60, 160)]:
    pts = [(x + 10 + j * 60, y + rng.randint(70, 380)) for j in range(7)]
    D.line(pts, fill=col, width=5)
    for p in pts: D.ellipse([p[0] - 6, p[1] - 6, p[0] + 6, p[1] + 6], fill='white', outline=col, width=2)
D.rectangle([x, y, x + w, y + 44], fill=(30, 90, 150))
D.text((x + 14, y + 22), 'Bus services', font=font(22), fill='white', anchor='lm')
# fascia
D.rectangle([0, 896, 1024, 1024], fill=(52, 62, 70))
D.text((40, 960), 'Fullerton Rd', font=font(76, False), fill=(235, 238, 240), anchor='lm')
D.text((990, 960), 'B01', font=font(70, False), fill=(235, 238, 240), anchor='rm')
# chevron band: wraps once around the bollard
x, y, w, h = 384, 480, 512, 256
band = Image.new('RGB', (w, h), (25, 25, 25)); B = ImageDraw.Draw(band)
for rep in range(2):
    ox = rep * 256
    for k in range(-2, 4):
        yy = k * 96
        B.polygon([(ox, yy), (ox + 128, yy + 80), (ox + 256, yy), (ox + 256, yy + 48), (ox + 128, yy + 128), (ox, yy + 48)], fill=(235, 170, 20))
A.paste(band, (x, y))
# reflective strip
for k in range(8):
    D.rectangle([384 + k * 64, 760, 448 + k * 64, 824], fill=(200, 30, 30) if k % 2 else (235, 235, 230))
A.save(f'{WORK}/atlas.png')
