"""Denoise and pack the bake. python pack.py EXPORT_DIR BAKE_DIR OUT_DIR
Writes light.bin, probe.bin, kart.png and meta.json."""
import json, sys
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, median_filter

E, D, O = sys.argv[1:4]
J = json.load(open(f'{E}/scene.json'))
L = np.load(f'{D}/light.npy'); m = L[:, 16:112].mean()
out = np.ones(L.shape[:2] + (4,), np.float32)
for a, b, sg in ((0, 128, (2.5, 1.5)), (128, 176, (2, 1)), (176, 224, (2, 1)), (224, 240, (3, 1.5)), (240, 256, (3, 1.5))):
    q = median_filter(L[:, a:b] / m, (3, 3, 1))
    out[:, a:b, :3] = gaussian_filter(q, (*sg, 0), mode='nearest')
out.astype(np.float16).tofile(f'{O}/light.bin')
p = np.load(f'{D}/probe.npy') / m  # h, s, face, d, 3
p = gaussian_filter(np.minimum(p, 4), (.5, 1.2, 0, .5, 0), mode='nearest')
# 3D texture: x = d, y = s, z = face * 6 + h
NH, NS, _, ND, _ = p.shape
v = np.ones((6, NH, NS, ND, 4), np.float32); v[..., :3] = p.transpose(2, 0, 1, 3, 4)
v.astype(np.float16).tofile(f'{O}/probe.bin')

# Kart occlusion: the traced core, rounded off, with a short soft tail and a touch under each tyre.
k = np.load(f'{D}/kart.npy'); N = k.shape[1]
g = (np.arange(N) + .5) / N * 6 - 3
Z, X = np.meshgrid(g, g, indexing='ij')
K = np.fromfile(f'{E}/kart.bin', np.float32).reshape(-1, 3)
low = K[(K[:, 1] < .08) & (np.abs(K[:, 0]) > .3)]
wx, wz = (np.abs(low[:, 0]).mean(), np.abs(low[:, 2]).mean()) if len(low) > 20 else (.62, .62)
touch = np.exp(-((np.maximum(np.abs(np.abs(X) - wx) - .08, 0) / .16) ** 2 + (np.maximum(np.abs(np.abs(Z) - wz) - .1, 0) / .2) ** 2))
oval = np.exp(-((X / .85) ** 4 + (Z / 1.15) ** 4))
occ = []
for i in k:
    t = gaussian_filter(1 - np.clip(i, 0, 1), 3.0)
    core = np.clip((t - .3) / .4, 0, 1)
    core = gaussian_filter(core * core * (3 - 2 * core), 2.5)
    tail = np.clip((gaussian_filter(t, 5) - .15) / .7, 0, 1) * .45
    o = np.maximum(core * (.7 + .3 * oval), tail)
    o = 1 - (1 - o) * (1 - .6 * touch)
    occ.append(o)
r = np.abs(g) / 3; edge = np.clip((1 - np.maximum(r[:, None], r[None])) / .4, 0, 1)
occ = np.stack(occ, -1) * edge[..., None]
Image.fromarray((occ * 255 + .5).astype(np.uint8)).save(f'{O}/kart.png')
half = J.get('paint', [0, 0, 10.0])[2]
json.dump({'light': [L.shape[1], L.shape[0]], 'probe': [ND, NS, NH], 'half': half, 'reach': J.get('reach', 30)}, open(f'{O}/meta.json', 'w'))
print('road across', out[:, :128:8, 1].mean(0).round(2), 'walls', out[:, 230, 1].mean(), out[:, 246, 1].mean())
