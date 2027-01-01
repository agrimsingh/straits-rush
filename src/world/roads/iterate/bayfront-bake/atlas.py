"""Draws the generated atlas: leaf clusters for the planted beds and the signs of the avenue.

  python3 atlas.py <out.webp>
"""
import math, os, random, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from cells import CELLS, SIZE

R = random.Random(11)
SS = 2


def font(px, bold=True):
    for f in (['/System/Library/Fonts/Supplemental/Arial Bold.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'] if bold else
              ['/System/Library/Fonts/Supplemental/Arial.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf']):
        if os.path.exists(f): return ImageFont.truetype(f, int(px))
    return ImageFont.load_default(int(px))


def narrow(px):
    f = '/System/Library/Fonts/Supplemental/Arial Narrow Bold.ttf'
    return ImageFont.truetype(f, int(px)) if os.path.exists(f) else font(px * 0.85)


def canvas(name, bg=(0, 0, 0, 0)):
    w, h = CELLS[name][2:]
    im = Image.new('RGBA', (w * SS, h * SS), bg)
    return im, ImageDraw.Draw(im), w * SS, h * SS


def tone(v, warm=0.0):
    v = max(0, min(255, v))
    return (int(min(255, v * (1 + warm))), int(v), int(max(0, v * (1 - warm * 1.5))), 255)


def leaf(d, x, y, a, L, W, v, warm=0.0, vein=True):
    """One leaf from its stalk, lit on one half."""
    ca, sa = math.cos(a), math.sin(a)
    P = lambda t, s: (x + ca * L * t - sa * W * s, y + sa * L * t + ca * W * s)
    ts = [i / 8 for i in range(9)]
    prof = lambda t: math.sin(math.pi * t ** 0.8) ** 0.8
    up = [P(t, prof(t)) for t in ts]; dn = [P(t, -prof(t)) for t in ts]
    d.polygon(up + dn[::-1], fill=tone(v * 0.7, warm))
    d.polygon([P(t, prof(t) * 0.9) for t in ts] + [P(t, 0) for t in ts[::-1]], fill=tone(v * 1.08, warm))
    d.polygon([P(t, -prof(t) * 0.9) for t in ts] + [P(t, 0) for t in ts[::-1]], fill=tone(v * 0.82, warm))
    d.polygon([P(t, prof(t) * 0.55) for t in ts[2:6]] + [P(t, prof(t) * 0.15) for t in ts[5:1:-1]], fill=tone(v * 1.15, warm + 0.03))
    if vein: d.line([P(0, 0), P(0.9, 0)], fill=tone(v * 1.3, warm + 0.05), width=max(1, int(W * 0.1)))


def cluster(name, n, L, W, seed, spread=0.46):
    r = random.Random(seed)
    im, d, w, h = canvas(name)
    cx, cy = w / 2, h / 2
    # twigs
    tips = []
    for i in range(14):
        a = i / 14 * 6.283 + r.uniform(-0.2, 0.2); l = w * r.uniform(0.25, spread * 0.85)
        tips.append((cx + math.cos(a) * l, cy + math.sin(a) * l))
        d.line([(cx, cy), tips[-1]], fill=(90, 75, 60, 255), width=5)
    for i in range(n):
        k = i / n
        tx, ty = r.choice(tips)
        t = r.uniform(0.2, 1.05)
        x = cx + (tx - cx) * t + r.gauss(0, w * 0.05); y = cy + (ty - cy) * t + r.gauss(0, w * 0.05)
        if math.hypot(x - cx, y - cy) > w * (spread - 0.06): continue
        a = math.atan2(y - cy, x - cx) + r.uniform(-1.3, 1.3)
        l = w * L * r.uniform(0.7, 1.25)
        leaf(d, x, y, a, l, l * W, 95 + 120 * k + r.uniform(-30, 30), r.uniform(-0.06, 0.08))
    return im


