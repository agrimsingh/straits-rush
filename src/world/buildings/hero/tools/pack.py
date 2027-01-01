#!/usr/bin/env python3
"""Offline packer for the hero building texture library.

Interim library. Downloads CC0 scans (Poly Haven, ambientCG), grades them and writes three
WebP sheets (6 x 4 tiles, one tile per HERO_MATS entry, row-major from the top left):
  <out>/albedo.webp  sRGB albedo
  <out>/normal.webp  tangent-space normal (OpenGL, +Y up)
  <out>/orm.webp     R occlusion, G roughness, B height
and <out>/mats.json, the manifest the runtime reads.

usage: python3 pack.py <cacheDir> <outDir>     (needs numpy and pillow)
"""
import io, json, os, sys, zipfile
from concurrent.futures import ThreadPoolExecutor
from urllib import request
import numpy as np
from PIL import Image, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
N, NN, NO, COLS, ROWS = 768, 512, 256, 6, 4

# name: (source, metres per tile, target sRGB, roughness, metalness, anti-tiling, options)
# anti-tiling: 0 = none (regular joints), 1 = offset blend, 2 = rotated blend
MATS = [
 ('concrete',         'concrete_wall_008', 2.7, '#a39f97', .86, 0, 2, dict(sat=.4, con=1.5)),
 ('concrete-board',   'Concrete028',       2.4, '#9d998f', .86, 0, 0, dict(sat=.5, con=1.3, rot=1)),
 ('granite',          'Granite005A',       1.2, '#8c8a87', .62, 0, 2, dict(sat=.5, con=1.2)),
 ('granite-polished', 'Granite002A',       1.2, '#4a4746', .12, 0, 2, dict(sat=.6, con=1.1, nrm=.15, rstd=.03)),
 ('limestone',        'Tiles139',          2.4, '#c2b8a4', .78, 0, 0, dict(sat=.7, con=1.1)),
 ('marble',           'Marble012',         1.6, '#d2cfc8', .16, 0, 2, dict(sat=.5, con=1.2, nrm=.3, rstd=.03)),
 ('plaster',          'painted_plaster_wall', 2.0, '#cfcbc2', .88, 0, 2, dict(sat=.4, con=1.3)),
 ('tile',             'long_white_tiles',  1.3, '#c9c6bd', .28, 0, 0, dict(sat=.6, rstd=.08)),
 ('aluminium',        'Metal032',          1.0, '#b4b8bb', .40, .8, 2, dict(sat=.2, con=.6, nrm=.4, rstd=.04)),
 ('steel-brushed',    'Metal009',          0.8, '#b9bab9', .30, 1, 0, dict(sat=.2, con=.7, nrm=.5, rstd=.05)),
 ('steel-dark',       'Metal046B',         1.0, '#3a3c3e', .45, .7, 2, dict(sat=.3, con=.6, nrm=.5, rstd=.06)),
 ('bronze',           'Metal035',          1.0, '#8a6644', .34, 1, 2, dict(sat=.8, con=.6, nrm=.4, rstd=.05)),
 ('paint',            'blue_metal_plate',  2.5, '#b8b8b4', .45, 0, 2, dict(sat=0, con=.5, nrm=.5, rstd=.04)),
 ('louvre',           'Metal032',          1.2, '#6d7072', .48, .5, 0, dict(sat=.2, gen='louvre')),
 ('perforated',       'SheetMetal001',     0.6, '#8d8f90', .45, .6, 0, dict(sat=.2, gen='perf')),
 ('timber',           'oak_wood_planks',   1.2, '#8a5f3e', .55, 0, 0, dict(sat=.9, rstd=.06)),
 ('roof',             'gravel_floor_02',   2.0, '#8a8883', .92, 0, 2, dict(sat=.4)),
 ('paving',           'large_grey_tiles',  3.0, '#8f8b85', .75, 0, 0, dict(sat=.5)),
 ('foliage',          'LeafSet024',        1.5, '#3f5a2a', .6, 0, 2, dict(sat=.9, gen='leaves')),
 ('soil',             'farm_soil',         2.0, '#54402f', .95, 0, 2, dict()),
 ('fabric',           'Fabric030',         0.5, '#8a857c', .95, 0, 1, dict(sat=.3)),
 ('spandrel',         'Metal049A',         1.5, '#2e3438', .14, .3, 2, dict(sat=.3, con=.3, nrm=.1, rstd=.02)),
 ('emissive',         'Plaster001',        1.0, '#e6e2da', .5, 0, 2, dict(sat=0, con=.2, nrm=.1, rstd=.02)),
 ('glass-clear',      'Metal049A',         2.0, '#c8d4d4', .05, 0, 2, dict(sat=.3, con=.2, nrm=.05, rstd=.02)),
]

CACHE = sys.argv[1] if len(sys.argv) > 1 else '/tmp/hero-cache'
rng = np.random.default_rng(11)


def fetch(u):
    for k in range(4):
        try: return request.urlopen(request.Request(u, headers={'User-Agent': 'hero-materials/1.0'}), timeout=120).read()
        except Exception:
            if k == 3: raise


