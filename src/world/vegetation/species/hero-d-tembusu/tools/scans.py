"""Prepare CC0 scan inputs for the Blender pipeline.
Usage: python scans.py <workdir> <assetdir>
Writes <workdir>/leaflet.png (albedo, neutral grey mean) and leaflet.n.png (normal xy, scattering)
as four 128x256 cells holding the interior of each scanned leaf, plus the tiling bark atlas."""
import json, os, subprocess, sys, zipfile
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

W, OUT = sys.argv[1:3]
C = f'{W}/scans'
os.makedirs(C, exist_ok=True); os.makedirs(OUT, exist_ok=True)
dec = lambda c: np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
enc = lambda c: np.where(c <= 0.0031308, c * 12.92, 1.055 * np.clip(c, 0, 1) ** (1 / 2.4) - 0.055)
LUM = np.array([0.3, 0.6, 0.1], np.float32)
q8 = lambda im, m='RGB': Image.fromarray(np.clip(np.round(im * 255), 0, 255).astype(np.uint8), m)


def get(url, dest=None):
    return subprocess.run(['curl', '-sSfL', '-A', 'hero-d-baker/1.0', url] + (['-o', dest] if dest else []), check=True, capture_output=True).stdout


# ---------------------------------------------------------------- leaflets
S = 'LeafSet022'
if not os.path.isdir(f'{C}/{S}'):
    get(f'https://ambientcg.com/get?file={S}_1K-PNG.zip', f'{C}/{S}.zip')
    zipfile.ZipFile(f'{C}/{S}.zip').extractall(f'{C}/{S}')
rd = lambda k, m='RGB': np.asarray(Image.open(f'{C}/{S}/{S}_1K-PNG_{k}.png').convert(m), np.float32) / 255
col, nrm, op, sc = dec(rd('Color')), rd('NormalGL')[..., :2], rd('Opacity', 'L'), rd('Scattering', 'L')
lab, _ = ndi.label(ndi.binary_opening(op > 0.5, iterations=2))
boxes = [b for b in ndi.find_objects(lab) if (b[0].stop - b[0].start) * (b[1].stop - b[1].start) > 8000]
boxes.sort(key=lambda b: (round(b[0].start / 250), b[1].start))
CW, CH = 128, 256
A = np.zeros((CH, CW * 4, 3), np.float32); N = np.zeros_like(A)
for i, k in enumerate([1, 2, 4, 5]):
    b = boxes[k]
    m = op[b] > 0.9
    wid = m.sum(1); rows = np.nonzero(wid > wid.max() * 0.2)[0]
    c, nn, s = col[b], nrm[b], sc[b]
    # Unwrap each row of the blade to full width, so a modelled leaflet of any outline samples interior texels.
    ys = np.linspace(rows[0] + 6, rows[-1] - 6, CH)
    gx = np.zeros((CH, CW)); gy = np.repeat(ys[:, None], CW, 1)
    for r, y in enumerate(ys):
        xs = np.nonzero(m[int(y)])[0]
        gx[r] = np.linspace(xs[0] + 4, xs[-1] - 4, CW)
    smp = lambda im: ndi.map_coordinates(im, [gy, gx], order=1)
    c = np.stack([smp(c[..., j]) for j in range(3)], -1)
    c = c / c.reshape(-1, 3).mean(0) * 0.25
    lum = c @ LUM
    c = (0.25 * (lum / 0.25) ** 0.8)[..., None] * (1 + (c / np.maximum(lum, 1e-3)[..., None] - 1) * 0.4)
    s = smp(s); s = np.clip(0.6 + (s - s.mean()) / (s.std() + 1e-3) * 0.12, 0.25, 0.95)
    A[:, i * CW:(i + 1) * CW] = enc(c)
    N[:, i * CW:(i + 1) * CW] = np.stack([smp(nn[..., 0]), smp(nn[..., 1]), s], -1)
q8(A).save(f'{W}/leaflet.png'); q8(N).save(f'{W}/leaflet.n.png')

# ---------------------------------------------------------------- bark
T = 1024


