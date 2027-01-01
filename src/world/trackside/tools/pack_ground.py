#!/usr/bin/env python3
"""Offline packer for the second set of trackside scans. Leaves the files of pack.py alone.

  ground-albedo.ktx2, ground-data.ktx2   2x2 atlas: bound gravel, leaf litter / timber grain, stone
  wear-r6.ktx2                           wear atlas with the layout of wear.ktx2 and finer cracks
  materials-r6.json                      scale of each layer

usage: pack_ground.py <cacheDir> <outDir>     (needs numpy, scipy, pillow and basisu on PATH)
"""
import glob, io, json, os, subprocess, sys, zipfile
from concurrent.futures import ThreadPoolExecutor
from urllib import request

import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter, grey_dilation, label

CACHE, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True)
rng = np.random.default_rng(11)

# name: (source, resolution, metres, albedo contrast, normal gain, roughness mean, roughness spread)
SETS = {
    'gravel': ('gravelly_sand', '1k', 2.5, 1.7, 1.8, 0.90, 0.05),
    'litter': ('leaf_scattered_gravel', '1k', 1.8, 1.1, 1.3, 0.88, 0.06),
    'timber': ('rough_wood', '1k', 1.0, 1.2, 1.4, 0.82, 0.07),
    'stone': ('rock_surface', '1k', 1.6, 1.8, 1.6, 0.78, 0.08),
}
EXTRA = [('asphalt_02', '2k'), ('asphalt_pit_lane', '1k'), ('AsphaltDamageSet002', '2K'),
         ('Smear001', '1K'), ('Leaking001', '1K'), ('SurfaceImperfections003', '1K')]
MEAN = 0.18  # linear mean every albedo is normalised to


def fetch(u):
    return request.urlopen(request.Request(u, headers={'User-Agent': 'tracks-materials/1.0'}), timeout=120).read()


def download(job):
    i, r = job
    d = f'{CACHE}/{i}'
    if glob.glob(f'{d}/*.jpg'):
        return
    os.makedirs(d, exist_ok=True)
    if i[0].isupper():
        z = zipfile.ZipFile(io.BytesIO(fetch(f'https://ambientcg.com/get?file={i}_{r}-JPG.zip')))
        for n in z.namelist():
            if n.endswith('.jpg'):
                open(f'{d}/{os.path.basename(n)}', 'wb').write(z.read(n))
    else:
        f = json.loads(fetch(f'https://api.polyhaven.com/files/{i}'))
        for k, v in {'Diffuse': 'diff', 'nor_gl': 'nor', 'arm': 'arm', 'Displacement': 'disp'}.items():
            e = f[k][r]
            open(f'{d}/{v}.jpg', 'wb').write(fetch((e.get('jpg') or e['png'])['url']))


with ThreadPoolExecutor(8) as ex:
    list(ex.map(download, [(s[0], s[1]) for s in SETS.values()] + EXTRA))


def img(p, size=None, mode='RGB'):
    im = Image.open(p).convert(mode)
    if size:
        im = im.resize(size if isinstance(size, tuple) else (size, size), Image.LANCZOS)
    return np.asarray(im, np.float32) / 255


def acg(i, k, size=None, mode='L'):
    return img(glob.glob(f'{CACHE}/{i}/*_{k}.jpg')[0], size, mode)


lin = lambda c: np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
srgb = lambda c: np.where(c <= 0.0031308, c * 12.92, 1.055 * np.maximum(c, 1e-6) ** (1 / 2.4) - 0.055)
lum = lambda c: c[..., 0] * 0.2126 + c[..., 1] * 0.7152 + c[..., 2] * 0.0722


def ss(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def blur(a, s):
    return gaussian_filter(a, s, mode='wrap')


def z(a):
    return (a - a.mean()) / (a.std() + 1e-6)


JOBS = []


def save(a, name, linear=False, scale=1.0):
    im = Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)).transpose(Image.FLIP_TOP_BOTTOM)
    if scale != 1:
        im = im.resize((int(im.width * scale), int(im.height * scale)), Image.LANCZOS)
    src = f'{CACHE}/{name}.png'
    im.save(src, compress_level=1)
    codec = ['-linear', '-mip_linear', '-uastc', '-uastc_level', '1', '-uastc_rdo_l', '2.0'] if linear else ['-mip_srgb', '-q', '200']
    JOBS.append(['basisu', '-ktx2', '-mipmap', '-quiet', '-file', src, '-output_file', f'{OUT}/{name}.ktx2'] + codec)


