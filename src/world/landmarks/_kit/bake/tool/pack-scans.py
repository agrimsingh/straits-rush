#!/usr/bin/env python3
"""Build the shared scan array from CC0 Poly Haven and ambientCG textures.

  python3 src/world/landmarks/_kit/bake/tool/pack-scans.py --out <assets>/_scans [--cache /tmp/lm-scans] [--sheet sheet.jpg]

Needs numpy, pillow and `basisu` (brew install basis_universal). Writes scans.ktx2, a UASTC texture array
with one layer per scan, in the order of ../scans.ts:
  R = albedo / mean albedo / 2, G = normal y, B = cavity-linked roughness offset, A = normal x.
Also writes scans-512.ktx2, the lighter array that `low` and `medium` load.
Cavity is folded into R and B; the shader recovers it from the deficit in R.
The last layer holds large-scale variation: R = mottling, G = vertical streaks, B = broad noise, A = second mottling.
"""
import argparse, io, json, os, subprocess, tempfile, urllib.request, zipfile
import numpy as np
from PIL import Image

# id: source, albedo std, roughness std, normal gain, cavity depth, low-frequency removal
SCANS = [
    ('shanghai-plaster', 'Concrete049', .16, .06, 1.0, .3, .7),
    ('cast-stone', 'Concrete047A', .10, .05, 1.1, .3, .6),
    ('render', 'plastered_wall_03', .07, .05, 1.3, .25, .6),
    ('concrete', 'Concrete025', .12, .06, 1.2, .35, .5),
    ('clay-tile', 'clay_roof_tiles_02', .20, .08, 1.3, .5, .4),
    ('granite', 'Granite002A', .15, .07, 1.0, .25, .7),
    ('paving', 'granite_tile_04', .15, .08, 1.2, .45, .3),
    ('membrane', 'bitumen', .12, .07, 1.2, .3, .3),
    ('metal-brushed', 'Metal009', .06, .08, 1.0, .1, .8),
    ('metal-painted', 'Metal050A', .04, .06, 1.0, .1, .8),
    ('timber', 'sapele_veneer', .10, .05, 1.0, .15, .95),
    ('fabric', 'rough_linen', .07, .04, 1.0, .2, .8),
]
ROTATE = {'clay-tile'}  # lay courses along u
MACRO = ('plastered_wall_03', 'concrete', 'Concrete047A')
N = 1024


def get(url):
    return urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'straits-rush-materials/1.0'}), timeout=120).read()


def fetch(src, cache):
    d = os.path.join(cache, src)
    if os.path.exists(os.path.join(d, 'col.jpg')):
        return d
    os.makedirs(d, exist_ok=True)
    if src[0].isupper():
        z = zipfile.ZipFile(io.BytesIO(get(f'https://ambientcg.com/get?file={src}_1K-JPG.zip')))
        names = {'Color': 'col', 'NormalGL': 'nor', 'Roughness': 'rgh', 'AmbientOcclusion': 'ao', 'Displacement': 'dsp'}
        for n in z.namelist():
            k = n.rsplit('_', 1)[-1][:-4]
            if k in names:
                open(os.path.join(d, names[k] + '.jpg'), 'wb').write(z.read(n))
    else:
        f = json.loads(get(f'https://api.polyhaven.com/files/{src}'))
        for k, t in {'Diffuse': 'col', 'nor_gl': 'nor', 'Rough': 'rgh', 'AO': 'ao', 'Displacement': 'dsp'}.items():
            if 'jpg' in f.get(k, {}).get('1k', {}):
                open(os.path.join(d, t + '.jpg'), 'wb').write(get(f[k]['1k']['jpg']['url']))
    return d


def load(d, k, mode='L'):
    p = os.path.join(d, k + '.jpg')
    if not os.path.exists(p):
        return None
    return np.asarray(Image.open(p).convert(mode).resize((N, N), Image.LANCZOS), np.float32) / 255


def blur(a, s, sy=None):
    """Wrapped gaussian blur; s in pixels."""
    fy = np.fft.fftfreq(N)[:, None]; fx = np.fft.rfftfreq(N)[None, :]
    g = np.exp(-2 * np.pi ** 2 * ((fx * s) ** 2 + (fy * (s if sy is None else sy)) ** 2))
    return np.fft.irfft2(np.fft.rfft2(a) * g, s=(N, N)).astype(np.float32)


def z(a):
    return (a - a.mean()) / max(float(a.std()), 1e-4)


def soft(a, k=2.5):
    return z(k * np.tanh(z(a) / k))


lin = lambda c: np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)
lum = lambda c: c[..., 0] * .2126 + c[..., 1] * .7152 + c[..., 2] * .0722


