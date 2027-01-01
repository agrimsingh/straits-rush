"""Fetch the CC0 scans and prepare them: a normalised leaflet sheet and a tiling bark atlas.
Usage: python sources.py <cachedir> <assetdir>"""
import io, json, os, subprocess, sys, zipfile
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

cache, out = sys.argv[1:3]
os.makedirs(cache, exist_ok=True); os.makedirs(out, exist_ok=True)
LEAF, BARK = 'LeafSet022', 'bark_willow_02'


def get(url):
    return subprocess.run(['curl', '-sfL', '-A', 'hero-tree-baker/1.0', url], check=True, capture_output=True).stdout


def cached(name, fetch):
    p = f'{cache}/{name}'
    if not os.path.exists(p):
        open(p, 'wb').write(fetch())
    return p


dec = lambda c: np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
enc = lambda c: np.where(c <= 0.0031308, c * 12.92, 1.055 * np.clip(c, 0, 1) ** (1 / 2.4) - 0.055)
q = lambda im: Image.fromarray(np.clip(np.round(im * 255), 0, 255).astype(np.uint8))
LUM = np.array([0.3, 0.6, 0.1], np.float32)

# ---- leaflets: six 128x256 tiles, tip up. Colour is stored relative to the mean so the baker tints it.
z = zipfile.ZipFile(cached('leaf.zip', lambda: get(f'https://ambientcg.com/get?file={LEAF}_1K-PNG.zip')))
rd = lambda k, mode='RGB': np.asarray(Image.open(io.BytesIO(z.read(f'{LEAF}_1K-PNG_{k}.png'))).convert(mode), np.float32) / 255
col, op, nor = dec(rd('Color')), rd('Opacity', 'L'), rd('NormalGL')
lab, n = ndi.label(op > 0.5)
boxes = sorted((s for s in ndi.find_objects(lab) if (s[0].stop - s[0].start) > 100), key=lambda s: (s[0].start // 400, s[1].start))
# Cleanest leaves first; the damaged ones go last.
order = [1, 2, 4, 5, 0, 3]
A = np.zeros((256, 768, 4), np.float32); N = np.zeros((256, 768, 3), np.float32)
for i, k in enumerate(order):
    ys, xs = boxes[k]
    y1 = ys.start + int((ys.stop - ys.start) * 0.93)  # drop the long petiole
    sl = (slice(ys.start, y1), xs)
    fit = lambda im: np.stack([np.asarray(Image.fromarray(im[..., c].astype(np.float32)).resize((120, 248), Image.LANCZOS)) for c in range(im.shape[2])], -1)
    c, a, nn = fit(col[sl]), np.clip(fit(op[sl][..., None])[..., 0], 0, 1), fit(nor[sl])
    m = a > 0.5
    mean = c[m].mean(0)
    rel = c / mean
    lum = (rel @ LUM)[..., None]
    rel = lum ** 1.3 * (1 + (np.clip(rel / np.maximum(lum, 0.05), 0.5, 2) - 1) * 0.6)
    idx = ndi.distance_transform_edt(~m, return_distances=False, return_indices=True)
    rel, nn = rel[idx[0], idx[1]], nn[idx[0], idx[1]]
    A[4:252, i * 128 + 4:i * 128 + 124, :3] = enc(rel * 0.2)
    A[4:252, i * 128 + 4:i * 128 + 124, 3] = a
    N[:, i * 128:i * 128 + 128] = [0.5, 0.5, 1]
    N[4:252, i * 128 + 4:i * 128 + 124] = nn
q(A).save(f'{cache}/leaf-a.png'); q(N).save(f'{cache}/leaf-n.png')

# ---- bark
files = None
def bmap(k):
    def f():
        global files
        files = files or json.loads(get(f'https://api.polyhaven.com/files/{BARK}'))
        return get(files[k]['1k']['jpg']['url'])
    return np.asarray(Image.open(cached(f'{BARK}-{k}.jpg', f)).convert('RGB').resize((1024, 1024), Image.LANCZOS), np.float32) / 255

c = dec(bmap('Diffuse'))
lum = c @ LUM
ao, disp = bmap('AO')[..., 0], bmap('Displacement')[..., 0]
# Deep furrows: contrast from both the scan's colour and its height, sharpened.
rel = lum / ndi.gaussian_filter(lum, 80, mode='wrap')
rel = rel + 0.6 * (rel - ndi.gaussian_filter(rel, 3, mode='wrap'))
hgt = (disp - np.percentile(disp, 5)) / (np.percentile(disp, 95) - np.percentile(disp, 5))
hgt = np.clip(hgt, 0, 1)
cav = np.clip(1 + 1.8 * (hgt - ndi.gaussian_filter(hgt, 14, mode='wrap')), 0.6, 1.4)
val = np.clip(rel, 0.2, 2.6) ** 0.95 * cav * (0.6 + 0.4 * ao)
chroma = np.clip((c / np.maximum(lum[..., None], 1e-4)) / (c.reshape(-1, 3).mean(0) / lum.mean()), 0.6, 1.6)
colr = val[..., None] * (1 + (chroma - 1) * 0.5) * np.array([0.12, 0.105, 0.09])
# Subtle pale grey and lichen patches on the ridges.
rng = np.random.default_rng(7)
def blot(sig, cover):
    n = ndi.gaussian_filter(rng.standard_normal((1024, 1024)), sig, mode='wrap') + 0.25 * sig / 6 * ndi.gaussian_filter(rng.standard_normal((1024, 1024)), 5, mode='wrap')
    t = np.percentile(n, 100 - cover)
    return np.clip((n - t) / (n.std() * 0.5), 0, 1) * np.clip(hgt * 1.6, 0, 1)
grey, lich = blot(40, 30)[..., None] * 0.55, blot(14, 12)[..., None] * 0.5
colr = colr * (1 - grey) + grey * val[..., None] * np.array([0.17, 0.165, 0.155])
colr = colr * (1 - lich) + lich * val[..., None] * np.array([0.15, 0.165, 0.12])
colr *= 0.105 / (colr @ LUM).mean()
S = np.zeros((1024, 1024, 4), np.float32)
S[..., :2] = np.clip((bmap('nor_gl')[..., :2] - 0.5) * 1.4 + 0.5, 0, 1)
S[..., 2] = np.clip(0.25 + 0.75 * ao * (0.6 + 0.4 * hgt), 0, 1)
S[..., 3] = 0.75 + 0.25 * bmap('Rough')[..., 0]
q(enc(colr)).save(f'{out}/bark.albedo.webp', quality=90)
q(S.reshape(512, 2, 512, 2, 4).mean((1, 3))).save(f'{out}/bark.surface.webp', quality=85, exact=True)
json.dump({'id': 'hero-b/bark', 'kind': 'bark', 'size': [1024, 1024], 'roughness': 0.9, 'tiling': True, 'tileM': [1.3, 1.3], 'cells': {},
           'meanAlbedo': [round(float(v), 4) for v in colr.reshape(-1, 3).mean(0)]}, open(f'{out}/bark.json', 'w'))
