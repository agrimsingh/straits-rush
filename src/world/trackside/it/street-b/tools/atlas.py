"""Draws the sign atlas and wear masks of the temporary street-race kit.
python3 atlas.py OUT_DIR   (needs Pillow and numpy)
Writes atlas.webp and atlas.json. Every name and mark is invented.
"""
import json, math, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

OUT = sys.argv[1] if len(sys.argv) > 1 else '.'
os.makedirs(OUT, exist_ok=True)
N = 2048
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
    'helv': (F + 'HelveticaNeue.ttc', 1),
}
rng = np.random.default_rng(7)
img = Image.new('RGB', (N, N), (60, 60, 60))
rects = {}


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


def place(name, cell, x, y, pad=6):
    """Paste with edge padding so mips don't bleed."""
    w, h = cell.size
    a = np.pad(np.asarray(cell), ((pad, pad), (pad, pad), (0, 0)), mode='edge')
    img.paste(Image.fromarray(a), (x, y))
    rects[name] = [(x + pad + 1) / N, 1 - (y + pad + h - 1) / N, (x + pad + w - 1) / N, 1 - (y + pad + 1) / N]


# ---------------------------------------------------------------- marks
def mark(d, kind, cx, cy, r, c1, c2):
    if kind == 'wave':
        for i in range(3):
            y = cy - r * 0.55 + i * r * 0.55
            pts = [(cx - r + t * 2 * r, y + math.sin(t * 6.28) * r * 0.2) for t in np.linspace(0, 1, 24)]
            d.line(pts, fill=c1 if i != 1 else c2, width=int(r * 0.28), joint='curve')
    elif kind == 'ring':
        d.ellipse((cx - r, cy - r, cx + r, cy + r), outline=c1, width=int(r * 0.34))
        d.pieslice((cx - r * 0.5, cy - r * 0.5, cx + r * 0.5, cy + r * 0.5), 200, 20, fill=c2)
    elif kind == 'chev':
        for i, c in enumerate((c2, c1)):
            x = cx - r * 0.9 + i * r * 0.8
            d.polygon([(x, cy - r), (x + r * 0.55, cy - r), (x + r * 1.2, cy), (x + r * 0.55, cy + r), (x, cy + r), (x + r * 0.65, cy)], fill=c)
    elif kind == 'leaf':
        for sgn, c in ((1, c1), (-1, c2)):
            pts = [(cx + sgn * r * 0.95 * math.sin(t * math.pi) ** 0.8 * 0.75 + sgn * r * 0.06, cy - r * 1.1 + t * r * 2.1) for t in np.linspace(0, 1, 20)]
            d.polygon(pts, fill=c)
    elif kind == 'sun':
        for i in range(10):
            a = i * math.pi / 5
            d.line((cx + math.cos(a) * r * 0.72, cy + math.sin(a) * r * 0.72, cx + math.cos(a) * r * 1.1, cy + math.sin(a) * r * 1.1), fill=c2, width=int(r * 0.18))
        d.ellipse((cx - r * 0.52, cy - r * 0.52, cx + r * 0.52, cy + r * 0.52), fill=c1)
    elif kind == 'bars':
        for i in range(4):
            x = cx - r + i * r * 0.52; h = r * (0.8 + 0.4 * i)
            d.polygon([(x, cy + r), (x + r * 0.38, cy + r), (x + r * 0.6, cy + r - h), (x + r * 0.22, cy + r - h)], fill=c1 if i < 3 else c2)
    elif kind == 'drop':
        d.ellipse((cx - r * 0.7, cy - r * 0.2, cx + r * 0.7, cy + r * 1.1), fill=c1)
        d.polygon([(cx, cy - r * 1.1), (cx + r * 0.62, cy + r * 0.2), (cx - r * 0.62, cy + r * 0.2)], fill=c1)
        d.ellipse((cx - r * 0.35, cy + r * 0.2, cx - r * 0.05, cy + r * 0.6), fill=c2)
    elif kind == 'hex':
        d.regular_polygon((cx, cy, r * 1.05), 6, fill=c1)
        d.regular_polygon((cx, cy, r * 0.5), 6, fill=c2)
    elif kind == 'sail':
        d.polygon([(cx - r * 0.1, cy - r), (cx - r * 0.1, cy + r * 0.5), (cx - r, cy + r * 0.5)], fill=c1)
        d.polygon([(cx + r * 0.1, cy - r * 0.7), (cx + r * 0.9, cy + r * 0.5), (cx + r * 0.1, cy + r * 0.5)], fill=c2)
        d.polygon([(cx - r, cy + r * 0.68), (cx + r, cy + r * 0.68), (cx + r * 0.6, cy + r), (cx - r * 0.7, cy + r)], fill=c1)