def grade(name):
    src, r, metres, con, ng, rm, rs = SETS[name]
    n = 2048 if r == '2k' else 1024
    a = lin(img(f'{CACHE}/{src}/diff.jpg', n))
    nor = img(f'{CACHE}/{src}/nor.jpg', n) * 2 - 1
    arm = img(f'{CACHE}/{src}/arm.jpg', n)
    disp = img(f'{CACHE}/{src}/disp.jpg', n, 'L')
    L = lum(a)
    # Remove the broadest shading so repeats stay quiet; the shader adds aperiodic variation.
    low = blur(L, n / 10)
    rel = L / (0.4 * L.mean() + 0.6 * low)
    rel = np.clip(rel ** con, 0.2, 3.5)
    ao = np.clip(arm[..., 0] / np.percentile(arm[..., 0], 95), 0, 1)
    cav = np.clip(1 + (disp - blur(disp, n / 128)) * 1.5, 0.6, 1.2)
    occ = ao * cav
    chroma = a / (L[..., None] + 1e-4)
    chroma = chroma / chroma.reshape(-1, 3).mean(0)
    chroma = 1 + (chroma - 1) * (0.8 if name == 'litter' else 0.4)
    out = rel[..., None] * chroma
    out *= MEAN / lum(out).mean()
    rough = rm + rs * np.clip(0.6 * z(arm[..., 1]) - 0.5 * z(disp), -2.5, 2.5)
    xy = nor[..., :2] * ng
    ln = np.linalg.norm(xy, axis=-1, keepdims=True)
    xy = xy / np.maximum(ln / 0.95, 1)
    col, dat = srgb(out), np.dstack([xy * 0.5 + 0.5, rough, np.clip(occ, 0.3, 1)])
    if name == 'timber':
        # Turn the grain to run along u.
        col, dat = np.rot90(col), np.rot90(dat).copy()
        dat[..., 0], dat[..., 1] = 1 - dat[..., 1], dat[..., 0].copy()
    return col, dat


meta = {'mean': MEAN, 'sets': {k: {'metres': s[2], 'rough': s[5], 'source': s[0]} for k, s in SETS.items()}, 'layers': list(SETS)}
layers = [grade(k) for k in meta['layers']]
quad = lambda i: np.vstack([np.hstack([layers[0][i], layers[1][i]]), np.hstack([layers[2][i], layers[3][i]])])
save(quad(0), 'ground-albedo')
save(quad(1), 'ground-data', True, 0.5)

# ---------- wear atlas ----------
C = 512
yy, xx = (np.mgrid[0:C, 0:C].astype(np.float32) + 0.5) / C * 2 - 1


def noise(s):
    return z(blur(rng.standard_normal((C, C)).astype(np.float32), s))


def fbm(s=40):
    return z(sum(noise(s / 2 ** i) * 0.55 ** i for i in range(4)))


def fit(a, size=(C, C)):
    return np.asarray(Image.fromarray(a.astype(np.float32)).resize(size, Image.BILINEAR))


def window(m=0.12):
    return ss(1, 1 - m, np.abs(xx)) * ss(1, 1 - m, np.abs(yy))


grit = z(lum(img(f'{CACHE}/asphalt_pit_lane/diff.jpg', C)))
imp = acg('SurfaceImperfections003', 'Opacity', C)
imp = np.clip(imp / np.percentile(imp, 99), 0, 1)
smear = acg('Smear001', 'Roughness', C)
smear = np.clip(smear / np.percentile(smear, 98), 0, 1)
leak = acg('Leaking001', 'Opacity', C)
d2o, d2c = acg('AsphaltDamageSet002', 'Opacity'), acg('AsphaltDamageSet002', 'Color')
cells = []


def cell(cov, det):
    cells.append(np.dstack([cov * window(), np.clip(det, 0, 1), np.zeros_like(cov)]))


# 0-2: rubber, a pair of tyre tracks running along v.
for k in range(3):
    streak = z(blur(rng.standard_normal((C, C)).astype(np.float32), (60, 1.6)))
    along = z(blur(rng.standard_normal((C, C)).astype(np.float32), (50, 30)))
    bend = (0.0, 0.12, -0.18)[k] * (yy ** 2 - 0.3)
    x = np.abs(xx - bend) - 0.55
    w = 0.13 + 0.03 * k
    band = ss(w, w * 0.55, np.abs(x + 0.015 * streak))
    env = ss(-1, -0.55 + 0.2 * k, yy) * ss(1, 0.1, yy)
    cov = band * env * np.clip(0.65 + 0.3 * streak + 0.25 * along + 0.12 * grit, 0, 1)
    cell(cov, 0.5 + 0.2 * streak)

