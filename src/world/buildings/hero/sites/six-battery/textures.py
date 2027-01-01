"""Builds Six Battery Road's atlas: granite cladding, louvres and the glazing strips.

python3 src/world/buildings/hero/sites/six-battery/textures.py [data dir]
Sources and their attribution are in <data>/src/sources.json.
"""
import json
import os
import sys

import cv2
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '../../photofacade'))
from photofacade import (Atlas, blur, check_license, cladding, detail, harvest, load, load_hdr, lum, norm,
                         normal_from_height, rectify, resize, rgb, to_lin, to_srgb, tonemap, wrap_x)

DATA = sys.argv[1] if len(sys.argv) > 1 else '.cache/studio/internal/buildings/hero/push/six-battery/data/s2'
SRC = os.path.join(DATA, 'src')
META = json.load(open(os.path.join(SRC, 'sources.json')))


def src(n):
    check_license(META[n]['license'])
    return load(os.path.join(SRC, n + '.jpg'))


def hdri(n):
    check_license(META[n]['license'])
    return load_hdr(os.path.join(SRC, n + '.hdr'))


def tiled(img, w, h, k=1.0):
    s = resize(img, max(8, int(img.shape[1] * k)), max(8, int(img.shape[0] * k)))
    return np.tile(s, (h // s.shape[0] + 1, w // s.shape[1] + 1))[:h, :w]


west, east, uob = src('west'), src('east'), src('uob')

# Granite panels harvested from the tower's own cladding.
wall = rectify(west, [(722, 1112), (930, 990), (1000, 1228), (770, 1350)], (480, 480))
panels = harvest(detail(wall, 0.5, 0.6, 0.4), 4, 4, 0.14)
grain = norm(lum(src('Granite002A_Color')))
smear = norm(lum(src('Smear004_Roughness')))
leak = lum(src('Leaking004_Opacity'))
# Pale base; each use tints it down to the measured brown.
BASE = '#d8c8b8'

A = Atlas(2048, 8)


def stone(cols, rows, cell, seed, streak=0.0):
    w, h = cols * cell[0], rows * cell[1]
    st = resize(np.roll(leak, seed * 97, 1), w, h) * streak
    a, n, o = cladding(panels, cols, rows, cell, BASE, tone=0.035, inner=0.025, joint=1.2, joint_dark=0.16, groove=0.3, rough=0.36,
                       metal=0.0, rough_var=0.05, tilt=0.012, bow=0.008, grain=tiled(grain, w, h, 0.5) * 0.04, streak=st, seed=seed)
    o[..., 1] = np.clip(o[..., 1] + tiled(smear, w, h, 0.5) * 0.04, 0, 1)
    return a, n, o


def shade(a, o, k):
    a = to_srgb(to_lin(a) * k[..., None])
    o = o.copy()
    o[..., 0] *= np.clip(0.4 + 0.6 * k, 0, 1)
    return a, o


# Spandrel of one bay: 7 panels by 2 courses. Faint shade at the edges of the near-flush glazing.
for i in range(3):
    a, n, o = stone(7, 2, (96, 64), 10 + i, 0.35)
    y = np.linspace(0, 1, 128, dtype=np.float32)[:, None] * np.ones((1, 672), np.float32)
    k = 1 - 0.1 * np.exp(-y / 0.06) - 0.05 * np.exp(-(1 - y) / 0.05)
    a, o = shade(a, o, k)
    A.add(f'spandrel{i}', a, n, o, wrap=False)
# Piers: one panel wide, 6 courses.
A.add('pier', *stone(1, 6, (96, 64), 20, 0.15))
# Crown and base walls.
A.add('wall', *stone(8, 6, (96, 64), 21, 0.08))

# Plant louvres, close in tone to the granite as in the photos.
w, h = 672, 128
yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
prof = (yy % 16) / 16
post = (np.abs((xx + 48) % 96 - 48) < 3) | (yy < 5) | (yy > h - 6)
col = to_lin(rgb(BASE)) * (0.32 + 0.5 * prof[..., None])
col = np.where(post[..., None], to_lin(rgb(BASE)) * 0.4, col)
A.add('louvre', to_srgb(col), normal_from_height((prof * 6).astype(np.float32), 1), np.stack([0.6 + 0.4 * prof, np.full_like(prof, 0.55), np.full_like(prof, 0.2)], -1), wrap=False)

# ---------- glazing strips ----------
strips = []


def put(name, img, h):
    strips.append(('glaze_' + name, np.clip(resize(img, 2048, h), 0, 1)))


def band(hdr, e0, e1, w, h):
    H = hdr.shape[0]
    return resize(hdr[int((90 - e1) / 180 * H):int((90 - e0) / 180 * H)], w, h)


def grey(img, keep):
    g = lum(img)[..., None]
    return g + (img - g) * keep


sky = np.minimum(hdri('kloofendal_48d_partly_cloudy_puresky'), 2.5)
city = np.minimum(hdri('canary_wharf'), 3)


def skyband(e0, e1, w, h, shift=0):
    s = band(np.roll(sky, shift, 1), e0, e1, w, h)
    return grey(tonemap(s * (0.45 / np.median(lum(s))), 1.6), 0.6)


def facade(img, q, size=(256, 768)):
    f = rectify(img, q, size)
    return grey(f / max(lum(f).mean(), 0.05) * 0.5, 0.35).clip(0, 1)


F = [
    facade(uob, [(700, 300), (880, 300), (950, 1250), (710, 1250)]),
    facade(uob, [(380, 480), (600, 520), (605, 1200), (330, 1200)]),
    facade(east, [(1720, 250), (2060, 150), (2470, 1150), (2060, 1350)]),
    facade(uob, [(270, 250), (350, 150), (300, 1000), (170, 1100)], (192, 768)),
    facade(east, [(600, 420), (950, 580), (900, 1200), (420, 1150)]),
]


def tower(dst, x, w, top, bot, f, gain, lean=0.0):
    """Paste a neighbouring tower; `lean` shears it as a nearby slab seen in reflection."""
    H, W = dst.shape[:2]
    h = bot - top
    im = np.clip(resize(f, w, h) * gain, 0, 1)
    # one lit and one shaded side, with a stepped crown
    side = np.where(np.arange(w) < w * 0.62, 1.0, 0.6).astype(np.float32)
    im = im * side[None, :, None]
    for r in range(h):
        y = top + r
        cut = int(w * 0.18) if r < h * 0.06 else int(w * 0.08) if r < h * 0.12 else 0
        if 0 <= y < H:
            dst[y, (np.arange(cut, w - cut) + x + int(lean * (1 - r / h) * h)) % W] = im[r, cut:w - cut]


def city_env(blocks, seed):
    """Panorama over half the horizon, 0..80 degrees up, with neighbours placed by hand."""
    W, H = 2048, 910
    env = skyband(0, 80, W, H, seed * 300)
    cw = grey(tonemap(band(city, 2, 22, W, 228) * 1.0, 1.2), 0.4)
    k = np.clip(np.linspace(-0.2, 1.6, 228, dtype=np.float32), 0, 1)[:, None, None]
    env[H - 228:] = env[H - 228:] * (1 - k) + cw * 0.7 * k
    for u, wu, el, fi, gain, lean in blocks:
        tower(env, int(u * W), int(wu * W), int(H * (1 - el / 80)), H, F[fi], gain, lean)
    return blur(env, 3.0, wrap=True)


# With envRepeat 2 the west face reflects u 0.22..0.34 and the north face u 0.94..1.02 from the river approach.
# Broad, calm masses: a shaded neighbour low in the west reflection and open sky over the north one.
fill = [(u, 0.1, e, i % 5, 0.6, 0.0) for i, (u, e) in enumerate([(0.02, 40), (0.48, 50), (0.64, 36), (0.78, 52)])]
put('city', city_env(fill + [(0.14, 0.16, 26, 1, 0.8, 0.0), (0.3, 0.12, 44, 3, 0.85, 0.0), (0.88, 0.1, 20, 4, 0.7, 0.0)], 1), 448)
# A second, busier arrangement for faces that look into the CBD.
put('cbd', city_env([(i * 0.125, 0.08, [58, 42, 64, 36, 50, 60, 40, 54][i], i % 5, [0.35, 0.7, 0.4, 0.6][i % 4], 0.1 * (i % 3 - 1)) for i in range(8)], 2), 160)

# Street panorama for the podium glass, -20..50 degrees. The river front reflects u near 0.92.
W, H = 2048, 400
lo = skyband(-20, 50, W, H, 900)
hor = int(H * 50 / 70)
skl = src('skyline')[150:560, 0:1500]
for x in (0, 1024):
    s = resize(skl if x else skl[:, ::-1], 1024, 220)
    m = np.clip(np.linspace(-0.3, 2.5, 220, dtype=np.float32), 0, 1)[:, None, None]
    lo[hor - 200:hor + 20, x:x + 1024] = lo[hor - 200:hor + 20, x:x + 1024] * (1 - m) + s * m
lo[hor + 10:] = np.float32([0.3, 0.31, 0.3])
tr = src('trees')[500:900, 0:330]
for x in range(0, W, 340):
    t = resize(tr if (x // 340) % 2 else tr[:, ::-1], 420, 150)
    m = np.clip((t[..., 1] - np.maximum(t[..., 0] * 0.95, t[..., 2])) * 20 + 0.3, 0, 1)
    e = np.minimum(np.arange(420), 419 - np.arange(420)) / 80
    m = blur((m * np.clip(e, 0, 1)[None] * np.clip(np.arange(150) / 60, 0, 1)[:, None]).astype(np.float32), 1.5)[..., None]
    c = (np.arange(420) + x) % W
    lo[hor - 100:hor + 50, c] = lo[hor - 100:hor + 50, c] * (1 - m) + t * 1.1 * m
put('street', blur(grey(lo, 0.7), 2.0, wrap=True), 224)


def neutral(img):
    L = to_lin(img)
    m = L.reshape(-1, 3).mean(0)
    return grey(L / (m / m.mean()), 0.2)


fac = src('Facade009_Color')
off = neutral(src('office')[100:650, 50:1300])
parts = []
for i, (x0, x1, r) in enumerate([(320, 640, 2), (500, 820, 3), (850, 1020, 7), (600, 860, 10), (400, 790, 11), (90, 530, 12), (410, 600, 13)]):
    c = neutral(fac[r * 128 + 14:r * 128 + 116, x0 * 2:x1 * 2])
    w = int(c.shape[1] * 128 / c.shape[0])
    c = resize(c, w, 128)
    c = c * (0.22 / c.mean())
    o = resize(np.roll(off, i * 211, 1), w, 128)
    parts.append(c * 0.6 + o * (0.22 / o.mean()) * 0.4)
st = np.concatenate(parts, 1)
put('office', to_srgb(wrap_x(st[:, :2400], 0.03)), 128)

# One storey seen through the podium glass: lit ceiling band, photographed rooms and a darker floor zone.
lob = cv2.morphologyEx(np.ascontiguousarray(src('lobby')[190:480, 175:975]), cv2.MORPH_CLOSE, np.ones((9, 11), np.uint8))
lob = neutral(lob)
lob = lob / lob.mean()
H = 192
yy = np.linspace(0, 1, H, dtype=np.float32)[:, None, None]
prof = 0.2 + 0.8 * np.exp(-((yy - 0.32) / 0.36) ** 2)
rng = np.random.default_rng(7)
segs = []
for i, (x0, warm, k) in enumerate([(0, 1.0, 1.0), (300, 0.3, 0.65), (600, 0.8, 0.9), (150, 0.1, 0.55)]):
    o = resize(off[:, x0:x0 + 700] if i % 2 == 0 else off[:, x0:x0 + 700, ::-1], 560, H)
    o = o / o.mean()
    l = resize(np.roll(lob, i * 200, 1), 560, H)
    c = (0.55 * o + 0.45 * l) * prof * 0.3 * k
    c = c * (np.float32([0.9, 0.97, 1.08]) * (1 - warm) + np.float32([1.08, 0.98, 0.86]) * warm)
    # ceiling fittings
    xs = np.arange(560)
    fit = ((xs % 112) < 64).astype(np.float32)[None, :, None] * np.exp(-((yy - 0.12) / 0.035) ** 2)
    c = c + fit * np.float32([0.9, 0.82, 0.7]) * k
    segs.append(c)
hall = np.concatenate(segs, 1)
put('hall', to_srgb(np.clip(wrap_x(hall.astype(np.float32), 0.04), 0, 1)), 192)

regions = A.write(DATA, 'six', strips)
with open(os.path.join(HERE, 'regions.ts'), 'w') as f:
    f.write("// Generated by textures.py.\nimport type { HeroRect } from '../../api';\n\n")
    f.write(f'export const REGIONS: Record<string, HeroRect> = {json.dumps(regions)};\n')
