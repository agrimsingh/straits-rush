"""Tileable hero bark from CC0 Poly Haven scans, with moderate relief and matte roughness.
Usage: python bark.py <cachedir> <assetdir>"""
import json, os, subprocess, sys
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

cache, out = sys.argv[1:3]
os.makedirs(cache, exist_ok=True); os.makedirs(out, exist_ok=True)
# species: (scan, mean linear albedo, contrast, normal gain, moss, lichen, grey patches)
BARK = {'bark': ('bark_willow_02', (0.135, 0.12, 0.095), 1.4, 1.7, 0.35, 0.5, 0.3),
        'bark-flame': ('japanese_camphor_bark', (0.17, 0.16, 0.145), 1.2, 1.3, 0.15, 0.8, 0.6)}
S = 1024
dec = lambda c: np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
enc = lambda c: np.where(c <= 0.0031308, c * 12.92, 1.055 * np.clip(c, 0, 1) ** (1 / 2.4) - 0.055)


def get(url, dest=None):
    return subprocess.run(['curl', '-sfL', '-A', 'hero-baker/1.0', url] + (['-o', dest] if dest else []), check=True, capture_output=True).stdout


def noise(seed, sig):
    n = ndi.gaussian_filter(np.random.default_rng(seed).standard_normal((S, S)), sig, mode='wrap')
    return (n - n.mean()) / n.std()


for sp, (src, target, con, ng, moss, lich, grey) in BARK.items():
    M, files = {}, None
    for k, n in {'Diffuse': 'diff', 'nor_gl': 'nor', 'Rough': 'rough', 'AO': 'ao', 'Displacement': 'disp'}.items():
        p = f'{cache}/{src}_{n}.jpg'
        if not os.path.exists(p):
            files = files or json.loads(get(f'https://api.polyhaven.com/files/{src}'))
            get(files[k]['1k']['jpg']['url'], p)
        M[n] = np.asarray(Image.open(p).convert('RGB').resize((S, S), Image.LANCZOS), np.float32) / 255
    col = dec(M['diff'])
    lum = col @ np.array([.3, .6, .1], np.float32)
    rel = lum / lum.mean()
    rel = rel / ndi.gaussian_filter(rel, 60, mode='wrap') ** 0.7
    ao = M['ao'][..., 0]
    # Deepen the furrows from the height map.
    hgt = M['disp'][..., 0]
    cav = hgt - ndi.gaussian_filter(hgt, 12, mode='wrap')
    cav = cav / (cav.std() + 1e-6)
    ao = np.clip(ao * np.clip(0.85 + 0.25 * cav, 0.35, 1.1), 0, 1)
    chroma = col / np.maximum(lum[..., None], 1e-4); chroma /= chroma.reshape(-1, 3).mean(0)
    T = np.array(target)
    c = np.clip(rel, 0.25, 2.6)[..., None] ** con * (1 + (np.clip(chroma, .6, 1.6) - 1) * 0.7) * T * (0.35 + 0.65 * ao)[..., None]
    gs = np.clip((noise(5, (40, 22)) * 0.8 + noise(6, 6) * 0.5 - 0.4) * 1.5, 0, 1)[..., None] * grey
    c = c * (1 - gs) + np.array([0.2, 0.2, 0.19]) * (np.clip(rel, 0.4, 1.8) * ao)[..., None] * gs
    # Vertical moss streaks and pale lichen flecks.
    ms = np.clip((noise(1, (60, 14)) * 0.8 + noise(2, 4) * 0.5 - 0.5) * 1.2, 0, 1)[..., None] * moss
    c = c * (1 - ms) + np.array([0.07, 0.085, 0.04]) * rel[..., None] * ms
    ls = np.clip((noise(3, 14) * 0.7 + noise(4, 2.5) * 0.6 - 0.8) * 2, 0, 1)[..., None] * lich * np.clip(cav[..., None] + 1, 0, 1)
    c = c * (1 - ls) + np.array([0.24, 0.26, 0.21]) * np.clip(0.8 + 0.2 * cav, 0.5, 1.2)[..., None] * ls
    c *= T / c.reshape(-1, 3).mean(0)
    A = np.concatenate([enc(c), np.ones((S, S, 1))], -1)
    F = np.concatenate([np.clip((M['nor'][..., :2] * 2 - 1) * ng, -0.97, 0.97) * .5 + .5, ao[..., None], np.clip(0.8 + 0.18 * M['rough'][..., 0] + 0.05 * (ms + ls)[..., 0] + 0.03 * noise(7, 20), 0.75, 1)[..., None]], -1)
    q = lambda im: Image.fromarray(np.clip(np.round(im * 255), 0, 255).astype(np.uint8), 'RGBA')
    q(A).convert('RGB').save(f'{out}/{sp}.albedo.webp', quality=88)
    q(F).save(f'{out}/{sp}.surface.webp', quality=85, exact=True)
    json.dump({'id': f'hero-a/{sp}', 'kind': 'bark', 'size': [S, S], 'roughness': 0.95, 'tiling': True, 'tileM': [2, 2], 'cells': {}, 'meanAlbedo': list(target)}, open(f'{out}/{sp}.json', 'w'))
