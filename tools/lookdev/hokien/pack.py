#!/usr/bin/env python3
"""Repack the CC0 Poly Haven scans of the frame-surface experiment for the hokien stretch.
python3 pack.py SRC_DIR OUT_DIR
Writes scan-1024.jpg and scan-512.jpg, a vertical strip of five layers
(asphalt, mottle, drift, concrete, grass): R relative albedo (0.5 = mean), G/B tangent normal.

python3 pack.py --fronts TRIAL_DIR OUT_DIR
Packs the generated facade textures into fronts.jpg (1024 x 2048) and leaves.webp.
TRIAL_DIR is internal/landmarks/trial. Every source used there is AI-generated. The cell layout must match
CELLS in src/world/lookdev/stretches/hokien/signs.ts."""
import sys, os
import numpy as np
from PIL import Image, ImageFilter


def scans(src, out):
    os.makedirs(out, exist_ok=True)
    A = np.asarray(Image.open(f'{src}/albedo-1024.jpg').convert('RGB'), np.float32) / 255
    D = np.asarray(Image.open(f'{src}/data-1024.jpg').convert('RGB'), np.float32) / 255
    lin = np.where(A <= 0.04045, A / 12.92, ((A + 0.055) / 1.055) ** 2.4) * 4
    L = lin @ np.array([0.2126, 0.7152, 0.0722], np.float32)
    rows = []
    for i in (0, 1, 2, 3, 5):
        l = L[i*1024:(i+1)*1024]; d = D[i*1024:(i+1)*1024]
        r = np.clip(l / l.mean() * 0.5, 0, 1)
        rows.append(np.stack([r, d[..., 0], d[..., 1]], -1))
    for n in (1024, 512):
        im = Image.new('RGB', (n, n * len(rows)))
        for k, r in enumerate(rows):
            im.paste(Image.fromarray((r * 255 + 0.5).astype(np.uint8)).resize((n, n), Image.LANCZOS), (0, k * n))
        im.save(f'{out}/scan-{n}.jpg', quality=88, subsampling=0)