def download(i):
    d = f'{CACHE}/{i}'
    if os.path.exists(d + '/ok'): return d
    os.makedirs(d, exist_ok=True)
    if i[0].isupper():
        z = zipfile.ZipFile(io.BytesIO(fetch(f'https://ambientcg.com/get?file={i}_1K-JPG.zip')))
        for k, v in {'Color': 'diff', 'NormalGL': 'nor', 'Roughness': 'rough', 'AmbientOcclusion': 'ao', 'Displacement': 'disp', 'Opacity': 'alpha'}.items():
            for n in z.namelist():
                if n.endswith(f'_{k}.jpg'): open(f'{d}/{v}.jpg', 'wb').write(z.read(n))
    else:
        f = json.loads(fetch(f'https://api.polyhaven.com/files/{i}'))
        for k, v in {'Diffuse': 'diff', 'nor_gl': 'nor', 'arm': 'arm', 'Displacement': 'disp'}.items():
            if k in f:
                e = f[k]['1k']; open(f'{d}/{v}.jpg', 'wb').write(fetch((e.get('jpg') or e['png'])['url']))
    open(d + '/ok', 'w').write('1')
    return d


def img(p, mode='RGB'):
    return np.asarray(Image.open(p).convert(mode).resize((N, N), Image.LANCZOS), np.float32) / 255


lin = lambda c: np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
srgb = lambda c: np.where(c <= 0.0031308, c * 12.92, 1.055 * np.maximum(c, 1e-6) ** (1 / 2.4) - 0.055)
lum = lambda c: c[..., 0] * 0.2126 + c[..., 1] * 0.7152 + c[..., 2] * 0.0722
hexc = lambda h: lin(np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)], np.float32)).astype(np.float32)


def blur(a, s):
    f = np.fft.fftfreq(a.shape[0])
    g = np.exp(-2 * (np.pi * s) ** 2 * (f[:, None] ** 2 + f[None, :] ** 2))
    if a.ndim == 3: g = g[..., None]
    return np.fft.ifft2(np.fft.fft2(a, axes=(0, 1)) * g, axes=(0, 1)).real.astype(np.float32)


def scan(i):
    d = download(i); has = lambda k: os.path.exists(f'{d}/{k}.jpg')
    a = lin(img(d + '/diff.jpg')).astype(np.float32)
    n = img(d + '/nor.jpg')[..., :2] * 2 - 1 if has('nor') else np.zeros((N, N, 2), np.float32)
    if has('arm'):
        arm = img(d + '/arm.jpg'); ao, r = arm[..., 0], arm[..., 1]
    else:
        r = img(d + '/rough.jpg', 'L') if has('rough') else np.full((N, N), .5, np.float32)
        ao = img(d + '/ao.jpg', 'L') if has('ao') else None
    h = img(d + '/disp.jpg', 'L') if has('disp') else lum(a)
    lo, hi = np.percentile(h, [1, 99]); h = np.clip((h - lo) / (hi - lo + 1e-6), 0, 1)
    if ao is None: ao = np.clip(1 + np.minimum(h - blur(h, 8), 0) * 1.0, 0.5, 1)
    return dict(a=a, n=n, ao=ao, r=r, h=h, alpha=img(d + '/alpha.jpg', 'L') if has('alpha') else None)


def hnorm(h, k):
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * k; dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * k
    n = np.stack([-dx, dy, np.ones_like(h)], -1); n /= np.linalg.norm(n, axis=-1, keepdims=True)
    return n[..., :2]


def leaves(m):
    """Scatter scanned leaves into a tileable hedge."""
    C = 3; s = N // C; tiles = []
    for y in range(C):
        for x in range(C):
            sl = (slice(y * s, (y + 1) * s), slice(x * s, (x + 1) * s))
            rgba = np.concatenate([srgb(m['a'][sl]), m['alpha'][sl][..., None]], -1)
            tiles.append(Image.fromarray((np.clip(rgba, 0, 1) * 255).astype(np.uint8), 'RGBA'))
    M = N + 256; col = Image.new('RGB', (M, M), (14, 22, 10)); hgt = Image.new('L', (M, M), 0)
    count = 1100
    for k in range(count):
        t = tiles[rng.integers(len(tiles))].rotate(rng.uniform(0, 360), resample=Image.BILINEAR)
        z = int(rng.uniform(60, 100)); t = t.resize((z, z), Image.LANCZOS)
        depth = k / count; g = (0.35 + 0.75 * depth) * rng.uniform(.8, 1.15)
        arr = np.asarray(t, np.float32); rgb = np.clip(arr[..., :3] * g * np.array([rng.uniform(.85, 1.1), 1, rng.uniform(.8, 1.1)]), 0, 255).astype(np.uint8)
        mask = t.getchannel('A'); im = Image.fromarray(rgb); hm = Image.new('L', (z, z), int(60 + 190 * depth))
        x, y = (int(v) for v in rng.integers(0, N, 2))
        for ox in ((0, N) if x < 256 else (0,)):
            for oy in ((0, N) if y < 256 else (0,)):
                col.paste(im, (x + ox, y + oy), mask); hgt.paste(hm, (x + ox, y + oy), mask)
    box = (128, 128, 128 + N, 128 + N)
    a = lin(np.asarray(col.crop(box), np.float32) / 255).astype(np.float32)
    h = np.asarray(hgt.crop(box), np.float32) / 255
    hb = blur(h, 2)
    return dict(a=a, n=hnorm(hb, 6), ao=np.clip(.35 + .75 * blur(h, 3), 0, 1), r=m['r'], h=h)