# name, font, bg, fg, accent, mark, style, tagline
SPONSORS = [
    ('STRAITS RUSH', 'avenirci', (22, 58, 112), (240, 238, 232), (214, 72, 44), 'chev', 'stripe', 'STREET SERIES'),
    ('TIDEWELL', 'futura', (232, 232, 228), (18, 62, 120), (40, 130, 180), 'wave', 'clean', ''),
    ('SQUALL', 'black', (30, 31, 34), (226, 182, 48), (226, 182, 48), '', 'band', 'TYRES'),
    ('KOPI CORNER', 'rock', (92, 48, 32), (238, 222, 190), (200, 130, 60), 'drop', 'frame', ''),
    ('PalmWright', 'gill', (20, 78, 58), (236, 236, 226), (170, 196, 90), 'leaf', 'clean', ''),
    ('OLLA FUEL', 'avenirci', (168, 36, 38), (242, 240, 234), (242, 240, 234), 'drop', 'clean', ''),
    ('LUMIRAH', 'helv', (214, 168, 40), (28, 30, 36), (28, 30, 36), 'sun', 'clean', ''),
    ('nineknot', 'treb', (24, 96, 150), (240, 242, 240), (240, 160, 50), 'sail', 'clean', 'MARINE'),
    ('TEKTALA', 'dinalt', (226, 228, 230), (34, 38, 44), (200, 50, 40), 'hex', 'side', 'ENGINEERING'),
    ('SAMPAN AIR', 'boldit', (236, 236, 232), (150, 30, 44), (30, 50, 100), 'chev', 'stripe', ''),
    ('BANDEKO', 'impact', (36, 40, 48), (236, 236, 232), (60, 150, 120), 'bars', 'clean', ''),
    ('Meranti', 'serifit', (112, 28, 44), (236, 214, 170), (236, 214, 170), '', 'frame', 'WATCHMAKERS'),
    ('KESTREL-9', 'avenirc', (210, 96, 30), (250, 246, 238), (40, 40, 44), 'ring', 'clean', 'LUBRICANTS'),
    ('HALCYRA', 'futura', (16, 96, 104), (238, 240, 236), (150, 210, 200), '', 'twin', ''),
    ('VANTORRA', 'black', (230, 230, 226), (30, 70, 150), (220, 60, 40), '', 'twin', ''),
    ('SELATAN', 'avenirc', (40, 44, 92), (238, 238, 240), (210, 60, 70), 'bars', 'side', 'LOGISTICS'),
]

BW, BH = 500, 160  # 3.125 : 1


def board(i, sp, w=BW, h=BH):
    name, k, bg, fg, ac, mk, style, tag = sp
    S = 2; W, H = w * S, h * S
    c = Image.new('RGB', (W, H), bg); d = ImageDraw.Draw(c)
    tr = 0.08 if name in ('HALCYRA', 'TEKTALA', 'LUMIRAH') else 0.0
    shear = 0.18 if k == 'black' else 0.0
    x0, x1, y0, y1 = W * 0.08, W * 0.92, H * 0.27, H * 0.73
    if style == 'stripe':
        d.polygon([(W * 0.80, H), (W * 0.90, 0), (W, 0), (W, H)], fill=ac)
        d.polygon([(W * 0.75, H), (W * 0.85, 0), (W * 0.875, 0), (W * 0.775, H)], fill=ac)
        x0, x1 = W * 0.06, W * 0.76
    if style == 'band':
        d.rectangle((0, H * 0.80, W, H), fill=ac)
        put(c, tag, 'bold', (W * 0.3, H * 0.835, W * 0.7, H * 0.965), bg, 0.5); tag = ''
        y0, y1 = H * 0.18, H * 0.64
    if style == 'frame':
        d.rectangle((W * 0.02, H * 0.07, W * 0.98, H * 0.93), outline=ac, width=int(H * 0.025))
        y0, y1 = H * 0.31, H * 0.69
    if style == 'side':
        d.rectangle((0, 0, H, H), fill=ac)
        mark(d, mk, H / 2, H / 2, H * 0.27, bg, ac); mk = ''
        x0, x1 = H * 1.15, W * 0.95
    if style == 'twin':
        d.rectangle((0, H * 0.86, W, H), fill=ac)
        for j in range(2):
            put(c, name, k, (W * (0.05 + j * 0.5), H * 0.32, W * (0.45 + j * 0.5), H * 0.58), fg, tr, shear)
        return age(c.resize((w, h), Image.LANCZOS), 100 + i)
    if mk:
        r = H * 0.2
        mark(d, mk, x0 + r, H / 2, r, fg if style != 'stripe' else ac, ac if ac != fg else bg)
        x0 += r * 2 + H * 0.14
    if tag:
        put(c, name, k, (x0, H * 0.22, x1, H * 0.60), fg, tr, shear)
        put(c, tag, 'bold', (x0 + W * 0.08, H * 0.68, x1 - W * 0.08, H * 0.79), ac if style == 'frame' else fg, 0.35)
    else:
        put(c, name, k, (x0, y0, x1, y1), fg, tr, shear)
    return age(c.resize((w, h), Image.LANCZOS), 100 + i)


