"""Paints the riverbank atlas. Masonry is laid stone by stone over grain from CC0 Poly Haven scans (stone_wall, stone_wall_03,
dirty_concrete, quarry_wall, rough_block_wall, wood_floor_deck, weathered_brown_planks, white_plaster_rough_01, corrugated_iron_02, leafy_grass).
Planting reuses the project's own foliage (roads/bayfront-photo, vegetation/atlas/understory, landmarks trial creeper)
and interiors its rendered rooms in buildings/shophouse/rooms.jpg.
  python3 tools/it-riverbank/atlas.py /tmp/ph public/__cursor/assets/roads/iterate/cecil-leaves.webp OUT.webp RECTS.ts GEN_DIR
"""
import sys, math, random, json
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont
from scipy import ndimage
from scipy.spatial import cKDTree

SRC, LEAVES, OUT, TS = sys.argv[1:5]
ROOMS = 'public/__cursor/assets/buildings/shophouse/rooms.jpg'
N, NH = 2048, 3072
A = np.zeros((NH, N, 4), np.float32)
rects = {}
rng = np.random.default_rng(7)
R = random.Random(7)
F = '/System/Library/Fonts/Supplemental/'
font = lambda n, s: ImageFont.truetype(F + n, s)


def scan(k, m='d', res='2k', size=None):
    im = Image.open(f'{SRC}/{k}_{m}_{res}.jpg').convert('RGB' if m == 'd' else 'L')
    if size: im = im.resize((size, size), Image.LANCZOS)
    return np.asarray(im, np.float32) / 255


