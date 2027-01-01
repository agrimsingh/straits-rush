"""Builds Maybank Tower's photo atlas, which also holds the glazing strips.

python3 src/world/buildings/hero/sites/maybank/textures.py [data dir]
Sources and their attribution are in <data>/src/sources.json.
"""
import json
import os
import sys

import cv2
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '../../photofacade'))
from photofacade import (Atlas, blur, check_license, cladding, derive, detail, harvest, load, load_hdr, lum,
                         norm, normal_from_height, rectify, resize, rgb, seamless, to_lin, to_srgb, tonemap, wrap_x)

DATA = sys.argv[1] if len(sys.argv) > 1 else '.cache/studio/internal/buildings/hero/push/maybank/data'
SRC = os.path.join(DATA, 'src')
META = json.load(open(os.path.join(SRC, 'sources.json')))
_cache = {}


def src(n):
    if n not in _cache:
        check_license(META[n]['license'])
        _cache[n] = load(os.path.join(SRC, n + '.jpg'))
    return _cache[n]


def px(n, x, y):
    m = META[n]
    return ((x - m['origin'][0]) * m['scale'], (y - m['origin'][1]) * m['scale'])


def crop(n, x0, y0, x1, y1):
    a, b = map(int, px(n, x0, y0))
    c, d = map(int, px(n, x1, y1))
    return src(n)[b:d, a:c]


def rect(n, q, size):
    return rectify(src(n), [px(n, *p) for p in q], size)


def scan(n):
    check_license(META[n]['license'])
    return load(os.path.join(SRC, n + '.jpg'))