def fronts(root, out):
    src, gen, bay = f'{root}/textures/parkroyal', f'{root}/parkroyal/source/gen', f'{root}/textures/bayfront'
    os.makedirs(out, exist_ok=True)
    rng = np.random.default_rng(7)
    load = lambda n, d=src: Image.open(f'{d}/{n}.jpg').convert('RGB')
    arr = lambda im: np.asarray(im, np.float32)
    img = lambda a: Image.fromarray(np.clip(a + 0.5, 0, 255).astype(np.uint8))
    fit = lambda im, w, h: arr(im.resize((w, h), Image.LANCZOS))

    # Clean interiors of the generated cladding panels, normalised to their own mean.
    panels = []
    for n in ('cladding-a', 'cladding-b'):
        a = arr(load(n))
        for i in range(8):
            for j in range(4):
                p = a[j * 512 + 40:j * 512 + 470, i * 256 + 28:i * 256 + 228]
                panels.append(np.clip(p / p.mean((0, 1)), 0.75, 1.25))

    def grain(w, h, sx, sy=None):
        sy = sy or sx
        n = img(rng.random((h // sy + 2, w // sx + 2)) * 255).resize((w, h), Image.BICUBIC)
        return arr(n)[..., None] / 255 - 0.5

    atlas = Image.new('RGB', (1024, 2048), (128, 128, 128))
    def put(im, x, y, w, h, gain=(1, 1, 1)):
        atlas.paste(img(fit(im, w, h) * np.array(gain, np.float32)), (x, y))
    def norm(a, level): return a / a.mean((0, 1)) * level

    def blur(a, r):
        return arr(img(a * 255).filter(ImageFilter.GaussianBlur(r))) / 255

    # Weathering masks for the cladding, 1 = clean. R: rain streaks hanging from the top edge.
    # G: grime rising from the bottom edge. B: the fine grain of a panel, centred on 0.5.
    w, h = 1024, 384
    st = fit(load('stains', gen), w, h).mean(2) / 255
    base = blur(st, 24)
    streak = np.clip((base - st) * 7 + (0.78 - st) * 1.5, 0, 1)
    fall = np.linspace(1.15, 0.0, h)[:, None] ** 1.2
    streak = np.clip(streak * fall * 1.6 + np.clip(fall - 0.8, 0, 1), 0, 1)
    gr = arr(Image.open(f'{src}/grime.png').convert('RGBA').resize((w, h), Image.LANCZOS))
    ga = gr[..., 3] / 255
    if ga[:h // 4].mean() > ga[-h // 4:].mean(): ga = ga[::-1]
    rise = np.linspace(0.0, 1.0, h)[:, None]
    grime = np.clip(ga * 0.7 * (0.4 + rise) + rise ** 4 * 0.35, 0, 1) * np.clip(rise * 6, 0, 1)
    fine = np.concatenate([np.concatenate([arr(img(panels[(i * 7 + j * 3) % len(panels)] * 128).resize((128, h))) / 128 for i in range(8)], 1) for j in range(1)], 0).mean(2)
    fine = fine / (blur(fine * 0.5, 16) * 2)
    fine = 0.5 + np.clip((fine - 1) * 1.5, -0.2, 0.2) + grain(w, h, 3, 40)[..., 0] * 0.1
    atlas.paste(img(np.stack([1 - streak, 1 - grime, fine], 2) * 255), (0, 0))

    put(load('shutter'), 0, 384, 256, 288, (.8, .8, .8))
    put(load('louvre-door'), 256, 384, 208, 288)
    put(load('door-b'), 464, 384, 192, 288, (.85, .85, .85))
    put(load('door'), 656, 384, 128, 288)
    put(load('vent'), 784, 384, 240, 144, (.8, .8, .8))
    # Concrete for reveals, normalised so the tint sets its tone.
    k = fit(load('concrete'), 240, 240)[40:184]
    atlas.paste(img(norm(k, 200)), (784, 528))

    put(load('loading'), 0, 672, 448, 288)
    put(load('carpark', gen), 448, 672, 576, 288, (1.35, 1.35, 1.35))
    put(load('lobby-2', bay), 0, 960, 512, 288)
    put(load('lobby-4', bay), 512, 960, 512, 288)
    # Guest rooms seen from the street are dimmer than the daylight outside.
    put(load('fixtures', gen).crop((12, 4, 496, 496)), 0, 1248, 256, 288)
    put(load('fixtures', gen).crop((12, 516, 496, 1008)), 256, 1248, 256, 288)
    put(load('room-b'), 512, 1248, 512, 288, (.62, .58, .52))
    put(load('upper-hall-2', bay), 0, 1536, 512, 288)

    # Breeze blocks under a dark slot, as over the louvre doors beside the escape stair.
    w, h = 512, 288
    k = norm(fit(load('concrete'), w, w)[:h], 1.0)
    bb = np.ones((h, w, 3), np.float32) * np.array([176, 178, 180], np.float32)
    bb[22:92, 14:w - 14] = 38
    for y in range(28, 90, 12): bb[y:y + 4, 14:w - 14] = 70
    for i in range(14):
        for j in range(3):
            x, y = 18 + i * 34, 128 + j * 44
            bb[y:y + 32, x:x + 26] = 62
            bb[y:y + 8, x:x + 26] = 40
            bb[y + 26:y + 32, x:x + 26] = 120
    atlas.paste(img(bb * k), (512, 1536))

    # Dark horizontal slats of the west end, built from the louvre blades.
    lv = fit(load('louvre-door').crop((120, 150, 380, 1100)), 512, 224)
    yy = np.arange(224)[:, None, None]
    slat = 0.55 + 0.6 * ((yy % 7) / 6.0)
    band = np.where((yy // 56) % 2 == 1, 0.75, 1.0)
    s = (0.6 + 0.4 * lv / lv.mean()) * slat * band * (1 + 0.15 * grain(512, 224, 64))
    atlas.paste(img(s * np.array([78, 70, 64], np.float32)), (0, 1824))

    # Painted render for interiors.
    r = fit(load('stair-wall'), 512, 512)[150:374]
    atlas.paste(img(norm(r, 205)), (512, 1824))
    atlas.save(f'{out}/fronts.jpg', quality=92, subsampling=0)

    # Cut-out planting: hanging creepers above, a shrub strip below.
    leaves = Image.new('RGBA', (1024, 1024), (40, 60, 30, 0))
    cr = arr(Image.open(f'{src}/creeper.png').convert('RGBA').resize((1024, 768), Image.LANCZOS))
    cr[..., :3] *= np.array([.78, 1.12, .5], np.float32)
    leaves.paste(img(cr), (0, 0))
    leaves.paste(Image.open(f'{src}/shrubs.png').convert('RGBA').resize((1024, 256), Image.LANCZOS), (0, 768))
    leaves.save(f'{out}/leaves.webp', quality=88, exact=True)


if sys.argv[1] == '--fronts': fronts(*sys.argv[2:4])
else: scans(*sys.argv[1:3])