def tile(a, h, w, ox=0, oy=0):
    return np.roll(np.tile(a, (h // a.shape[0] + 2, w // a.shape[1] + 2) + ((1,) if a.ndim == 3 else ())), (oy, ox), (0, 1))[:h, :w]


def noise(h, w, sy, sx, seed=0):
    g = np.random.default_rng(seed).standard_normal((h, w)).astype(np.float32)
    n = ndimage.gaussian_filter(g, (sy, sx), mode='wrap')
    return (n - n.mean()) / (n.std() + 1e-6)


def fbm(h, w, s, seed=0, ax=1.0):
    return sum(noise(h, w, s / 2 ** i, s * ax / 2 ** i, seed + i) * 0.55 ** i for i in range(4)) / 1.2


def ss(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)


def lum(c): return c[..., 0] * 0.3 + c[..., 1] * 0.59 + c[..., 2] * 0.11


def sat(c, k):
    l = lum(c)[..., None]; return l + (c - l) * k


def put(name, x, y, img, pad=4):
    if isinstance(img, Image.Image): img = np.asarray(img.convert('RGBA'), np.float32) / 255
    if img.shape[2] == 3: img = np.concatenate([img, np.ones(img.shape[:2] + (1,), np.float32)], 2)
    h, w = img.shape[:2]
    A[y:y + h, x:x + w] = np.clip(img, 0, 1)
    rects[name] = [x + pad, y + pad, x + w - pad, y + h - pad]


def streaks(h, w, n, seed, width=(3, 14), length=(0.3, 1.1), top=0):
    """Dark water runs from the top edge, wrapping horizontally."""
    r = np.random.default_rng(seed); m = np.zeros((h, w), np.float32)
    wob = noise(h, w, 10, 3, seed + 50); fine = noise(h, w, 18, 1.2, seed + 60)
    yy = np.arange(h)[:, None] / h
    for _ in range(n):
        cx = r.integers(0, w); wd = r.uniform(*width); ln = r.uniform(*length); k = r.uniform(0.5, 1)
        span = int(wd * 4)
        xs = np.arange(-span, span + 1)
        col = (cx + xs) % w
        prof = np.exp(-(xs[None, :] + wob[:, col] * wd * 0.6) ** 2 / (2 * (wd * (1.1 - 0.5 * yy)) ** 2))
        fall = 1 - ss(ln * 0.3, ln, yy - top)
        m[:, col] = np.maximum(m[:, col], prof * fall * k * np.clip(0.75 + 0.5 * fine[:, col], 0, 1.3))
    return np.clip(m, 0, 1)

AS = 'public/__cursor/assets/'
GEN = sys.argv[5] if len(sys.argv) > 5 else '/tmp/src2'


def arr(im): return np.asarray(im, np.float32) / 255
def img(a): return Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8))
def rs(a, w, h): return arr(img(a).resize((w, h), Image.LANCZOS))
def nz(a): return (a - a.mean()) / (a.std() + 1e-6)


def grey(k, size, h, w, ox=0, oy=0): return nz(lum(tile(scan(k, 'd', '1k', size), h, w, ox, oy)))


def relief(ht, s=1.2, k=1.0):
    b = ndimage.gaussian_filter(ht, s, mode='wrap')
    gy, gx = ndimage.sobel(b, 0, mode='wrap'), ndimage.sobel(b, 1, mode='wrap')
    return np.clip((gy + 0.35 * gx) * k, -1, 1)


# ---------- masonry strips, 100 px per metre ----------
def rubble(seed, base, dark, cell=(26, 21), var=0.16, joint=3.2, grime=0.6, nstreak=34, h=320, w=2048, weed=0.3):
    """Random rubble of pale granite in dark joints, streaked by run-off, after the walls of the Singapore River."""
    r = np.random.default_rng(seed)
    cx, cy = cell
    nx, ny = int(round(w / cx)), int(h / cy) + 2
    pts = []
    for j in range(ny):
        off = r.uniform(0, 1)
        for i in range(nx):
            q = r.random()
            if q < 0.22: continue
            px, py = (i + off + r.uniform(-0.5, 0.5)) * w / nx, (j - 0.5 + r.uniform(-0.5, 0.5)) * cy
            pts.append((px % w, py))
            if q > 0.85: pts.append(((px + cx * 0.5) % w, py + cy * 0.45))
    pts = np.array(pts); n = len(pts)
    allp = np.concatenate([pts, pts + [w, 0], pts - [w, 0]])
    asp = np.array([1.0, 1.25])
    tree = cKDTree(allp * asp)
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    wx = xx + 1.6 * noise(h, w, 5, 5, seed + 1) + 0.7 * noise(h, w, 1.2, 1.2, seed + 2)
    wy = yy + 1.4 * noise(h, w, 5, 5, seed + 3) + 0.7 * noise(h, w, 1.2, 1.2, seed + 4)
    dist, idx = tree.query(np.stack([wx.ravel(), wy.ravel()], 1) * asp, k=2, workers=-1)
    e = ((dist[:, 1] - dist[:, 0]) / 2).reshape(h, w).astype(np.float32)
    lab = (idx[:, 0] % n).reshape(h, w)
    jw = joint * (0.75 + 0.5 * ss(-1.5, 1.5, noise(h, w, 4, 4, seed + 5)))
    face = ss(jw * 0.7, jw * 1.25, e)
    dome = np.clip((e - jw) / 3.5, 0, 1)
    tone = np.clip(r.normal(1, var, n), 0.6, 1.35)
    tone[r.random(n) < 0.1] *= 0.84
    warm = r.normal(0, 0.03, n)
    lift_ = r.uniform(0.7, 1.2, n)
    tilt = r.normal(0, 0.06, (n, 2))
    g1 = grey('stone_wall_03', 256, h, w, seed * 31); g2 = grey('dirty_concrete', 512, h, w, seed * 77); g3 = grey('quarry_wall', 384, h, w, seed * 13); g4 = nz(lum(tile(scan('stone_wall', 'd', '2k', 320), h, w, seed * 41)))
    ht = face * (0.6 + 0.4 * dome) * lift_[lab] + 0.06 * g3 * face
    col = np.array(base, np.float32)[None, None] * tone[lab][..., None]
    col = col * np.stack([1 + warm[lab], np.ones_like(e), 1 - warm[lab]], -1)
    col = col * (1 + 0.06 * g1 + 0.08 * g2 + 0.08 * g3 + 0.06 * g4)[..., None]
    col = col * (1 + 0.3 * relief(ht, 1.0, 0.8))[..., None] * (0.92 + 0.08 * dome)[..., None]
    col = col * (1 + tilt[lab, 0])[..., None]
    jc = np.array(dark, np.float32)[None, None] * (1 + 0.25 * g1)[..., None]
    c = col * face[..., None] + jc * (1 - face[..., None])
    v = (np.arange(h) / h)[:, None]
    # Dark run-off in vertical bands, strongest under the coping.
    st = streaks(h, w, nstreak, seed, (6, 26), (0.5, 1.5))
    st = ndimage.gaussian_filter(st, (5, 2.5), mode='wrap')
    vert = ss(0.1, 1.8, noise(h, w, 70, 9, seed + 12) + 0.5 * noise(h, w, 14, 3, seed + 13))
    blot = ss(0.3, 1.8, fbm(h, w, 30, seed + 9, 0.8))
    topg = 1 - ss(0.02, 0.25 + 0.08 * noise(h, w, 5, 25, seed + 4), v)
    g = np.clip(st * 0.6 + vert * grime * 0.7 + blot * grime * 0.45 + topg * 0.35, 0, 0.65)
    g = g * (0.85 + 0.2 * (1 - dome))
    c = c * (1 - g[..., None]) + np.array(dark, np.float32) * 0.8 * g[..., None]
    wd = ss(0.9, 1.8, fbm(h, w, 10, seed + 8, 1.2)) * weed * (0.3 + v) * (1.2 - 0.6 * face)
    c = c * (1 - wd[..., None]) + np.array([0.22, 0.27, 0.13]) * wd[..., None]
    tide = ss(0.74, 0.95, v + 0.04 * noise(h, w, 6, 20, seed + 5))
    c = c * (1 - tide[..., None] * 0.62) + np.array([0.14, 0.14, 0.11], np.float32) * tide[..., None] * 0.62
    return c


put('rubble', 0, 0, rubble(1, (0.6, 0.575, 0.52), (0.3, 0.29, 0.265), (30, 21), 0.1, 1.3, 0.6))
put('rubble2', 0, 320, rubble(2, (0.59, 0.57, 0.53), (0.31, 0.3, 0.28), (28, 20), 0.1, 1.3, 0.6, 44))

G1 = grey('stone_wall_03', 256, 320, 2048); G2 = grey('dirty_concrete', 512, 320, 2048)
RB = nz(lum(tile(scan('rough_block_wall', 'd', '2k', 384), 320, 2048)))


def blocks(h, w, courses, lens, base, seed, var=0.14, joint=2.5, jcol=(0.2, 0.19, 0.17), moss=0.3, streak=10, rough=0.0, bevel=0.6, st_k=0.3):
    r = np.random.default_rng(seed)
    c = np.zeros((h, w, 3), np.float32); ht = np.zeros((h, w), np.float32)
    y = 0
    while y < h:
        ch = int(r.uniform(*courses)); y1 = min(h, y + ch)
        x = int(r.integers(0, 60)); x0 = x
        while x < x0 + w:
            L = int(r.uniform(*lens))
            if x + L > x0 + w - lens[0] * 0.5: L = x0 + w - x
            xs = np.arange(x, x + L) % w
            t = 1 + r.normal(0, var); warm = r.normal(0, 0.025)
            if r.random() < 0.1: t *= 0.78
            col = np.array(base) * t * np.array([1 + warm, 1, 1 - warm])
            yy, xx = np.mgrid[0:y1 - y, 0:L]
            grad = 1.06 - 0.14 * yy / max(1, y1 - y)
            c[y:y1, xs] = col * grad[..., None]
            e = np.minimum(np.minimum(yy, y1 - y - 1 - yy), np.minimum(xx, L - 1 - xx)).astype(np.float32)
            ht[y:y1, xs] = np.clip(e / (joint * 1.6), 0, 1) * r.uniform(0.75, 1)
            x += L
        y = y1
    o = seed * 97
    g1, g2, rb = np.roll(G1, o, 1)[:h, :w], np.roll(G2, o, 1)[:h, :w], np.roll(RB, o, 1)[:h, :w]
    ht = np.clip(ht + 0.14 * noise(h, w, 2, 3, seed + 1), 0, 1)
    c = c * (1 + 0.06 * g1[..., None] + 0.08 * g2[..., None] + rough * rb[..., None])
    c = c * (1 + bevel * relief(ht, 1.3, 0.8))[..., None]
    j = 1 - ss(0.05, 0.4, ht)
    c = c * (1 - j[..., None] * 0.85) + np.array(jcol) * j[..., None] * 0.85
    yy = (np.arange(h) / h)[:, None]
    if streak:
        st = streaks(h, w, streak, seed, (3, 14), (0.4, 1.4))
        c = c * (1 - st_k * st[..., None])
    blot = ss(0.0, 1.8, fbm(h, w, min(28, h / 3), seed + 7, 1.5))
    c = c * (1 - 0.16 * blot[..., None])
    m = ss(0.3, 1.5, fbm(h, w, min(12, h / 4), seed + 8, 2)) * moss * (0.4 + yy)
    c = c * (1 - m[..., None]) + np.array([0.24, 0.26, 0.15]) * m[..., None]
    return c


# Boat Quay embankment: eight rough granite courses of 0.4 m, aligned with the steps of the geometry.
rows = []
for i in range(8):
    b = blocks(40, 2048, (40, 40), (70, 180), (0.50, 0.48, 0.44), 11 + i, var=0.13, joint=2.4, jcol=(0.16, 0.155, 0.14), moss=0.12 + 0.05 * i, streak=40, rough=0.14, bevel=0.6, st_k=0.35)
    v = (np.arange(40) / 40)[:, None, None]
    b = b * (1.08 - 0.35 * ss(0.5, 1.0, v)) * (1 - 0.07 * max(0, i - 4))
    rows.append(b)
c = np.concatenate(rows, 0)
yy = (np.arange(320) / 320)[:, None]
tide = ss(0.7, 0.97, yy + 0.04 * noise(320, 2048, 6, 20, 3))
c = c * (1 - tide[..., None] * 0.55) + np.array([0.15, 0.15, 0.12]) * tide[..., None] * 0.55
put('course', 0, 640, c)

# Seating blocks of the museum landing: four rows of 0.48 m, pale faces with dark weeping.
rows = []
for i in range(4):
    b = blocks(48, 2048, (48, 48), (55, 95), (0.66, 0.645, 0.61), 20 + i, var=0.1, joint=2.0, jcol=(0.24, 0.235, 0.22), moss=0.08, streak=0, bevel=0.6)
    st = ndimage.gaussian_filter(streaks(48, 2048, 110, 30 + i, (3, 12), (0.5, 2.2)), (2, 1.5), mode='wrap')
    b = b * (1 - 0.4 * st[..., None])
    rows.append(b)
put('seat', 0, 960, np.concatenate(rows, 0))

# coping band: dark weathered granite
cp = blocks(64, 2048, (64, 64), (110, 170), (0.30, 0.30, 0.295), 40, var=0.1, joint=2, jcol=(0.1, 0.1, 0.1), moss=0.1, streak=30, rough=0.08)
put('coping', 0, 1152, cp)

# ---------- foliage ----------
BF = Image.open(AS + 'roads/bayfront-photo/tiles.webp').convert('RGB'); BFA = Image.open(AS + 'roads/bayfront-photo/alpha.webp').convert('L')
BF.putalpha(BFA)
def bf(i): return BF.crop(((i % 6) * 512, (i // 6) * 512, (i % 6) * 512 + 512, (i // 6) * 512 + 512))
US = Image.open(AS + 'vegetation/atlas/understory/leaves.albedo.webp').convert('RGBA')
UJ = json.load(open(AS + 'vegetation/atlas/understory/leaves.json'))['cells']
def us(k):
    a, b, c_, d = UJ[k]['rect']; return US.crop((int(a * 2048), int((1 - d) * 2048), int(c_ * 2048), int((1 - b) * 2048)))


def canvas(w, h, bg=(0, 0, 0, 0)):
    im = Image.new('RGBA', (w, h), bg); return im, ImageDraw.Draw(im)


def stamp(im, t, px, py, k=1.0):
    if k != 1:
        a = np.asarray(t, np.float32).copy(); a[..., :3] *= k; t = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))
    w, h = im.size
    for o in (0, -w, w):
        x = px + o
        if -t.width < x < w and -t.height < py < h:
            sx, sy = max(0, -x), max(0, -py)
            im.alpha_composite(t.crop((sx, sy, t.width, t.height)), (max(0, x), max(0, py)))


def hedge(seed, flowers=False, h=128, w=2048):
    """Clipped hedge: a dense body under a crisp, nearly level top."""
    src = arr(Image.open(GEN + '/plants-2.png').convert('RGBA'))
    body = src[90:250, 80:940, :3]
    body = rs(body, 560, 104)
    body = np.concatenate([body, body[:, ::-1]], 1)
    body = tile(body, h, w, seed * 50, 0)
    l = lum(body); l = nz(l)
    clump = noise(h, w, 9, 14, seed + 5)
    yy = np.arange(h)[:, None]
    k = (1 + 0.22 * np.clip(l, -2, 2.5) + 0.1 * clump) * (1.12 - 0.4 * (yy / h))
    c = np.array([0.21, 0.29, 0.12], np.float32) * k[..., None] * 0.75 + sat(body, 0.9) * 0.3 * (1.12 - 0.4 * (yy / h))[..., None]
    edge = 12 + 2.5 * noise(1, w, 0.1, 24, seed)[0] + 3 * noise(1, w, 0.1, 2.5, seed + 1)[0]
    al = (yy > edge[None]).astype(np.float32)
    a = np.concatenate([c, al[..., None]], 2).astype(np.float32)
    if flowers:
        # Bougainvillea in drifts over the top of the hedge.
        m = ss(-0.2, 0.7, noise(h, w, 14, 30, seed + 7) * 0.8 + noise(h, w, 4, 5, seed + 8) * 0.6 + 0.9 - 2.2 * (yy / h))
        dots = ss(-0.3, 0.8, noise(h, w, 1.6, 1.6, seed + 9))
        m = (m * (0.35 + 0.65 * dots))[..., None]
        fl = np.array([0.62, 0.30, 0.52], np.float32) * (0.8 + 0.18 * np.clip(l, -2, 2) + 0.15 * clump)[..., None] * (1.1 - 0.4 * (yy / h))[..., None]
        a[..., :3] = a[..., :3] * (1 - m) + fl * m
    return a


put('hedge', 0, 1216, hedge(3), 2)

# ---------- terrace interiors (opaque) and furniture cut-outs ----------
def shade(c, k): return tuple(int(max(0, min(255, v * k))) for v in c[:3]) + (255,)


def grime(im, amt=0.12, seed=0, s=10):
    a = np.asarray(im, np.float32) / 255
    h, w = a.shape[:2]
    a[..., :3] *= (1 + amt * fbm(h, w, s, seed))[..., None]
    return a


def chair(d, x, y, s, col, face=0):
    """Chair standing on y, s px per metre."""
    k = lambda v: v * s
    dark = shade(col, 0.6)
    for o in (-0.2, 0.17): d.rectangle([x + k(o), y - k(0.45), x + k(o + 0.04), y], fill=dark)
    d.rectangle([x - k(0.22), y - k(0.48), x + k(0.22), y - k(0.42)], fill=shade(col, 1))
    if face == 0:
        d.rectangle([x - k(0.21), y - k(0.92), x + k(0.21), y - k(0.55)], fill=shade(col, 0.95))
        d.rectangle([x - k(0.21), y - k(0.92), x - k(0.17), y - k(0.45)], fill=dark); d.rectangle([x + k(0.17), y - k(0.92), x + k(0.21), y - k(0.45)], fill=dark)
    else:
        o = 0.18 * face
        d.rectangle([x + k(o), y - k(0.95), x + k(o + 0.06), y - k(0.45)], fill=shade(col, 0.9))


def table(d, x, y, s, cloth, w=0.9, drop=0.25):
    k = lambda v: v * s
    d.rectangle([x - k(0.03), y - k(0.75), x + k(0.03), y], fill=(30, 28, 26, 255))
    d.rectangle([x - k(0.25), y - k(0.04), x + k(0.25), y], fill=(30, 28, 26, 255))
    d.rectangle([x - k(w / 2), y - k(0.78), x + k(w / 2), y - k(0.78 - drop)], fill=shade(cloth, 0.85))
    d.rectangle([x - k(w / 2), y - k(0.78), x + k(w / 2), y - k(0.73)], fill=shade(cloth, 1.1))
    for i in range(4):
        xx = x - k(w / 2) + k(w) * (i + 0.5) / 4
        d.line([xx, y - k(0.73), xx, y - k(0.78 - drop)], fill=shade(cloth, 0.7), width=2)



RM = Image.open(ROOMS).convert('RGB')
room = lambda i: RM.crop(((i % 8) * 512, (i // 8) * 512, (i % 8) * 512 + 512, (i // 8) * 512 + 512))


def interior(seed, a, b, seats, cloth=(150, 115, 80), drop=0.08):
    """Shaded depth of a dining terrace: two rendered rooms behind a dark frame, with tables in front."""
    r = random.Random(seed); w, h, s = 512, 320, 100
    im = Image.new('RGBA', (w, h), (30, 28, 26, 255))
    for k, i in enumerate((a, b)):
        t = room(i).crop((80, 110, 432, 500)).resize((256, 300), Image.LANCZOS)
        im.paste(t, (k * 256, 14))
    im = im.filter(ImageFilter.GaussianBlur(1.0))
    c = np.asarray(im, np.float32)[..., :3] / 255
    c = sat(c, 0.95) * 1.0
    yy = (np.arange(h) / h)[:, None, None]; xx = (np.arange(w) / w)[None, :, None]
    c = c * (0.65 + 0.35 * ss(0.0, 0.4, yy)) * (1 - 0.45 * ss(0.82, 1.0, yy))
    c = c * (0.65 + 0.35 * ss(0, 0.07, np.minimum(np.abs(xx - 0.5), np.minimum(xx, 1 - xx))))
    im = Image.fromarray((np.clip(c, 0, 1) * 255).astype(np.uint8)).convert('RGBA'); d = ImageDraw.Draw(im)
    d.rectangle([0, 0, w, 18], fill=(40, 38, 36, 255)); d.rectangle([251, 0, 261, h], fill=(52, 50, 48, 255))
    d.rectangle([0, 0, 7, h], fill=(52, 50, 48, 255)); d.rectangle([w - 7, 0, w, h], fill=(52, 50, 48, 255))
    for i in range(4):
        x = 64 + i * 128; d.line([x, 18, x, 60], fill=(30, 30, 30, 255), width=2); d.ellipse([x - 9, 58, x + 9, 74], fill=(240, 215, 160, 255))
    for i in range(3):
        x = 90 + i * 166 + r.randint(-12, 12); seat = shade(r.choice(seats), 0.85)
        chair(d, x - 20, h - 26, s * 0.85, shade(seat, 0.75), 0); chair(d, x + 24, h - 26, s * 0.85, shade(seat, 0.75), 0)
        table(d, x, h - 10, s, shade(cloth, 0.85), 0.9, drop)
        chair(d, x - 66, h - 6, s, seat, -1); chair(d, x + 66, h - 6, s, seat, 1)
    im = im.filter(ImageFilter.GaussianBlur(0.7))
    return grime(im, 0.06, seed)


put('in0', 0, 1344, interior(1, 6, 7, [(120, 60, 52)]))
put('in1', 512, 1344, interior(2, 20, 8, [(60, 60, 62)]))
put('in2', 1024, 1344, interior(3, 9, 22, [(140, 105, 72)]))
put('in3', 1536, 1344, interior(4, 10, 6, [(70, 110, 150)], (215, 212, 205), 0.3))


def furniture(seed, seats, cloths, drop):
    r = random.Random(seed); w, h, s = 512, 128, 100
    im, d = canvas(w, h)
    for i in range(3):
        x = 86 + i * 170 + r.randint(-8, 8); seat = r.choice(seats); cl = r.choice(cloths)
        chair(d, x - 62, h - 2, s, seat, -1); chair(d, x + 62, h - 2, s, seat, 1)
        table(d, x, h - 4, s, cl, 0.85, drop)
        chair(d, x + r.randint(-10, 10), h - 1, s, r.choice(seats), 0)
    return grime(im, 0.08, seed, 6)


put('fu0', 0, 1664, furniture(1, [(130, 58, 52), (115, 52, 48)], [(130, 100, 74)], 0.08), 1)
put('fu1', 512, 1664, furniture(2, [(70, 115, 155), (85, 125, 160), (190, 190, 185)], [(130, 105, 82), (200, 200, 195)], 0.12), 1)
put('fu2', 1024, 1664, furniture(3, [(155, 118, 82), (140, 104, 72)], [(165, 128, 92)], 0.06), 1)
put('fu3', 1536, 1664, furniture(4, [(60, 58, 58), (110, 90, 70)], [(215, 212, 205)], 0.32), 1)

# ---------- small cells, 256 x 256 row at 1792 ----------
Y = 1792


def cloth(w, h, seed, folds=7, base=0.85, hem=True):
    yy, xx = np.mgrid[0:h, 0:w] / np.array([h, w])[:, None, None]
    f = np.sin(xx * folds * 6.283 + noise(h, w, 30, 20, seed) * 1.2) * 0.06 + np.sin(xx * folds * 15 + 1) * 0.025
    v = base * (1 + f * (0.4 + yy)) * (1 + 0.06 * fbm(h, w, 20, seed))
    v *= 1 - 0.14 * ss(0.5, 1.0, yy) * ss(-0.5, 1.5, fbm(h, w, 14, seed + 3))
    v *= 1 - 0.18 * (1 - ss(0, 0.12, yy))
    for q in (1 / 3, 2 / 3): v *= 1 - 0.1 * (np.abs(xx - q) < 0.007)
    if hem: v *= np.where(yy > 0.95, 0.72, 1)
    return np.repeat(v[..., None], 3, 2)


put('cloth', 0, Y, cloth(256, 256, 5))
v = cloth(256, 128, 6, 8, 0.85, False)
yy, xx = np.mgrid[0:128, 0:256]
edge = 84 + 36 * np.abs(np.sin(xx / 256 * math.pi * 8))
v = v * (1 - 0.2 * (xx % 32 < 3))[..., None]
put('valance', 256, Y, np.concatenate([v, (yy < edge)[..., None].astype(np.float32)], 2), 1)
st = cloth(256, 128, 8, 6, 0.92)
st = st * np.where(((xx // 32) % 2 == 0)[..., None], np.array([1, 1, 1]), np.array([0.6, 0.6, 0.6]))
put('stripe', 256, Y + 128, st)


def railing(kind):
    w, h = 256, 128; im, d = canvas(w, h)
    if kind == 'white':  # 2.4 m x 1.2 m, three bars and a balled post
        c, c2 = (225, 226, 222, 255), (170, 172, 170, 255)
        for y in (22, 58, 94): d.rectangle([0, y, w, y + 8], fill=c); d.rectangle([0, y + 6, w, y + 8], fill=c2)
        d.rectangle([4, 12, 14, h], fill=c); d.rectangle([11, 12, 14, h], fill=c2); d.ellipse([1, 2, 17, 18], fill=c)
        for y in (22, 58, 94): d.ellipse([2, y - 3, 16, y + 11], fill=c2)
    elif kind == 'bollard':  # short dark posts 0.6 m apart
        for i in range(4):
            x = 20 + i * 64; d.rectangle([x, 50, x + 16, h], fill=(62, 58, 54, 255)); d.rectangle([x, 50, x + 5, h], fill=(95, 90, 84, 255)); d.rectangle([x - 1, 48, x + 17, 54], fill=(80, 76, 70, 255))
        d.rectangle([0, 70, w, 75], fill=(60, 58, 56, 255))
    elif kind == 'picket':  # white balustrade
        c, c2 = (228, 226, 220, 255), (170, 168, 162, 255)
        d.rectangle([0, 10, w, 26], fill=c); d.rectangle([0, 22, w, 26], fill=c2); d.rectangle([0, 108, w, 128], fill=c)
        for x in range(4, w, 32):
            d.rectangle([x, 26, x + 12, 108], fill=c); d.rectangle([x - 3, 60, x + 15, 96], fill=c); d.rectangle([x + 9, 26, x + 13, 108], fill=c2)
    elif kind == 'chain':
        for x in (0, 236): d.rectangle([x, 20, x + 20, h], fill=(150, 140, 125, 255))
        d.rectangle([0, 14, 24, 24], fill=(170, 160, 145, 255)); d.rectangle([232, 14, 256, 24], fill=(170, 160, 145, 255))
        pts = [(20 + i * 216 / 20, 45 + 40 * math.sin(i / 20 * math.pi)) for i in range(21)]
        d.line(pts, fill=(45, 45, 45, 255), width=6)
    return grime(im, 0.05, 3)


put('railW', 512, Y, railing('white'), 1)
put('railB', 512, Y + 128, railing('bollard'), 1)
put('railP', 768, Y, railing('picket'), 1)
put('railC', 768, Y + 128, railing('chain'), 1)

# life ring board
im, d = canvas(128, 128, (225, 225, 220, 255))
d.rectangle([0, 0, 127, 127], outline=(150, 150, 150, 255), width=4)
d.ellipse([14, 14, 114, 114], fill=(225, 90, 40, 255))
for a in (45, 135, 225, 315): d.pieslice([14, 14, 114, 114], a - 12, a + 12, fill=(235, 235, 230, 255))
d.ellipse([40, 40, 88, 88], fill=(215, 215, 210, 255))
put('ring', 1024, Y, grime(im, 0.06, 2))
im, d = canvas(128, 128, (150, 145, 135, 255)); d.rectangle([24, 28, 104, 128], fill=(22, 22, 20, 255)); d.rectangle([24, 28, 104, 40], fill=(50, 48, 44, 255))
put('culvert', 1152, Y, grime(im, 0.15, 4))
put('menu', 1024, Y + 128, room(30).crop((0, 0, 256, 256)).resize((128, 128), Image.LANCZOS))
win = np.asarray(room(7).crop((60, 120, 452, 440)).resize((128, 128), Image.LANCZOS), np.float32) / 255
win = sat(win, 0.7) * 0.6 + np.array([0.08, 0.1, 0.11])
win[:, 62:66] = 0.35; win[:5] = 0.35; win[-5:] = 0.35; win[:, :5] = 0.35; win[:, -5:] = 0.35
put('window', 1152, Y + 128, win)


def fit(t, w, h, k=1.0, s=1.0):
    """Fits a cut-out into a cell, standing on its bottom edge."""
    bb = t.getchannel('A').point(lambda v: 255 if v > 100 else 0).getbbox(); t = t.crop(bb)
    q = min(w / t.width, h / t.height); t = t.resize((max(1, int(t.width * q)), max(1, int(t.height * q))), Image.LANCZOS)
    im, _ = canvas(w, h); im.alpha_composite(t, ((w - t.width) // 2, h - t.height))
    a = arr(im); a[..., :3] = sat(a[..., :3], s) * k; return a


for i, (nm, c) in enumerate([('bush', 25), ('bush2', 29), ('grass', 26), ('palm', 27), ('leafy', 31), ('tuft', 45)]):
    put(nm, 1280 + i * 128, Y, fit(bf(c), 128, 128, 1.05, 0.9), 1)

wd = scan('wood_floor_deck', 'd', '1k', 256)
put('wood', 1280, Y + 128, sat(wd[:128, :256], 0.8) * 1.1)
im, d = canvas(256, 128)
for x in range(0, 256, 16): d.rectangle([x, 0, x + 10, 128], fill=shade((125, 92, 66), R.uniform(0.8, 1.1)))
put('slats', 1536, Y + 128, grime(im, 0.1, 9), 1)
pl = lum(scan('white_plaster_rough_01', 'd', '1k', 256)[:128])
pl = 0.82 * (1 + 0.05 * nz(pl)) * (1 - 0.12 * streaks(128, 256, 8, 5))
put('render', 1792, Y + 128, np.repeat(pl[..., None], 3, 2))

# ---------- signs with invented names ----------
def sign(text, bg, fg, f='Georgia Bold.ttf', w=512, h=80, size=46, border=True):
    im, d = canvas(w, h, bg + (255,))
    if border: d.rectangle([5, 5, w - 6, h - 6], outline=shade(fg, 0.8), width=3)
    ft = font(f, size)
    while d.textlength(text, font=ft) > w - 40: size -= 2; ft = font(f, size)
    d.text((w / 2, h / 2 + 2), text, font=ft, fill=fg + (255,), anchor='mm')
    return grime(im, 0.06, len(text))


SIGNS = [('TONGKANG GRILL', (38, 36, 36), (215, 190, 140), 'Georgia Bold.ttf'), ('SAMPAN SEAFOOD', (120, 48, 44), (232, 226, 212), 'Arial Bold.ttf'),
         ('Quayside Curry House', (70, 36, 42), (222, 200, 160), 'Georgia Bold Italic.ttf'), ('LIGHTERMAN BAR', (36, 50, 66), (228, 228, 224), 'DIN Alternate Bold.ttf'),
         ('KOPI & TIDE', (210, 206, 196), (50, 60, 55), 'Futura.ttc'), ('MASALA WHARF', (150, 100, 50), (240, 232, 215), 'Georgia Bold.ttf'),
         ('CASA DEL RIO', (44, 74, 66), (228, 218, 180), 'Rockwell.ttc'), ('ANCHOR TAVERN', (45, 40, 38), (215, 210, 200), 'Georgia Bold.ttf'),
         ('RIVER CRUISE', (222, 220, 214), (160, 60, 50), 'Arial Bold.ttf'), ('BOAT LANDING', (60, 64, 68), (230, 230, 226), 'Arial Bold.ttf'),
         ('RIVERSIDE CAFE', (214, 208, 192), (60, 70, 80), 'Georgia Bold.ttf'), ('TIDE TABLE', (40, 70, 110), (236, 234, 228), 'Arial Bold.ttf')]
for i, (t, bg, fg, f) in enumerate(SIGNS):
    put(f'sign{i}', (i % 4) * 512, 2048 + (i // 4) * 80, sign(t, bg, fg, f), 2)

put('bloom', 0, 2288, hedge(8, True), 2)
PL = [bf(24), bf(30), bf(44), bf(28), us('lod-cluster.boug0'), us('lod-cluster.boug1'), us('boug1'), us('mass.green'), us('mass.bed1'), us('lod-cluster.ixora0'), us('creeper'), us('lod-cluster.syzygium')]
for i, t in enumerate(PL):
    put(f'pl{i}', i * 144, 2416, fit(t, 144, 144, 1.05, 0.75 if 4 <= i <= 6 else 0.9), 1)
put('white', 1728, 2416, np.full((144, 144, 3), 0.9, np.float32), 20)
yy, xx = np.mgrid[0:144, 0:176]
lv = np.where(yy % 12 < 9, 0.9 - (yy % 12) * 0.03, 0.38) * (1 + 0.04 * fbm(144, 176, 10, 4))
lv[:, 86:90] = 0.45
put('louvre', 1872, 2416, np.repeat(lv[..., None], 3, 2))

# ---------- extension at 2560 ----------
Y2 = 2560
# White rendered garden wall of the Parliament bank, 1.84 m: panels, weep vents, run-off.
h, w = 192, 2048
pl = grey('white_plaster_rough_01', 384, h, w)
c = np.full((h, w, 3), 0.88, np.float32) * np.array([1, 0.995, 0.98]) * (1 + 0.025 * pl + 0.03 * G2[:h])[..., None]
st = ndimage.gaussian_filter(streaks(h, w, 40, 77, (4, 16), (0.3, 1.0)), (4, 2), mode='wrap')
v = (np.arange(h) / h)[:, None]
c = c * (1 - 0.22 * st[..., None]) * (1 - 0.25 * ss(0.75, 1.0, v + 0.05 * noise(h, w, 4, 20, 5)))[..., None]
for x in range(0, w, 256):
    c[:, x:x + 3] *= 0.72
    if (x // 256) % 2: c[60:76, x + 116:x + 140] = 0.3; c[60:63, x + 116:x + 140] = 0.2
put('plaster', 0, Y2, c)

# Canvas roof panels: 5 m wide, seams every 1.25 m, sag shading and weathering.
def roof(seed, w=512, h=256, panels=4):
    yy, xx = np.mgrid[0:h, 0:w] / np.array([h, w])[:, None, None]
    u = (xx * panels) % 1
    v = 0.86 * (0.93 + 0.1 * np.sin(u * math.pi)) * (1 + 0.04 * fbm(h, w, 24, seed))
    v *= 1 - 0.22 * (np.minimum(u, 1 - u) < 0.018)
    v *= 1 - 0.1 * (np.abs(yy - 0.5) < 0.008)
    run = ss(0.2, 2.0, noise(h, w, 40, 4, seed + 1))
    v *= 1 - 0.08 * run * (0.4 + yy)
    v *= 1 - 0.07 * ss(0.5, 2, fbm(h, w, 30, seed + 2))
    return np.repeat(v[..., None], 3, 2)
put('roof', 0, Y2 + 192, roof(3))
# Fascia band with a pale piping line.
f = cloth(512, 64, 9, 10, 0.86, False); f[8:12] *= 1.0; f[52:56] *= 0.7
put('fascia', 512, Y2 + 192, f)
# Timber decking and cladding, 5 x 1.9 m.
wd = tile(scan('weathered_brown_planks', 'd', '1k', 256).transpose(1, 0, 2), 192, 512)
put('deck', 512, Y2 + 256, sat(wd, 0.85) * 1.25)
# Corrugated sheet.
ci = tile(scan('corrugated_iron_02', 'd', '1k', 256), 256, 256)
ci = 0.7 * (1 + 0.18 * nz(lum(ci)))
put('sheet', 1024, Y2 + 192, np.repeat(ci[..., None], 3, 2))
# Mown lawn behind the coping, 4 x 4 m.
gr = lum(scan('leafy_grass', 'd', '1k', 256)); gr = nz(gr)
mott = fbm(256, 256, 40, 61)
lw = np.array([0.30, 0.37, 0.15], np.float32) * (1 + 0.16 * np.clip(gr, -2, 2.5) + 0.08 * mott)[..., None]
lw = lw + np.array([0.05, 0.03, 0.0]) * ss(0.4, 1.8, fbm(256, 256, 30, 62))[..., None]
put('lawn', 1280, Y2 + 192, lw)
# Creeper hanging over a wall.
cr = Image.open(GEN + '/creeper.png').convert('RGBA')
a = arr(cr.resize((256, 256), Image.LANCZOS)); a[..., :3] = sat(a[..., :3], 0.7) * 0.85
put('creeper', 1536, Y2 + 192, a, 1)
# Menu boards.
for i in range(4):
    put(f'menu{i}', 1792 + (i % 2) * 128, Y2 + 192 + (i // 2) * 128, room(30).crop((i * 128, 0, i * 128 + 128, 200)).resize((128, 128), Image.LANCZOS))
# Hanging festoon bulbs and lanterns, and a bar back.
im, d = canvas(512, 64)
pts = [(x, 10 + 22 * math.sin((x % 256) / 256 * math.pi)) for x in range(0, 513, 8)]
d.line(pts, fill=(30, 30, 30, 255), width=3)
for x in range(16, 512, 32):
    y = 10 + 22 * math.sin((x % 256) / 256 * math.pi); d.ellipse([x - 6, y, x + 6, y + 13], fill=(250, 225, 170, 255))
put('festoon', 0, Y2 + 448, im, 1)
bar = room(20).crop((90, 130, 420, 260)).resize((512, 64), Image.LANCZOS)
put('bar', 512, Y2 + 448, bar, 2)
# Pale dressed string course.
sc = blocks(64, 1024, (64, 64), (140, 220), (0.66, 0.655, 0.63), 51, var=0.05, joint=1.6, jcol=(0.35, 0.34, 0.32), moss=0.03, streak=16, st_k=0.25)
put('string', 1024, Y2 + 448, sc)

# bleed colour into clear texels
a = A[..., 3]; solid = a > 0.5
idx = ndimage.distance_transform_edt(~solid, return_distances=False, return_indices=True)
A[..., :3] = A[idx[0], idx[1], :3]
Image.fromarray((np.clip(A, 0, 1) * 255).astype(np.uint8), 'RGBA').save(OUT, quality=90, method=5, exact=True)
with open(TS, 'w') as f:
    f.write('// Generated by tools/it-riverbank/atlas.py. Rects are [u0, v0, u1, v1] with v up.\n')
    f.write('export type Rect = [number, number, number, number];\nexport const T = {\n')
    for k, (x0, y0, x1, y1) in rects.items():
        f.write(f"  {k}: [{x0 / N:.5f}, {1 - y1 / NH:.5f}, {x1 / N:.5f}, {1 - y0 / NH:.5f}] as Rect,\n")
    f.write('};\n')
