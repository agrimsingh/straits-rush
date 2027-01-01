"""Convert CC0 Poly Haven bark scans into tileable bark atlases.
Usage: python pack_bark.py <cachedir> <assetdir> <manifest.json>"""
import json, os, subprocess, sys
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

cache, out, gen = sys.argv[1:4]
os.makedirs(cache, exist_ok=True)
os.makedirs(out, exist_ok=True)

# id: (source, tile metres, mean linear albedo, contrast, normal gain, lichen amount)
BARKS = {
    'bark': ('jolcham_oak_bark_01', (1.2, 2.4), (0.11, 0.096, 0.082), 1.3, 1.5, 0.16),
}


def get(url, dest=None):
    cmd = ['curl', '-sfL', '-A', 'canopy-baker/1.0', url] + (['-o', dest] if dest else [])
    return subprocess.run(cmd, check=True, capture_output=True).stdout


def maps(src):
    names = {'Diffuse': 'diff', 'nor_gl': 'nor', 'Rough': 'rough', 'AO': 'ao'}
    files = None
    res = {}
    for k, n in names.items():
        p = f'{cache}/{src}_{n}.jpg'
        if not os.path.exists(p):
            files = files or json.loads(get(f'https://api.polyhaven.com/files/{src}'))
            get(files[k]['1k']['jpg']['url'], p)
        res[n] = np.asarray(Image.open(p).convert('RGB').resize((512, 1024), Image.LANCZOS), np.float32) / 255
    return res


def noise(shape, seed, sigma):
    n = ndi.gaussian_filter(np.random.default_rng(seed).standard_normal(shape), sigma, mode='wrap')
    return (n - n.mean()) / n.std()


dec = lambda c: np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
enc = lambda c: np.where(c <= 0.0031308, c * 12.92, 1.055 * np.clip(c, 0, 1) ** (1 / 2.4) - 0.055)
manifests = json.load(open(gen)) if os.path.exists(gen) else {}
for name, (src, tile, target, contrast, ngain, lichen) in BARKS.items():
    m = maps(src)
    col = dec(m['diff'])
    SH = col.shape[:2]
    lum = col @ np.array([0.3, 0.6, 0.1], np.float32)
    rel = lum / lum.mean()
    low = ndi.gaussian_filter(rel, 60, mode='wrap')
    rel = rel / low ** 0.6  # even out large blotches that reveal tiling
    chroma = col / np.maximum(lum[..., None], 1e-4)
    chroma /= chroma.reshape(-1, 3).mean(0)
    colr = np.clip(rel, 0.1, 3)[..., None] ** contrast * (1 + (np.clip(chroma, 0.5, 2) - 1) * 0.6) * np.array(target)
    # Patchy grey-green lichen and algae typical of humid trunks.
    n = noise(SH, 3, 20) * 0.7 + noise(SH, 4, 4) * 0.5
    mask = np.clip((n - 0.6) * 1.5, 0, 1)[..., None] * lichen * 3 * np.clip(rel, 0, 1.5)[..., None]
    colr = colr * (1 - mask) + np.array([0.15, 0.165, 0.13]) * rel[..., None] * mask
    moss = np.clip((noise(SH, 9, (25, 7)) - 1.0) * 1.2, 0, 1)[..., None] * 0.35
    colr = colr * (1 - moss) + np.array([0.05, 0.075, 0.03]) * rel[..., None] * moss
    S = np.empty((*SH, 4), np.float32)
    nv = np.clip((m['nor'][..., :2] * 2 - 1) * ngain, -1, 1)
    S[..., :2] = nv * 0.5 + 0.5
    S[..., 2] = m['ao'][..., 0]
    S[..., 3] = np.clip(0.6 + 0.4 * m['rough'][..., 0], 0.05, 1)
    A = np.concatenate([enc(colr), np.ones((*SH, 1))], -1)
    q = lambda im: Image.fromarray(np.clip(np.round(im * 255), 0, 255).astype(np.uint8), 'RGBA')
    q(A).save(f'{out}/{name}.albedo.webp', quality=90)
    q(S).save(f'{out}/{name}.surface.webp', quality=88, exact=True)
    man = {'id': f'canopy/{name}', 'kind': 'bark', 'size': [SH[1], SH[0]], 'roughness': 0.9, 'tiling': True, 'tileM': list(tile),
           'cells': {}, 'meanAlbedo': [round(float(v), 4) for v in colr.reshape(-1, 3).mean(0)]}
    json.dump(man, open(f'{out}/{name}.json', 'w'))
    manifests[man['id']] = man
    print(name, man['meanAlbedo'])
json.dump(manifests, open(gen, 'w'), separators=(',', ':'))
