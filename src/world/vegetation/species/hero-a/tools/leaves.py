"""Cut individual leaves out of CC0 ambientCG leaf scans and pack them into a uniform sheet.
Usage: python leaves.py <cachedir> <outdir>
Each leaf fills one 128x256 cell with its base at the bottom. Writes <set>.png (albedo+alpha),
<set>.n.png (normal xy, translucency) and <set>.json (aspect of each leaf)."""
import json, os, subprocess, sys, zipfile
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

# set: indices (reading order) of the clean leaves to keep
SETS = {'LeafSet004': [0, 1, 2, 5], 'LeafSet022': [1, 2, 4, 5]}
CW, CH = 128, 256
cache, out = sys.argv[1:3]
os.makedirs(cache, exist_ok=True); os.makedirs(out, exist_ok=True)

dec = lambda c: np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
enc = lambda c: np.where(c <= 0.0031308, c * 12.92, 1.055 * np.clip(c, 0, 1) ** (1 / 2.4) - 0.055)

for s, keep in SETS.items():
    d = f'{cache}/{s}'
    if not os.path.isdir(d):
        z = f'{cache}/{s}.zip'
        subprocess.run(['curl', '-sfL', '-o', z, f'https://ambientcg.com/get?file={s}_1K-PNG.zip'], check=True)
        zipfile.ZipFile(z).extractall(d)
    rd = lambda k, m='RGB': np.asarray(Image.open(f'{d}/{s}_1K-PNG_{k}.png').convert(m), np.float32) / 255
    col, nrm, op = rd('Color'), rd('NormalGL'), rd('Opacity', 'L')
    lab, n = ndi.label(ndi.binary_opening(op > 0.5, iterations=2))
    boxes = [b for b in ndi.find_objects(lab) if (b[0].stop - b[0].start) * (b[1].stop - b[1].start) > 8000]
    boxes.sort(key=lambda b: (round(b[0].start / 250), b[1].start))
    A = np.zeros((CH, CW * len(keep), 4), np.float32); N = np.zeros((CH, CW * len(keep), 3), np.float32)
    aspect = []
    for i, k in enumerate(keep):
        b = boxes[k]
        o = op[b].copy()
        # Drop the bare petiole: cut where the blade narrows.
        wid = (o > 0.5).sum(1)
        rows = np.nonzero(wid > wid.max() * 0.18)[0]
        cols = np.nonzero((o[rows[0]:rows[-1]] > 0.5).any(0))[0]
        sl = (slice(rows[0], rows[-1] + 1), slice(cols[0], cols[-1] + 1))
        c, nn, o = dec(col[b][sl]), nrm[b][sl][..., :2], o[sl]
        aspect.append(round(o.shape[1] / o.shape[0], 3))
        m = o > 0.9
        idx = ndi.distance_transform_edt(~m, return_distances=False, return_indices=True)
        c = c[idx[0], idx[1]]; nn = nn[idx[0], idx[1]]
        # Normalise each leaf to a common mean so the baker controls tone.
        c = c / c[m].mean(0) * 0.25
        lum = c @ np.array([0.3, 0.6, 0.1], np.float32)
        # Keep the photographed grain but tame vein contrast and colour casts.
        c = (0.25 * (lum / 0.25) ** 0.7)[..., None] * (1 + (c / np.maximum(lum, 1e-3)[..., None] - 1) * 0.35)
        tr = np.clip(0.55 + (lum - 0.25) * 1.5, 0.2, 1)
        rs = lambda x: np.stack([np.asarray(Image.fromarray(x[..., j].astype(np.float32)).resize((CW, CH), Image.LANCZOS)) for j in range(x.shape[2])], -1)
        A[:, i * CW:(i + 1) * CW] = np.concatenate([enc(rs(c)), np.clip(rs(o[..., None]), 0, 1)], -1)
        N[:, i * CW:(i + 1) * CW] = np.concatenate([rs(nn), rs(tr[..., None])], -1)
    Image.fromarray((np.clip(A, 0, 1) * 255).astype(np.uint8), 'RGBA').save(f'{out}/{s}.png')
    Image.fromarray((np.clip(N, 0, 1) * 255).astype(np.uint8), 'RGB').save(f'{out}/{s}.n.png')
    json.dump(aspect, open(f'{out}/{s}.json', 'w'))
    print(s, len(boxes), aspect)
