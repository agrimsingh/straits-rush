"""Measure the opaque interior of borrowed leaf cells so new leaf shapes can be cut from them.
python3 spans.py <assets/vegetation>  ->  spans.json in the folder above
Each row is [t, left, centre, right] in cell space, where [left, right] is fully opaque.
"""
import json, os, sys
import numpy as np
from PIL import Image
from scipy.ndimage import binary_erosion

A = sys.argv[1]
CELLS = {'hero-c/city': ['alo0', 'paddle0', 'paddle1', 'lime'], 'hero-c/shrubs': ['ti2a']}
out = {}
for atlas, names in CELLS.items():
    man = json.load(open(f'{A}/atlas/{atlas}.json'))
    im = np.asarray(Image.open(f'{A}/atlas/{atlas}.albedo.webp').convert('RGBA')).astype(float) / 255
    H, W = im.shape[:2]
    for n in names:
        u0, v0, u1, v1 = man['cells'][n]['rect']
        c = im[round((1 - v1) * H):round((1 - v0) * H), round(u0 * W):round(u1 * W)][::-1]
        h, w = c.shape[:2]
        m = binary_erosion(c[..., 3] > 0.5, iterations=5)
        lum = c[..., :3].mean(2)
        # The midrib is the brightest column near the middle.
        band = lum[int(h * .5):int(h * .75), int(w * .4):int(w * .6)].mean(0)
        cx = int(w * .4) + int(band.argmax())
        rows = []
        for t in np.linspace(0.04, 0.96, 24):
            y = int(t * (h - 1)); k = max(2, h // 40)
            col = m[max(0, y - k):y + k + 1].all(0)
            if not col[cx]: continue
            l = r = cx
            while l > 0 and col[l - 1]: l -= 1
            while r < w - 1 and col[r + 1]: r += 1
            rows.append([round(float(t), 3), round(l / w, 3), round(cx / w, 3), round(r / w, 3)])
        out[n] = rows
json.dump(out, open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'spans.json'), 'w'), separators=(',', ':'))
for n, r in out.items(): print(n, r[::3])