def bark(src):
    M, files = {}, None
    for k in ('Diffuse', 'nor_gl', 'Rough', 'AO'):
        p = f'{C}/{src}_{k}.jpg'
        if not os.path.exists(p):
            files = files or json.loads(get(f'https://api.polyhaven.com/files/{src}'))
            get(files[k]['1k']['jpg']['url'], p)
        im = Image.open(p).convert('RGB')
        if im.size[0] < im.size[1]:  # keep the aspect of tall scans by tiling twice across
            im = im.resize((T // 2, T), Image.LANCZOS); a = np.concatenate([np.asarray(im)] * 2, 1)
        else: a = np.asarray(im.resize((T, T), Image.LANCZOS))
        M[k] = a.astype(np.float32) / 255
    return M


def noise(seed, sig):
    n = ndi.gaussian_filter(np.random.default_rng(seed).standard_normal((T, T)), sig, mode='wrap')
    return (n - n.mean()) / n.std()


B1, B2 = bark('jolcham_oak_bark_01'), bark('bark_brown_02')
def prep(M):
    c = dec(M['Diffuse']); l = c @ LUM; rel = l / l.mean()
    rel = rel / ndi.gaussian_filter(rel, 70, mode='wrap') ** 0.7
    ch = c / np.maximum(l[..., None], 1e-4); ch /= ch.reshape(-1, 3).mean(0)
    return rel, ch
r1, c1 = prep(B1); r2, c2 = prep(B2)
# Tembusu bark: grey-brown, cut by deep, long, interlacing fissures between rounded ridges.
mix = np.clip((noise(11, (110, 20)) + noise(12, (10, 4)) * 0.3) * 1.2 + 0.3, 0, 1) * 0.6
yy, xx = np.mgrid[0:T, 0:T].astype(np.float32)
warp = noise(31, (60, 30)) * 14
f1 = noise(32, (70, 9)); f2 = noise(33, (40, 6))
fiss = ndi.map_coordinates(f1 + 0.35 * f2, [yy, xx + warp], order=1, mode='wrap')
groove = np.clip(1 - np.abs(fiss) / 0.45, 0, 1) ** 1.5
groove = ndi.gaussian_filter(groove, 1.5, mode='wrap')
rel = np.clip((r1 * (1 - mix) + r2 * mix) * (1 - 0.4 * groove), 0.3, 2.2)
ch = c1 * (1 - mix[..., None]) + c2 * mix[..., None]
ao = (B1['AO'][..., 0] * (1 - mix) + B2['AO'][..., 0] * mix) * (1 - 0.4 * groove)
TARGET = np.array([0.2, 0.18, 0.165])
c = rel[..., None] ** 0.8 * (1 + (np.clip(ch, .6, 1.6) - 1) * 0.5) * TARGET * (0.65 + 0.35 * ao)[..., None]
c *= np.clip(1 + 0.07 * noise(7, (60, 30)) + 0.04 * noise(8, (16, 8)), 0.8, 1.2)[..., None]
ms = np.clip((noise(1, (80, 12)) * 0.8 + noise(2, (8, 3)) * 0.5 - 1.0) * 1.2, 0, 1)[..., None] * 0.3
c = c * (1 - ms) + np.array([0.08, 0.1, 0.045]) * rel[..., None] * ms
ls = np.clip((noise(3, (40, 20)) * 0.7 + noise(4, (6, 3)) * 0.5 + (rel - 1) * 0.8 - 0.8) * 1.2, 0, 1)[..., None] * 0.2
c = c * (1 - ls) + np.array([0.27, 0.27, 0.25]) * rel[..., None] * ls
c *= TARGET / c.reshape(-1, 3).mean(0)
n = (B1['nor_gl'][..., :2] * (1 - mix[..., None]) + B2['nor_gl'][..., :2] * mix[..., None]) * 2 - 1
hgt = ndi.gaussian_filter(-groove, 3, mode='wrap')
gy_, gx_ = (np.roll(hgt, -1, 0) - np.roll(hgt, 1, 0)), (np.roll(hgt, -1, 1) - np.roll(hgt, 1, 1))
n = n * 1.1 + np.stack([-gx_, gy_], -1) * 2.5
F = np.concatenate([np.clip(n, -0.97, 0.97) * .5 + .5, (ao ** 0.9)[..., None], np.clip(0.8 + 0.2 * B1['Rough'][..., 0] + 0.1 * ms[..., 0], 0, 1)[..., None]], -1)
q8(enc(c)).save(f'{OUT}/bark.albedo.webp', quality=90)
q8(F, 'RGBA').save(f'{OUT}/bark.surface.webp', quality=88, exact=True)
json.dump({'id': 'hero-d-tembusu/bark', 'kind': 'bark', 'size': [T, T], 'roughness': 0.95, 'tiling': True, 'tileM': [1.4, 1.4], 'cells': {}, 'meanAlbedo': list(TARGET)}, open(f'{OUT}/bark.json', 'w'))
print('scans ready')