def hedge(name):
    """Opaque, tileable mass of clipped leaves."""
    r = random.Random(5)
    im, d, w, h = canvas(name, (55, 55, 55, 255))
    for i in range(2600):
        x, y, a = r.uniform(0, w), r.uniform(0, h), r.uniform(0, 6.283)
        l = w * r.uniform(0.035, 0.06); v = r.uniform(70, 150) + 80 * i / 2600; wm = r.uniform(-0.06, 0.08)
        for ox in (-w, 0, w):
            for oy in (-h, 0, h):
                if -l < x + ox < w + l and -l < y + oy < h + l: leaf(d, x + ox, y + oy, a, l, l * 0.3, v, wm, False)
    return im


def broad(name):
    r = random.Random(8)
    im, d, w, h = canvas(name)
    cx, cy = w / 2, h * 0.55
    for i in range(40):
        a = r.uniform(0, 6.283); l = w * r.uniform(0.25, 0.42)
        x, y = cx + r.gauss(0, 30), cy + r.gauss(0, 30)
        v = 100 + 110 * i / 40 + r.uniform(-20, 20)
        leaf(d, x, y, a, l, l * 0.3, v, r.uniform(-0.05, 0.06))
        ca, sa = math.cos(a), math.sin(a)
        for k in range(2, 7):
            t = k / 8
            for s in (-1, 1):
                px, py = x + ca * l * t, y + sa * l * t
                q = l * 0.2 * s
                d.line([(px, py), (px + ca * l * 0.12 - sa * q, py + sa * l * 0.12 + ca * q)], fill=tone(v * 0.75), width=3)
    return im


def blade(d, x, y, a, L, W, bend, v, warm=0.0, n=10):
    pts = []; ca = a
    for i in range(n + 1):
        pts.append((x, y)); ca = a + bend * (i / n) ** 1.5
        x += math.cos(ca) * L / n; y += math.sin(ca) * L / n
    for i in range(n):
        (x0, y0), (x1, y1) = pts[i], pts[i + 1]
        dx, dy = x1 - x0, y1 - y0; l = math.hypot(dx, dy) or 1; nx, ny = -dy / l, dx / l
        w0 = W * (1 - (i / n) ** 2) * min(1, 0.5 + i); w1 = W * (1 - ((i + 1) / n) ** 2)
        k = 0.55 + 0.6 * i / n
        d.polygon([(x0 + nx * w0, y0 + ny * w0), (x1 + nx * w1, y1 + ny * w1), (x1, y1), (x0, y0)], fill=tone(v * k * 1.1, warm))
        d.polygon([(x0 - nx * w0, y0 - ny * w0), (x1 - nx * w1, y1 - ny * w1), (x1, y1), (x0, y0)], fill=tone(v * k * 0.8, warm))
    return pts


def strap(name):
    """Rosette of long pointed leaves, rooted at the bottom centre."""
    r = random.Random(3)
    im, d, w, h = canvas(name)
    for i in range(34):
        s = r.uniform(-1, 1); a = -math.pi / 2 + s * 0.65
        L = h * r.uniform(0.55, 0.9) * (1 - abs(s) * 0.4)
        blade(d, w / 2 + r.gauss(0, 25), h - 8, a, L, w * r.uniform(0.022, 0.036), s * 0.8 + r.uniform(-0.2, 0.2), 110 + 100 * i / 34 + r.uniform(-20, 20), r.uniform(-0.08, 0.1))
    return im