def tiled(img, w, h, k=1.0):
    """Repeat a tileable scan over w x h."""
    s = resize(img, max(8, int(img.shape[1] * k)), max(8, int(img.shape[0] * k)))
    reps = (h // s.shape[0] + 1, w // s.shape[1] + 1) + ((1,) if s.ndim == 3 else ())
    return np.tile(s, reps)[:h, :w]



# ---------- harvested panels ----------
ong = rect('south', [(770, 1055), (1080, 1105), (1125, 1305), (790, 1255)], (720, 480))
alu = []
for y0, y1 in ((112, 186), (304, 380)):
    alu += harvest(detail(ong[y0:y1, 34:666], 0.6, 0.6), 11, 1, 0.14)
front = rect('front', [(1993, 527), (2350, 467), (2343, 700), (2050, 760)], (720, 600))
for y0, y1 in ((96, 138), (214, 262)):
    alu += harvest(detail(front[y0:y1, 100:640], 0.6, 0.6), 13, 1, 0.16)
crown = rect('front', [(1912, 268), (2360, 184), (2352, 300), (1955, 370)], (960, 240))
crn = harvest(detail(crown[46:172, 270:790], 0.6, 0.6), 13, 2, 0.16) + alu[22:]
pod = rect('podium', [(1260, 640), (1640, 560), (1652, 700), (1262, 778)], (960, 360))
podp = harvest(detail(pod[36:290, 62:838], 0.5, 0.6), 8, 4, 0.12)
pod2 = rect('south', [(560, 1372), (900, 1318), (915, 1448), (570, 1492)], (960, 360))
podp += harvest(detail(pod2[66:310, 250:800], 0.5, 0.6), 5, 4, 0.12)

metal_g = norm(lum(scan('Metal009_Color')))
gran_g = norm(lum(scan('Granite002A_Color')))
smear = norm(lum(scan('Smear004_Roughness')))
leak = lum(scan('Leaking004_Opacity'))


def streaks(w, h, rows, k, seed):
    r = np.random.default_rng(seed)
    out = []
    ch = h // rows
    for _ in range(rows):
        s = np.roll(leak, int(r.integers(leak.shape[1])), 1)
        out.append(resize(s, w, ch) * r.uniform(0.5, 1.0))
    return np.concatenate(out) * k


ALU, POD = '#c9c9c6', '#c6c9d0'
A = Atlas(2048, 8)
grid = {}


def add_grid(name, cols, rows, maps):
    A.add(name, *maps)
    grid[name] = [cols, rows]


# tower spandrel: 12 modules x 2 storeys, one panel per storey
w, h = 1152, 224
a, n, o = cladding(alu, 12, 2, (96, 112), ALU, tone=0.03, inner=0.025, joint=1.3, joint_dark=0.26, groove=0.4, rough=0.46, metal=0.22,
                   rough_var=0.05, tilt=0.01, bow=0.012, grain=tiled(metal_g, w, h, 0.5) * 0.012, streak=streaks(w, h, 2, 0.3, 1), seed=3, hjoint=False)
o[..., 1] = np.clip(o[..., 1] + tiled(smear, w, h, 0.5) * 0.05, 0, 1)
# soft shade under the sill ledge and over the head
yy = (np.arange(h) % 112) / 112.0
sh = (1 - 0.12 * np.exp(-yy * 14) - 0.06 * np.exp(-(1 - yy) * 20)).astype(np.float32)[:, None]
a = to_srgb(to_lin(a) * sh[..., None])
o[..., 0] *= sh
add_grid('spandrel', 12, 2, (a, n, o))

# crown: larger tonal spread between panels
w, h = 960, 384
add_grid('crown', 12, 4, cladding(crn, 12, 4, (80, 96), ALU, tone=0.035, inner=0.022, joint=1.2, joint_dark=0.2, groove=0.4, rough=0.46, metal=0.22,
                                  rough_var=0.05, tilt=0.012, bow=0.01, grain=tiled(metal_g, w, h, 0.5) * 0.012, streak=streaks(w, h, 2, 0.2, 2), seed=5))

# podium cladding
w, h = 1024, 384
add_grid('podium', 8, 6, cladding(podp, 8, 6, (128, 64), POD, tone=0.03, inner=0.025, joint=1.3, joint_dark=0.3, rough=0.5, metal=0.12, groove=0.3,
                                  rough_var=0.06, tilt=0.01, bow=0.01, grain=tiled(metal_g, w, h, 0.5) * 0.015, streak=streaks(w, h, 3, 0.25, 3), seed=8))

# charcoal metal frame of the rear elevation
w, h = 384, 224
add_grid('rear', 4, 4, cladding(podp, 4, 4, (96, 56), '#74767c', tone=0.05, inner=0.04, joint=1.2, joint_dark=0.45, groove=0.5, rough=0.5, metal=0.25,
                                rough_var=0.06, grain=tiled(metal_g, w, h, 0.5) * 0.02, streak=streaks(w, h, 2, 0.3, 4), seed=9))

# speckled granite of the service wall and the rear return
mp = harvest(detail(scan('Marble012_Color'), 0.3, 0.7), 4, 4, 0.02)
add_grid('stone', 4, 4, cladding(mp, 4, 4, (96, 56), '#8a8782', tone=0.04, inner=0.05, joint=1.0, joint_dark=0.4, groove=0.4, rough=0.45, rough_var=0.06,
                                 tilt=0.004, bow=0.004, grain=tiled(gran_g, w, h, 0.3) * 0.16, streak=streaks(w, h, 2, 0.25, 6), seed=11))

# lobby floor: herringbone parquet
pq = to_lin(resize(scan('herringbone_parquet'), 224, 224))
pq = pq / pq.reshape(-1, 3).mean(0) * to_lin(rgb('#b8966c'))
pq = to_srgb(pq)
n, o = derive(pq, 0.5, 0, relief=0.4, rough_var=0.08, wrap=True)
add_grid('parquet', 1, 1, (pq, n, o))

# planted wall: moss scan broken into clumps of fern and pale foliage
rng = np.random.default_rng(21)
ms = to_lin(resize(scan('Moss002_Color'), 224, 224))
ms = ms / ms.reshape(-1, 3).mean(0) * to_lin(rgb('#4f6a34'))
cl = norm(blur(rng.normal(size=(224, 224)).astype(np.float32), 7, wrap=True))
fine = norm(blur(rng.normal(size=(224, 224)).astype(np.float32), 1.6, wrap=True))
ms = ms * np.exp(cl * 0.35 + fine * 0.3)[..., None]
pale = np.clip((cl + fine * 0.8 - 1.8) * 2, 0, 1)[..., None]
ms = ms * (1 - pale * 0.4) + pale * 0.4 * to_lin(rgb('#8f9c80')) * np.exp(fine * 0.3)[..., None]
ms = to_srgb(np.clip(ms, 0, 1))
n, o = derive(ms, 0.85, 0, height=(cl + fine) * 2, relief=1.0, rough_var=0.05, wrap=True)
add_grid('moss', 1, 1, (ms, n, o))


def plain(name, base, g, rough, metal, size=112):
    a = to_srgb(to_lin(rgb(base)) * np.exp(resize(g, size, size)[..., None]))
    n, o = derive(a, rough, metal, relief=0.3, rough_var=0.05, wrap=True)
    A.add(name, a, n, o)


# jointless infill for trims, reveals and odd faces
soft = resize(np.concatenate([np.concatenate([p for p in map(lambda q: resize(q, 60, 60), podp[i * 4:i * 4 + 4])], 1) for i in range(4)]), 240, 240)
soft = seamless(norm(lum(blur(soft, 6))))
plain('alu', ALU, soft * 0.015 + tiled(metal_g, 240, 240, 0.5) * 0.012, 0.46, 0.22)
plain('infill', POD, soft * 0.02 + tiled(metal_g, 240, 240, 0.5) * 0.015, 0.5, 0.12)
plain('stonep', '#8a8782', tiled(gran_g, 240, 240, 0.3) * 0.16, 0.45, 0)

# spandrel glass, tinted per use
g = norm(blur(lum(resize(seamless(front[150:196, 300:500].copy()), 240, 240)), 30, wrap=True))
plain('glass', '#f4f4f4', g * 0.03, 0.4, 0.05)

# louvres
yy = np.arange(112, dtype=np.float32) % 14 / 14
prof = np.tile(yy[:, None], (1, 112))
a = to_srgb(to_lin(rgb('#8a8e92')) * (0.25 + 0.9 * prof[..., None] ** 1.5) * np.exp(resize(soft, 112, 112)[..., None] * 0.05))
n = normal_from_height((prof * 8).astype(np.float32), 1, True)
A.add('louvre', a, n, np.stack([0.4 + 0.6 * prof, np.full_like(prof, 0.5), np.full_like(prof, 0.4)], -1))


# ---------- sign ----------
# The photographed lettering is too soft to reuse and the emblem is a trademark: set the name in an open font
# (Figtree, OFL) beside a simple ring with three bars.
wm = cv2.imread(os.path.join(SRC, 'wordmark.png'), cv2.IMREAD_GRAYSCALE).astype(np.float32) / 255
th = 172
tw = min(1040, int(wm.shape[1] * th / wm.shape[0]))
rad, gap = 90, 40
left = (1344 - (2 * rad + gap + tw)) // 2
x0, y0 = left + 2 * rad + gap, (240 - th) // 2
mask = np.zeros((240, 1344), np.float32)
mask[y0:y0 + th, x0:x0 + tw] = resize(wm, tw, th)
yy, xx = np.mgrid[0:240, 0:1344].astype(np.float32)
dx, dy = xx - (left + rad), yy - 120
rr = np.hypot(dx, dy)
mask = np.maximum(mask, np.clip(6.5 - np.abs(rr - (rad - 6)), 0, 1))
for i, hh in ((-1, 34), (0, 50), (1, 34)):
    # tapered bars
    half = 8 * np.clip(1 - (np.abs(dy) / hh) ** 2, 0, 1)
    mask = np.maximum(mask, np.clip(half - np.abs(dx - i * 30) + 0.5, 0, 1) * (np.abs(dy) < hh))
yel, blk = rgb('#f4c83a'), rgb('#2a2723')
a = yel * (1 - mask[..., None]) + blk * mask[..., None]
# faint unevenness of the acrylic face
a = a * (1 + resize(soft, 1344, 240)[..., None] * 0.025)
sm = lambda x: resize(x, 784, 140)
A.add('logo', sm(a), sm(normal_from_height(blur(mask, 1.5) * 0.5)), sm(np.stack([np.ones_like(mask), 0.6 + 0.1 * mask, np.zeros_like(mask)], -1)), wrap=False)

# ---------- glazing strips ----------
strips = []


def put(name, img, h):
    strips.append((name, np.clip(resize(img, 2048, h), 0, 1)))


def band(hdr, e0, e1, w, h):
    H = hdr.shape[0]
    return resize(hdr[int((90 - e1) / 180 * H):int((90 - e0) / 180 * H)], w, h)


def hdri(n):
    check_license(META[n]['license'])
    return load_hdr(os.path.join(SRC, n + '.hdr'))


sky = hdri('kloofendal_48d_partly_cloudy_puresky')
city = hdri('canary_wharf')


def expo(x, m=0.35):
    return x * (m / np.median(lum(x)))


def key_sky(img):
    """1 where foliage or building, 0 on bright or blue sky."""
    r, g, b = img[..., 0], img[..., 1], img[..., 2]
    s = np.clip((b - g + 0.02) * 12, 0, 1) * np.clip((lum(img) - 0.35) * 5, 0, 1)
    s = np.maximum(s, np.clip((lum(img) - 0.8) * 8, 0, 1) * np.clip(1 - (g - b) * 10, 0, 1))
    return blur(1 - s, 1.0)


def paste(dst, img, x, bottom, h, m=None, gain=1.0, wide=1.0):
    W = dst.shape[1]
    w = int(img.shape[1] * h / img.shape[0] * wide)
    img = np.clip(resize(img, w, h) * gain, 0, 1)
    m = np.ones((h, w), np.float32) if m is None else resize(m, w, h)
    y0 = bottom - h
    if y0 < 0:
        img, m, y0, h = img[-y0:], m[-y0:], 0, bottom
    cols = (np.arange(w) + x) % W
    dst[y0:bottom, cols] = dst[y0:bottom, cols] * (1 - m[..., None]) + img * m[..., None]


def feather(img, f=0.12, top=None):
    h, w = img.shape[:2]
    x = np.minimum(np.arange(w), w - 1 - np.arange(w)) / (w * f)
    y = np.arange(h) / (h * (top or f))
    return (np.clip(x, 0, 1)[None] * np.clip(y, 0, 1)[:, None]).astype(np.float32)


def green(img):
    r, g, b = img[..., 0], img[..., 1], img[..., 2]
    return blur(np.clip((g - np.maximum(r * 0.95, b)) * 25 + 0.2, 0, 1), 1.2)


def ground(dst, hor, col):
    n = dst.shape[0] - hor
    t = np.linspace(0, 1, n, dtype=np.float32)[:, None, None]
    tex = tiled(metal_g, dst.shape[1], n, 1.0)[..., None] * 0.006
    dst[hor:] = np.float32(col) * (1 - 0.35 * t) + tex


sky = np.minimum(sky, 2.5)
# high panorama, -20..60 degrees: photographed sky over the skyline
W, H = 2048, 640
hi = tonemap(expo(band(sky, -20, 60, W, H), 0.4), 1.5)
hi = hi * 0.55 + lum(hi)[..., None] * 0.45
hor = int(H * 60 / 80)
cw = tonemap(expo(band(np.minimum(city, 3), 3, 40, W, int(H * 37 / 80)), 0.3), 1.3)
cw = cw * 0.5 + lum(cw)[..., None] * 0.5
el = np.linspace(40, 3, cw.shape[0], dtype=np.float32)[:, None]
k = np.clip((36 - el) / 12, 0, 1) * np.ones((1, W), np.float32)
paste(hi, cw, 0, hor + 8, cw.shape[0], k)
skl = crop('skyline', 0, 500, 3400, 1400)
paste(hi, skl, 300, hor + 8, 190, key_sky(skl) * feather(skl, 0.05), 0.95)
paste(hi, skl[:, ::-1], 1300, hor + 8, 230, key_sky(skl[:, ::-1]) * feather(skl, 0.05), 0.95)
ground(hi, hor, (0.36, 0.37, 0.38))
hi = blur(hi, 2.5, wrap=True)
put('high', hi, 288)

# street panorama, -15..60 degrees over half the horizon (envRepeat 2): neighbours, palms and sky
W, H = 2048, 853
lo = tonemap(expo(band(sky, -15, 60, W, H), 0.45), 1.7)
lo = lo * 0.6 + lum(lo)[..., None] * 0.4
hor = int(H * 60 / 75)
full = crop('fullerton', 500, 1150, 5200, 2450)   # below the rooftop lettering
nb = crop('podium', 150, 0, 1150, 1400)
nbm = key_sky(nb)
nbm[:, 420:] = 1
nbm[500:] = 1
nbm = nbm * feather(nb, 0.02, 0.15)
paste(lo, skl, 0, hor + 20, 320, key_sky(skl))
paste(lo, skl[:, ::-1], 1100, hor + 20, 320, key_sky(skl[:, ::-1]))
paste(lo, nb, 850, hor + 30, 600, nbm, 1.25)
paste(lo, full, 1450, hor + 30, 270, key_sky(full), 0.95)
ground(lo, hor, (0.42, 0.41, 0.39))
pm = crop('palms', 100, 150, 1100, 3000)
pm2 = crop('palms', 1950, 650, 2736, 3000)
pm3 = crop('podium', 1100, 760, 1700, 1800)
pm4 = crop('side', 1900, 1500, 2487, 3000)
hedge = crop('trees', 0, 1300, 1200, 1600)
for x in range(0, W, 400):
    paste(lo, hedge, x, hor + 50, 130, green(hedge) * feather(hedge, 0.15, 0.4), 1.1)
for x, im, m, h, g in ((60, pm2[:, ::-1], green, 440, 0.95), (330, pm, key_sky, 480, 0.95), (560, pm3, green, 380, 1.3), (760, pm2, green, 440, 0.95),
                       (1050, pm4[:, ::-1], green, 400, 1.3), (1250, pm4, green, 420, 1.3), (1420, pm[:, ::-1], key_sky, 380, 1.0),
                       (1700, pm2, green, 340, 0.95), (1880, pm3[:, ::-1], green, 360, 1.4)):
    im = np.ascontiguousarray(im)
    paste(lo, im, x, hor + 60, h, m(im) * feather(im, 0.2, 0.15), g)
lo = lo * 0.6 + lum(lo)[..., None] * 0.4
put('street', lo, 448)


def neutral(img, keep=0.25):
    L = to_lin(img)
    m = L.reshape(-1, 3).mean(0)
    L = L / (m / m.mean())
    g = lum(L)[..., None]
    return g + (L - g) * keep


def level(L, m):
    return L * (m / max(lum(L).mean(), 1e-4))


# office strip: lit bays with desks, over a photographed office
fac = scan('Facade009_Color')
runs = [(320, 640, 2), (500, 820, 3), (850, 1020, 7), (600, 860, 10), (400, 790, 11), (90, 530, 12), (410, 600, 13)]
off = neutral(crop('office', 150, 120, 1900, 900))
parts = []
SH = 192
for i, (x0, x1, r) in enumerate(runs):
    c = neutral(fac[r * 128 + 14:r * 128 + 116, x0 * 2:x1 * 2], 0.15)
    w = int(c.shape[1] * SH / c.shape[0])
    c = level(resize(c, w, SH), 0.22)
    o = resize(np.roll(off, i * 211, 1), w, SH)
    o = level(o, 0.22)
    parts.append(c * 0.65 + o * 0.35 * np.clip(lum(c)[..., None] * 4 + 0.3, 0, 1.5))
st = np.concatenate(parts, 1)
st = resize(wrap_x(st[:, :2400], 0.03), 2048, SH)
put('office', to_srgb(st), 128)

# podium strip from the tower's own lit windows
p1 = rect('nightpod', [(740, 3440), (1310, 3035), (1320, 3140), (745, 3510)], (1024, 128))
p2 = rect('nightpod', [(740, 3740), (1340, 3390), (1350, 3520), (745, 3860)], (1024, 128))[:, ::-1]
ps = np.concatenate([level(neutral(p1, 0.3), 0.25), level(neutral(p2, 0.3), 0.25)], 1)
put('podium', to_srgb(ps), 80)

# lobby strip
lb = crop('lobby', 1400, 380, 3000, 960)
lb2 = crop('lobby', 1700, 400, 3000, 940)[:, ::-1]
# drop the photographed mullions
lb, lb2 = [cv2.morphologyEx(np.ascontiguousarray(x), cv2.MORPH_CLOSE, np.ones((9, 11), np.uint8)) for x in (lb, lb2)]
ls = np.concatenate([level(neutral(resize(lb, 1024, 224), 0.4), 0.25), level(neutral(resize(lb2, 1024, 224), 0.4), 0.25)], 1)
put('lobby', to_srgb(ls), 112)

regions = A.write(DATA, 'maybank', [('glaze_' + n, im) for n, im in strips])
greg = {n: regions.pop('glaze_' + n) for n, _ in strips}

with open(os.path.join(HERE, 'regions.ts'), 'w') as f:
    f.write('// Generated by textures.py.\nimport type { HeroRect } from \'../../api\';\n\n')
    f.write(f'export const REGIONS: Record<string, HeroRect> = {json.dumps(regions)};\n')
    f.write(f'export const GRID: Record<string, [number, number]> = {json.dumps(grid)};\n')
    f.write(f'export const GLAZE: Record<string, HeroRect> = {json.dumps(greg)};\n')