def flatten(a, k):
    return a - k * (blur(a, N / 10) - a.mean())


def process(d, astd, rstd, ngain, cav, flat):
    c = lin(load(d, 'col', 'RGB'))
    L = lum(c)
    ratio = 1 + astd * soft(flatten(L, flat))
    ratio = np.clip(ratio, .3, 1.9); ratio /= ratio.mean()

    r = load(d, 'rgh')
    r = soft(flatten(r, flat)) if r is not None and r.std() > 1e-3 else -soft(L)
    n = load(d, 'nor', 'RGB')
    nx, ny = (n[..., 0] - .5) * 2, (n[..., 1] - .5) * 2
    # Normalise very faint scans so every surface has usable relief.
    g = ngain * float(np.clip(.1 / max(float(nx.std() + ny.std()) / 2, 1e-3), .6, 3))
    nx, ny = np.clip((nx - nx.mean()) * g, -1, 1), np.clip((ny - ny.mean()) * g, -1, 1)
    h = load(d, 'dsp')
    h = soft(flatten(h, .8)) if h is not None and h.std() > 1e-3 else soft(L)
    ao = load(d, 'ao')
    pit = np.maximum(0, -(h - blur(h, 12)))
    if ao is not None:
        pit = pit + np.maximum(0, (blur(ao, 40) - ao)) * 8
    pit = np.clip(pit / max(float(np.percentile(pit, 99)), 1e-3), 0, 1)
    alb = ratio * (1 - cav * .6 * pit); alb /= alb.mean()
    return np.dstack([alb / 2, ny * .5 + .5, .5 + r * rstd * 2 + cav * pit * .3, nx * .5 + .5])


def macro(cache):
    a, b, c = (lum(lin(load(fetch(s, cache), 'col', 'RGB'))) for s in MACRO)
    mott = soft(blur(a, 3) - blur(a, 160))
    streak = soft(blur(b, 2.5, 40) - blur(b, 120, 200))
    broad = soft(blur(c, 14) - blur(c, 200))
    mott2 = soft(blur(np.rot90(c), 2) - blur(np.rot90(c), 90))
    return np.dstack([.5 + .2 * v for v in (mott, streak, broad, mott2)])


def img(a):
    # KTX2 rows run top-down; store bottom-up so +v in the shader is up the image.
    return Image.fromarray((np.clip(a, 0, 1)[::-1] * 255 + .5).astype(np.uint8), 'RGBA')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', required=True); ap.add_argument('--cache', default='/tmp/lm-scans'); ap.add_argument('--sheet')
    ap.add_argument('--only-small', action='store_true', help='write only scans-512.ktx2')
    o = ap.parse_args()
    os.makedirs(o.out, exist_ok=True)
    layers = []
    for s in SCANS:
        l = process(fetch(s[1], o.cache), *s[2:])
        if s[0] in ROTATE:
            l = np.rot90(l).copy(); l[..., 1], l[..., 3] = l[..., 3].copy(), 1 - l[..., 1]
        layers.append(l)
    layers.append(macro(o.cache))
    if o.sheet:
        S = Image.new('RGB', (256 * 6, 256 * ((len(layers) + 5) // 6)))
        for i, l in enumerate(layers):
            v = l[..., :3] if i == len(layers) - 1 else np.dstack([(l[..., 0] - .5) * 3 + .5 + (l[..., 3] - .5)] * 3)
            S.paste(Image.fromarray((np.clip(v, 0, 1) * 255).astype(np.uint8)).resize((256, 256)), (i % 6 * 256, i // 6 * 256))
        S.save(o.sheet)
    with tempfile.TemporaryDirectory() as t:
        files = []
        for i, l in enumerate(layers):
            files.append(os.path.join(t, f'{i:02d}.png')); img(l).save(files[-1])
        enc = lambda name, fs, rdo: subprocess.run(['basisu', '-ktx2', '-tex_array', '-uastc', '-uastc_level', '1', '-uastc_rdo_l', rdo, '-linear', '-mipmap', '-mip_linear',
                        '-quiet', '-output_file', os.path.join(o.out, name), *fs], check=True)
        if not o.only_small:
            enc('scans.ktx2', files, '4.0')
        small = []
        for i, l in enumerate(layers):
            # Box-filter each channel; the macro layer keeps the footprint of its old mip 1.
            h = np.asarray(l, np.float32).reshape(N // 2, 2, N // 2, 2, 4).mean(axis=(1, 3))
            small.append(os.path.join(t, f's{i:02d}.png')); img(h).save(small[-1])
        enc('scans-512.ktx2', small, '4.0')


main()