def grass(name):
    r = random.Random(4)
    im, d, w, h = canvas(name)
    for i in range(150):
        s = r.uniform(-1, 1); a = -math.pi / 2 + s * 0.6
        L = h * r.uniform(0.4, 0.85) * (1 - abs(s) * 0.4)
        pts = blade(d, w / 2 + r.gauss(0, 40), h - 6, a, L, w * r.uniform(0.006, 0.011), s * 0.9 + r.uniform(-0.3, 0.3), 100 + 110 * i / 150 + r.uniform(-25, 25), r.uniform(0, 0.12))
        if i % 9 == 0 and i > 80:
            for (px, py) in pts[-4:]:
                for _ in range(14):
                    q = (px + r.gauss(0, 9), py + r.gauss(0, 9))
                    d.ellipse([q[0] - 5, q[1] - 5, q[0] + 5, q[1] + 5], fill=(225, 218, 205, 255))
    return im


def fan(name):
    """Fan palm leaf, stalk at the bottom centre."""
    r = random.Random(6)
    im, d, w, h = canvas(name)
    cx, cy = w / 2, h * 0.62
    d.line([(cx, h), (cx, cy)], fill=tone(150), width=22)
    n = 34
    for i in range(n):
        a = -math.pi / 2 + (i / (n - 1) - 0.5) * 4.6
        L = w * 0.47 * (0.75 + 0.25 * math.cos((i / (n - 1) - 0.5) * 3)) * r.uniform(0.93, 1.03)
        blade(d, cx, cy, a, L, w * 0.03, r.uniform(-0.08, 0.08), (190 if i % 2 else 150) + r.uniform(-15, 15), 0.0, 6)
    return im


def frond(name):
    r = random.Random(9)
    im, d, w, h = canvas(name)
    cx = w / 2
    for i in range(64):
        t = i / 64; y = h * (0.97 - t * 0.93)
        L = w * 0.5 * math.sin(math.pi * (0.15 + t * 0.8)) * r.uniform(0.9, 1.05)
        for s in (-1, 1):
            a = -math.pi / 2 + s * (1.15 - t * 0.5)
            blade(d, cx, y, a, L, w * 0.026, s * 0.3, r.uniform(140, 210), r.uniform(-0.04, 0.06), 5)
    d.line([(cx, h), (cx, h * 0.04)], fill=tone(200, 0.1), width=8)
    return im


def bloom(name):
    r = random.Random(12)
    im, d, w, h = canvas(name)
    im.alpha_composite(cluster(name, 120, 0.16, 0.3, 21))
    for _ in range(16):
        a = r.uniform(0, 6.28); q = r.uniform(0, w * 0.3); x, y = w / 2 + math.cos(a) * q, h / 2 + math.sin(a) * q
        for _ in range(9):
            px, py = x + r.gauss(0, 14), y + r.gauss(0, 14)
            d.ellipse([px - 8, py - 8, px + 8, py + 8], fill=(255, 120 + r.randint(0, 60), 90, 255))
    return im


# ---------- signs ----------
def ctext(d, xy, s, f, fill):
    d.text(xy, s, font=f, fill=fill, anchor='mm')


def bus(d, cx, cy, s, c, bg):
    d.rounded_rectangle([cx - s * 0.42, cy - s * 0.5, cx + s * 0.42, cy + s * 0.36], s * 0.12, fill=c)
    d.rounded_rectangle([cx - s * 0.33, cy - s * 0.34, cx + s * 0.33, cy + s * 0.02], s * 0.05, fill=bg)
    d.rectangle([cx - s * 0.18, cy - s * 0.45, cx + s * 0.18, cy - s * 0.4], fill=bg)
    for k in (-1, 1):
        d.ellipse([cx + k * s * 0.26 - s * 0.06, cy + s * 0.12, cx + k * s * 0.26 + s * 0.06, cy + s * 0.24], fill=bg)
        d.rectangle([cx + k * s * 0.26 - s * 0.08, cy + s * 0.3, cx + k * s * 0.26 + s * 0.08, cy + s * 0.48], fill=c)


def rows(d, x0, y0, x1, y1, r, gap=14, col=(90, 90, 90)):
    y = y0
    while y < y1:
        x = x0
        while x < x1 - 20:
            l = min(r.uniform(15, 70), x1 - x)
            d.rectangle([x, y, x + l, y + gap * 0.4], fill=col); x += l + 8
            if r.random() < 0.08: break
        y += gap