def build(spec):
    name, src, size, target, rough, metal, at, o = spec
    m = scan(src); gen = o.get('gen')
    if gen == 'leaves': m = leaves(m)
    if o.get('rot'):
        for k in 'a n ao r h'.split(): m[k] = np.rot90(m[k], o['rot']).copy()
        m['n'] = np.stack([-m['n'][..., 1], m['n'][..., 0]], -1)
    a, n, ao, r, h = m['a'], m['n'], m['ao'], m['r'], m['h']
    yy, xx = np.mgrid[0:N, 0:N].astype(np.float32) / N
    if gen == 'louvre':
        f = (yy * 12) % 1  # 0 at the top of each slat
        face = (f < .72).astype(np.float32); face = blur(face, 1)
        shade = np.where(f < .72, .55 + .6 * f / .72, .12)
        a = a * blur(shade, 1)[..., None]
        n = np.stack([n[..., 0] * .3, np.where(f < .72, .55 - .3 * f, -.6) + n[..., 1] * .3], -1)
        ao = .25 + .75 * face * (.5 + .5 * np.clip(f / .72, 0, 1)); h = np.where(f < .72, .4 + .8 * f, 0).astype(np.float32)
    if gen == 'perf' and m['alpha'] is not None:
        al = m['alpha']; a = np.where(al[..., None] > .5, a, a[al > .5].mean(0) * .06)
        ao = .3 + .7 * al; h = al; r = np.where(al > .5, r, r[al > .5].mean())
    # grade
    l = lum(a)[..., None]; a = l + (a - l) * o.get('sat', 1)
    if gen not in ('louvre', 'perf'):
        low = blur(a, 90); mean = a.reshape(-1, 3).mean(0)
        a = a / np.maximum(low, 1e-4) * (low * .4 + mean * .6)
    mean = a.reshape(-1, 3).mean(0)
    a = np.clip(mean + (a - mean) * o.get('con', 1), mean * .05, None)
    a = np.clip(a * (hexc(target) / np.maximum(a.reshape(-1, 3).mean(0), 1e-5)), 0, 1)
    n = n * o.get('nrm', 1)
    r = np.clip(rough + (r - r.mean()) / (r.std() + 1e-4) * o.get('rstd', .06), .03, 1)
    ao = np.clip(1 - (1 - ao) * (1 if gen else .8), 0, 1)
    return a, n, ao, r, h


def to8(a, size):
    im = Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8))
    return im if size == N else im.resize((size, size), Image.LANCZOS)


def main():
    out = sys.argv[2]; os.makedirs(out, exist_ok=True)
    list(ThreadPoolExecutor(8).map(download, sorted({s[1] for s in MATS})))
    sheets = [Image.new('RGB', (COLS * s, ROWS * s)) for s in (N, NN, NO)]
    rows = []
    for k, spec in enumerate(MATS):
        a, n, ao, r, h = build(spec)
        nz = np.sqrt(np.clip(1 - (n ** 2).sum(-1, keepdims=True), 0.05, 1))
        for sh, s, arr in zip(sheets, (N, NN, NO), (srgb(a), np.concatenate([n, nz], -1) * .5 + .5, np.stack([ao, r, h], -1))):
            sh.paste(to8(arr, s), ((k % COLS) * s, (k // COLS) * s))
        grime = 0 if spec[0] in ('emissive', 'glass-clear', 'foliage', 'soil') else .3 if spec[5] > .5 or spec[4] < .2 else 1
        rows.append(dict(name=spec[0], src=spec[1], size=spec[2], avg=[round(float(v), 4) for v in a.reshape(-1, 3).mean(0)], rough=spec[4], metal=spec[5], detile=spec[6], grime=grime))
        print(spec[0], flush=True)
    for sh, nm, q in zip(sheets, ('albedo', 'normal', 'orm'), (82, 80, 80)):
        sh.save(f'{out}/{nm}.webp', quality=q, method=5)
    sheets[0].resize((1536, 1024)).save(f'{CACHE}/sheet.jpg')
    mf = f'{out}/mats.json'
    man = json.load(open(mf)) if os.path.exists(mf) else {'version': 1, 'textures': {}, 'rooms': []}
    for nm in ('albedo', 'normal', 'orm'): man['textures'][nm] = {'file': nm + '.webp', 'cols': COLS}
    man['materials'] = rows
    json.dump(man, open(mf, 'w'), indent=1)


if __name__ == '__main__':
    main()