# 3-5: oil stains and drips.
for k in range(3):
    f = fbm(50)
    r = np.sqrt((xx * 1.15) ** 2 + (yy * 0.9) ** 2) + 0.16 * f
    if k < 2:
        body = ss(0.72, 0.5, r)
        rim = np.exp(-((r - 0.6) / 0.05) ** 2) * 0.5
        cov = np.clip(body * (0.55 + 0.25 * fbm(14) + 0.3 * imp) + rim * body, 0, 1)
    else:
        cov = np.zeros((C, C), np.float32)
    for _ in range(14 if k < 2 else 70):
        cx, cy = rng.normal(0, 0.35, 2)
        rad = rng.uniform(0.015, 0.07)
        cov = np.maximum(cov, ss(rad, rad * 0.6, np.hypot(xx - cx, yy - cy) + 0.01 * grit) * rng.uniform(0.5, 1))
    cell(cov, 0.5 + 0.2 * f)

# 6-8: cracks lifted from the asphalt_02 scan.
a2 = lum(lin(img(f'{CACHE}/asphalt_02/diff.jpg')))
dark = 1 - a2 / blur(a2, 24)
crack = ss(0.3, 0.55, blur(dark, 3.0))
lab, nl = label(grey_dilation(crack, size=(9, 9)) > 0.3)
keep = np.bincount(lab.ravel()) > 6000
keep[0] = False
crack = crack * keep[lab]
for x0 in (0, 900, 1300):
    c = fit(crack[:, x0:x0 + 700])
    cell(np.clip(c * 1.3, 0, 1) * ss(1, 0.5, np.abs(yy) + 0.1 * fbm(20)), 0.5 + 0.15 * grit)

# 9-10: thin tar-sealed cracks. Drawn at twice the size so the line stays smooth.
for k in range(2):
    S = 2
    im = Image.new('L', (C * S, C * S))
    dr = ImageDraw.Draw(im)

    def walk(x, y, ang, n, w):
        base, turn = ang, 0.0
        for i in range(n):
            turn = turn * 0.85 + rng.normal(0, 0.05)
            ang = ang + turn + (base - ang) * 0.08 + rng.normal(0, 0.12)
            nx, ny = x + np.cos(ang) * 8, y + np.sin(ang) * 8
            ww = max(2, int(round(w * (0.5 + 0.5 * np.sin(np.pi * (i + 0.5) / n)) * (1 + 0.15 * np.sin(i * 0.3)))))
            dr.line([x, y, nx, ny], fill=255, width=ww)
            dr.ellipse([nx - ww / 2, ny - ww / 2, nx + ww / 2, ny + ww / 2], fill=255)
            x, y = nx, ny
            if k and i == n // 2:
                walk(x, y, ang + 1.0, n // 3, w * 0.7)
    walk(C, 80, np.pi / 2, 105, 9)
    cell(fit(gaussian_filter(np.asarray(im, np.float32) / 255, 1.2)), 0.5 + 0.1 * grit)

# 11-12: repair patches with a sealed seam (G: 0.5 body, 0 seam).
for k in range(2):
    e = np.maximum(np.abs(xx) - 0.8, np.abs(yy) - 0.85) + 0.012 * fbm(12) + 0.006 * grit
    body = ss(0.01, -0.01, e)
    seam = np.exp(-(e / 0.018) ** 2)
    cell(np.maximum(body * (0.8 + 0.2 * imp), seam), 0.5 + 0.12 * fbm(30) * (1 - seam) - 0.5 * seam)

# 13: broken asphalt edge wear from the damage scan.
cov = fit(d2o[0:1024, 0:1024])
det = fit(d2c[0:1024, 0:1024])
cell(cov, 0.5 + 0.2 * z(det))

# 14: scuff smear, stretched along u.
sc = fit(smear[90:420, 60:450])
cell(np.clip(sc * (0.8 + 0.3 * z(blur(rng.standard_normal((C, C)).astype(np.float32), (1.2, 25)))), 0, 1), 0.5 + 0.2 * imp)

# 15: grime run, heaviest at the top row.
cell(np.clip(leak * 1.3, 0, 1), 0.5 + 0.2 * imp)

atlas = np.vstack([np.hstack(cells[r * 4:r * 4 + 4]) for r in range(4)])
save(atlas, 'wear-r6', True)
with ThreadPoolExecutor(3) as ex:
    list(ex.map(lambda c: subprocess.run(c, check=True, stdout=subprocess.DEVNULL), JOBS))
meta['bytes'] = sum(os.path.getsize(f'{OUT}/{n}.ktx2') for n in ('ground-albedo', 'ground-data'))
# Growth over the 676047 bytes of wear.ktx2, which this replaces.
meta['wearBytes'] = os.path.getsize(f'{OUT}/wear-r6.ktx2') - 676047
json.dump(meta, open(f'{OUT}/materials-r6.json', 'w'), indent=1)