def stop(name, code, title, services):
    r = random.Random(code)
    im, d, w, h = canvas(name, (70, 78, 86, 255))
    blue, white = (38, 120, 178), (240, 240, 236)
    d.rectangle([20, 20, w - 20, 520], fill=blue)
    d.rectangle([20, 20, w - 20, 200], fill=(40, 70, 110))
    ctext(d, (w / 2, 110), 'BUS STOP', font(72), (240, 180, 60))
    bus(d, w / 2, 360, 260, white, blue)
    d.rectangle([20, 530, w - 20, 640], fill=(30, 80, 130)); ctext(d, (w / 2, 585), code, font(84), white)
    d.rectangle([20, 645, w - 20, 720], fill=white); ctext(d, (w / 2, 682), title, narrow(50 if len(title) < 20 else 42), (30, 40, 50))
    d.rectangle([20, 730, w - 20, 1200], fill=(150, 205, 110))
    for i in range(18):
        x, y = 28 + (i % 3) * 154, 738 + (i // 3) * 76
        if i < len(services):
            d.rectangle([x, y, x + 148, y + 70], fill=(222, 232, 214) if i % 7 else (200, 225, 190))
            ctext(d, (x + 74, y + 36), services[i], font(50), (40, 60, 50))
    d.rectangle([40, 1240, w - 40, h - 30], fill=(40, 44, 48)); d.rectangle([60, 1260, w - 60, h - 50], fill=(232, 232, 226))
    for k in range(6):
        y = 1280 + k * 118
        d.rectangle([75, y, w - 75, y + 22], fill=[(90, 160, 70), (200, 90, 60), (80, 120, 190)][k % 3])
        rows(d, 80, y + 34, w - 80, y + 105, r, 13)
    return im


def arrow(d, x, y, s, a, c):
    ca, sa = math.cos(a), math.sin(a)
    P = lambda u, v: (x + (u * ca - v * sa) * s, y + (u * sa + v * ca) * s)
    d.polygon([P(0.5, 0), P(0, -0.45), P(0, -0.16), P(-0.5, -0.16), P(-0.5, 0.16), P(0, 0.16), P(0, 0.45)], fill=c)


def direction(name, lines):
    im, d, w, h = canvas(name, (18, 98, 66, 255))
    white = (238, 238, 232)
    d.rounded_rectangle([14, 14, w - 14, h - 14], 40, outline=white, width=12)
    n = len(lines); step = (h - 80) / n
    for i, (t, a) in enumerate(lines):
        y = 40 + step * (i + 0.5)
        if a is not None: arrow(d, 120, y, 110, a, white)
        d.text((210, y), t, font=font(84), fill=white, anchor='lm')
    return im


def finger(name, t):
    im, d, w, h = canvas(name, (18, 98, 66, 255))
    white = (238, 238, 232)
    d.rounded_rectangle([12, 12, w - 12, h - 12], 30, outline=white, width=10)
    d.line([(190, 60), (90, h / 2), (190, h - 60)], fill=white, width=40, joint='curve')
    ctext(d, (w / 2 + 80, h / 2), t, font(110), white)
    return im


def plate(name, t, code):
    im, d, w, h = canvas(name, (24, 44, 74, 255))
    d.text((40, h / 2), t, font=font(84), fill=(240, 240, 236), anchor='lm')
    d.text((w - 40, h / 2), code, font=font(84), fill=(240, 240, 236), anchor='rm')
    return im


def info(name, seed):
    r = random.Random(seed)
    im, d, w, h = canvas(name, (236, 236, 230, 255))
    d.rectangle([0, 0, w, 110], fill=(30, 100, 160) if seed % 2 else (40, 120, 80))
    d.text((40, 55), 'Bus Services' if seed % 2 else 'Local Map', font=font(56), fill='white', anchor='lm')
    if seed % 2:
        for i in range(10):
            x, y = 30 + (i % 2) * 360, 140 + (i // 2) * 160
            d.rectangle([x, y, x + 340, y + 40], fill=r.choice([(200, 70, 60), (90, 150, 70), (70, 110, 180), (220, 150, 40)]))
            d.text((x + 12, y + 20), r.choice(['97', '106', '133', '502', '518', '666', '671', '673']), font=font(32), fill='white', anchor='lm')
            rows(d, x + 6, y + 56, x + 330, y + 145, r, 15)
    else:
        d.rectangle([30, 140, w - 30, 700], fill=(214, 220, 210))
        d.polygon([(30, 140), (300, 140), (200, 400), (30, 520)], fill=(150, 190, 215))
        for _ in range(30):
            x, y = r.uniform(220, w - 120), r.uniform(160, 620)
            d.rectangle([x, y, x + r.uniform(30, 90), y + r.uniform(30, 80)], fill=(185, 180, 170))
        for _ in range(6):
            d.line([(r.uniform(40, w - 40), 140), (r.uniform(40, w - 40), 700)], fill='white', width=14)
            d.line([(30, r.uniform(150, 690)), (w - 30, r.uniform(150, 690))], fill='white', width=12)
        d.line([(100, 650), (350, 420), (700, 300)], fill=(230, 150, 30), width=10)
        d.ellipse([380, 390, 410, 420], fill=(220, 40, 40))
        rows(d, 40, 730, w - 40, h - 30, r, 18)
    return im


def chev(name):
    im, d, w, h = canvas(name, (235, 120, 20, 255))
    for k in range(-1, 5):
        x = k * 128
        d.polygon([(x, 0), (x + 60, 0), (x + 140, h / 2), (x + 60, h), (x, h), (x + 80, h / 2)], fill=(25, 25, 25))
    return im


def warn(name):
    im, d, w, h = canvas(name, (150, 150, 150, 255))
    d.rectangle([0, 0, w, h], fill=(235, 235, 230))
    d.polygon([(w / 2, 16), (w - 16, h - 30), (16, h - 30)], fill=(200, 30, 30))
    d.polygon([(w / 2, 62), (w - 56, h - 52), (56, h - 52)], fill=(240, 240, 236))
    d.ellipse([w / 2 - 12, 100, w / 2 + 12, 124], fill=(20, 20, 20))
    d.line([(w / 2, 128), (w / 2 - 6, 160), (w / 2 - 24, 192)], fill=(20, 20, 20), width=14)
    d.line([(w / 2 - 6, 160), (w / 2 + 18, 192)], fill=(20, 20, 20), width=14)
    return im


def keep(name):
    im, d, w, h = canvas(name, (235, 235, 230, 255))
    d.ellipse([16, 16, w - 16, h - 16], fill=(25, 80, 170))
    arrow(d, w / 2, h / 2, 150, math.pi * 0.75, (240, 240, 236))
    return im


def hazard(name):
    im, d, w, h = canvas(name, (150, 155, 155, 255))
    d.polygon([(w / 2, 30), (w - 30, h - 50), (30, h - 50)], fill=(20, 20, 20))
    d.polygon([(w / 2, 52), (w - 50, h - 62), (50, h - 62)], fill=(235, 190, 30))
    d.polygon([(w / 2 + 10, 95), (w / 2 - 22, 145), (w / 2, 145), (w / 2 - 10, 185), (w / 2 + 24, 132), (w / 2 + 2, 132)], fill=(20, 20, 20))
    return im


def notice(name):
    im, d, w, h = canvas(name, (236, 236, 232, 255))
    d.ellipse([60, 20, w - 60, w - 100], outline=(200, 30, 30), width=16)
    d.line([(82, 42), (w - 82, w - 122)], fill=(200, 30, 30), width=16)
    rows(d, 40, 175, w - 40, h - 20, random.Random(2), 18, (60, 60, 60))
    return im


def grime(im, seed):
    a = np.asarray(im).astype(np.float32)
    rng = np.random.default_rng(seed)
    n = Image.fromarray((rng.random((16, 16)) * 255).astype(np.uint8)).resize(im.size, Image.BICUBIC)
    k = 0.9 + 0.1 * np.asarray(n, np.float32)[..., None] / 255
    a[..., :3] *= k
    return Image.fromarray(a.astype(np.uint8))


def bleed(im):
    """Spread colour under transparent texels so mips keep no dark fringe."""
    a = np.asarray(im).astype(np.float32)
    al = a[..., 3:] / 255
    mean = (a[..., :3] * al).sum((0, 1)) / max(al.sum(), 1)
    pm = Image.fromarray(np.concatenate([a[..., :3] * al, a[..., 3:]], 2).astype(np.uint8)).filter(ImageFilter.GaussianBlur(12))
    b = np.asarray(pm).astype(np.float32)
    fill = np.where(b[..., 3:] > 8, b[..., :3] / np.maximum(b[..., 3:], 1) * 255, mean)
    rgb = a[..., :3] * al + np.minimum(fill, 255) * (1 - al)
    return Image.fromarray(np.concatenate([rgb, a[..., 3:]], 2).astype(np.uint8))


def main(out):
    A = Image.new('RGBA', (SIZE, SIZE), (128, 128, 128, 255))
    S1 = ['97', '97e', '106', '133', '502', '502A', '518', '518A', '666', '671', '672', '673', '675', '676', '677', '678', '679']
    S2 = ['97', '97e', '106', '133', '666', '671', '672', '673', '675', '676', '677', '678', '679']
    up, left = -math.pi / 2, math.pi
    foliage = {
        'leaf': cluster('leaf', 700, 0.08, 0.3, 1), 'leaf2': cluster('leaf2', 420, 0.12, 0.26, 2),
        'broad': broad('broad'), 'strap': strap('strap'), 'grass': grass('grass'), 'fan': fan('fan'), 'frond': frond('frond'),
        'cover': cluster('cover', 160, 0.15, 0.36, 7), 'bloom': bloom('bloom'),
    }
    solid = {
        'hedge': hedge('hedge'),
        'stop0': stop('stop0', '03519', 'Bayfront Stn Exit A', S1), 'stop1': stop('stop1', '03511', 'Aft Bayfront Stn Exit E', S2),
        'stop2': stop('stop2', '03509', 'Bayfront Stn Exit B', S1[:12]), 'stop3': stop('stop3', '03501', 'Bayfront Avenue', S2),
        'dir0': direction('dir0', [('City Hall', up), ('Raffles Link', None), ('Marina Centre', None), ('Central Blvd', left)]),
        'dir1': direction('dir1', [('Marina Blvd', up), ('Central Blvd', None), ('Shenton Way', None), ('Sheares Link', left)]),
        'dir2': finger('dir2', 'Sheares Link'),
        'plate': plate('plate', 'Bayfront Avenue', 'B01'), 'plate2': plate('plate2', 'Bayfront Avenue', 'A01'),
        'info': info('info', 1), 'info2': info('info2', 2),
        'chev': chev('chev'), 'warn': warn('warn'), 'keep': keep('keep'), 'hazard': hazard('hazard'), 'notice': notice('notice'),
    }
    for i, (k, im) in enumerate({**foliage, **solid}.items()):
        x, y, w, h = CELLS[k]
        im = im.resize((w, h), Image.LANCZOS)
        im = bleed(im) if k in foliage else (im if k == 'hedge' else grime(im, i))
        A.paste(im, (x, y))
    A.save(out, quality=88, method=6, exact=True) if out.endswith('.webp') else A.save(out)


main(sys.argv[1])