for i, sp in enumerate(SPONSORS):
    place(f'b{i}', board(i, sp), (i % 4) * 512, (i // 4) * 172)

# Row at y=688: chevrons and distance boards.
Y = 688


def chevron(direction, bg, fg, seed, n=3, w=500, h=200):
    S = 2; W, H = w * S, h * S
    c = Image.new('RGB', (W, H), bg); d = ImageDraw.Draw(c)
    d.rounded_rectangle((10, 10, W - 10, H - 10), 24, outline=fg, width=10)
    step = (W - 80) / n
    for i in range(n):
        cx = 40 + step * (i + 0.5); a = step * 0.36; t = step * 0.36; m = H * 0.14
        pts = [(-a - t / 2, m), (-a + t / 2, m), (a + t / 2, H / 2), (-a + t / 2, H - m), (-a - t / 2, H - m), (a - t / 2, H / 2)]
        d.polygon([(cx + px * direction, py) for px, py in pts], fill=fg)
    return age(c.resize((w, h), Image.LANCZOS), seed, 0.7)


place('chevL', chevron(-1, (24, 25, 27), (238, 236, 228), 1), 0, Y)
place('chevR', chevron(1, (24, 25, 27), (238, 236, 228), 2), 512, Y)
place('chevL2', chevron(-1, (222, 170, 30), (24, 24, 24), 3), 1024, Y)
place('chevR2', chevron(1, (222, 170, 30), (24, 24, 24), 4), 1536, Y)
Y += 212  # 900

# Distance boards and small signs, 244 square.
def square(txt, bg, fg, seed, k='dinalt', sub=''):
    c = Image.new('RGB', (488, 488), bg); d = ImageDraw.Draw(c)
    d.rounded_rectangle((14, 14, 474, 474), 30, outline=fg, width=14)
    if sub:
        put(c, txt, k, (60, 110, 428, 270), fg); put(c, sub, 'bold', (70, 310, 418, 380), fg)
    else:
        put(c, txt, k, (60, 120, 428, 368), fg)
    return age(c.resize((244, 244), Image.LANCZOS), seed, 0.6)


place('d100', square('100', (236, 236, 232), (20, 20, 22), 11), 0, Y)
place('d50', square('50', (236, 236, 232), (20, 20, 22), 12), 256, Y)
place('marshal', square('MARSHAL', (214, 104, 28), (250, 248, 240), 13, 'avenirc', 'POST 4'), 512, Y)
c = Image.new('RGB', (488, 488), (20, 20, 22)); d = ImageDraw.Draw(c)
for i in range(12):
    for j in range(12):
        on = 2 <= i <= 9 and 2 <= j <= 9 and ((i - 2) // 2 + (j - 2) // 2) % 2 == 0
        d.ellipse((24 + i * 37, 24 + j * 37, 54 + i * 37, 54 + j * 37), fill=(230, 180, 40) if on else (44, 46, 48))
place('signal', c.resize((244, 244), Image.LANCZOS), 768, Y)
place('closed', square('ROAD', (236, 236, 232), (170, 30, 30), 14, 'avenirc', 'CLOSED'), 1024, Y)
place('turn', square('T1', (22, 58, 112), (240, 238, 232), 15), 1280, Y)
# Hazard stripes and reflective tape.
c = Image.new('RGB', (500, 244), (226, 170, 30)); d = ImageDraw.Draw(c)
for i in range(-3, 8):
    x = i * 100; d.polygon([(x, 244), (x + 50, 244), (x + 170, 0), (x + 120, 0)], fill=(26, 26, 26))
place('hazard', age(c, 16), 1536, Y)
Y += 256  # 1156

# Tall banners 180 x 500.
def banner(sp, i, w=180, h=500):
    name, k, bg, fg, ac, mk, style, tag = sp
    c = Image.new('RGB', (h * 2, w * 2), bg); d = ImageDraw.Draw(c)
    d.rectangle((0, 0, 90, w * 2), fill=ac if ac != fg else fg)
    put(c, name, k, (150, 90, h * 2 - 70, w * 2 - 90), fg)
    return age(c.resize((h, w), Image.LANCZOS).rotate(90, expand=True), 300 + i, 0.5)


for i, j in enumerate((0, 1, 2, 5, 4)):
    place(f'f{i}', banner(SPONSORS[j], i), i * 192, Y)

# Gantry banners.
def gantry(title, sub, bg, fg, ac, seed):
    W, H = 2152, 260
    c = Image.new('RGB', (W, H), bg); d = ImageDraw.Draw(c)
    q = 52
    for i in range(5):
        for j in range(5):
            if (i + j) % 2 == 0:
                d.rectangle((i * q, j * q, i * q + q, j * q + q), fill=fg)
                d.rectangle((W - (i + 1) * q, j * q, W - i * q, j * q + q), fill=fg)
    d.rectangle((300, 0, 340, H), fill=ac); d.rectangle((W - 340, 0, W - 300, H), fill=ac)
    put(c, title, 'avenirci', (420, 50, 1330, 210), fg)
    put(c, sub, 'avenirc', (1400, 95, 1760, 170), fg, 0.06)
    return age(c.resize((1076, 130), Image.LANCZOS), seed, 0.5)


place('g0', gantry('STRAITS RUSH', 'BUMBOAT BEND', (22, 58, 112), (240, 238, 232), (214, 72, 44), 21), 960, Y)
place('g1', gantry('STRAITS RUSH', 'SKYLINE LEAP', (34, 40, 52), (238, 238, 234), (220, 150, 40), 22), 960, Y + 142)

# Tyre-belt print and a long low board.
def belt(name, bg, fg, seed):
    c = Image.new('RGB', (620, 200), bg)
    put(c, name, 'black', (60, 55, 560, 145), fg, 0.04, 0.18)
    a = np.asarray(age(c, seed, 1.2)).astype(np.float32)
    s = fbm(200, 620, 8, seed, 3, 12.0)
    a *= (1 - np.clip((s - 0.6) * 1.5, 0, 0.3))[..., None]
    return Image.fromarray(a.astype(np.uint8))


for i, (n_, bg, fg) in enumerate((('SQUALL', (30, 62, 120), (232, 232, 228)), ('OLLA FUEL', (160, 38, 38), (236, 234, 228)), ('TEKTALA', (60, 62, 66), (226, 182, 48)), ('TIDEWELL', (222, 222, 218), (24, 60, 120)))):
    place(f'belt{i}', belt(n_, bg, fg, 31 + i).resize((316, 102), Image.LANCZOS), 960 + (i % 3) * 328, Y + 284 + (i // 3) * 114)
Y += 512  # 1668

# Lower strip: four more square-ish boards for crowd-barrier banners (2.4 : 1) and the wear masks.
for i, j in enumerate((0, 7, 9, 12, 6, 15)):
    place(f'c{i}', board(40 + i, SPONSORS[j], 459, 170), (i // 2) * 471 if i < 4 else 942, Y + (i % 2) * 182)

# Wear masks, tileable 256 square with wrapped padding: R grime, G horizontal scuffs, B fine grain.
M = 256
g1 = fbm(M, M, 64, 91, 5)
g1 = np.clip((g1 - g1.mean()) * 2.6 + 0.5, 0, 1)
sc = Image.new('L', (M * 3, M * 3), 0); d = ImageDraw.Draw(sc)
for _ in range(70):
    x, y = rng.uniform(0, M, 2); L = rng.uniform(15, 110); t = rng.uniform(-4, 4); v = int(rng.uniform(60, 255)); wd = int(rng.integers(1, 5))
    for ox in (0, M, 2 * M):
        for oy in (0, M, 2 * M):
            d.line((x + ox, y + oy, x + ox + L, y + oy + t), fill=v, width=wd)
sc = np.asarray(sc.filter(ImageFilter.GaussianBlur(0.8))).astype(np.float32)[M:2 * M, M:2 * M] / 255
g2 = np.clip(sc * (0.4 + fbm(M, M, 32, 92, 3)) * 1.3, 0, 1)
g3 = fbm(M, M, 8, 93, 3); g3 = np.clip((g3 - 0.5) * 2.5 + 0.5, 0, 1)
wear = (np.stack([g1, g2, g3], 2) * 255).astype(np.uint8)
P = 32
wp = np.pad(wear, ((P, P), (P, P), (0, 0)), mode='wrap')
wx, wy = 1600, Y + 20
img.paste(Image.fromarray(wp), (wx, wy))
rects['wear'] = [(wx + P) / N, 1 - (wy + P + M) / N, (wx + P + M) / N, 1 - (wy + P) / N]

img.save(os.path.join(OUT, 'atlas.webp'), quality=92, method=6)
img.save(os.path.join(OUT, 'atlas-preview.png'))
json.dump(rects, open(os.path.join(OUT, 'atlas.json'), 'w'))
print('atlas', len(rects), os.path.getsize(os.path.join(OUT, 'atlas.webp')))
