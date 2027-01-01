"""Bakes occlusion and grazing-light relief of the hotel's east front from its high-detail geometry.
python3 relief.py DUMP OUT.npz
Two layers in the frame of the east front (s -64..64, y 0..40), 32 px per metre:
front = everything, back = what stands more than 2.2 m behind the facade line.
Channels: R occlusion, G relief under light from below (0.5 neutral), B depth (-14..2 m)."""
import json, sys
import numpy as np
from scipy import ndimage as nd

dump, out = sys.argv[1:3]
names = json.load(open(dump + '.json'))['list']
T = np.fromfile(dump + '.bin', np.float32).reshape(-1, 10)
S0, S1, Y1, RES = -64., 64., 40., 32
W, H = int((S1 - S0) * RES), int(Y1 * RES)
LOOSE = ('bulb', 'cove', 'pendant', 'inLamp', 'red', 'cloth', 'leaf', 'parasol', 'canvas', 'cushion', 'lamp', 'led', 'hedge', 'bloom', 'sprig', 'flag', 'iron', 'steel')
skip = np.array([any(k in n for k in LOOSE) for n in names])
P = T[:, :9].reshape(-1, 3, 3); M = T[:, 9].astype(int)
P = P[~skip[M]]
nrm = np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]); nrm /= np.linalg.norm(nrm, axis=1, keepdims=True) + 1e-9
nrm[nrm[:, 2] < 0] *= -1
X = (P[..., 0] - S0) * RES; Y = (Y1 - P[..., 1]) * RES
D = [np.full((H, W), -14., np.float32) for _ in range(2)]
N = [np.zeros((H, W, 3), np.float32) for _ in range(2)]
x0s = np.maximum(np.floor(X.min(1)).astype(int), 0); x1s = np.minimum(np.ceil(X.max(1)).astype(int), W - 1)
y0s = np.maximum(np.floor(Y.min(1)).astype(int), 0); y1s = np.minimum(np.ceil(Y.max(1)).astype(int), H - 1)
for t in range(len(P)):
    x0, x1, y0, y1 = x0s[t], x1s[t], y0s[t], y1s[t]
    if x1 < x0 or y1 < y0: continue
    x, y = X[t], Y[t]
    den = (y[1] - y[2]) * (x[0] - x[2]) + (x[2] - x[1]) * (y[0] - y[2])
    if abs(den) < 1e-6: continue
    gx = np.arange(x0, x1 + 1, dtype=np.float32)[None] + .5; gy = np.arange(y0, y1 + 1, dtype=np.float32)[:, None] + .5
    a = ((y[1] - y[2]) * (gx - x[2]) + (x[2] - x[1]) * (gy - y[2])) / den
    b = ((y[2] - y[0]) * (gx - x[2]) + (x[0] - x[2]) * (gy - y[2])) / den
    c = 1 - a - b
    z = a * P[t, 0, 2] + b * P[t, 1, 2] + c * P[t, 2, 2]
    ins = (a >= -.02) & (b >= -.02) & (c >= -.02)
    for L in (0, 1):
        sub = D[L][y0:y1 + 1, x0:x1 + 1]
        m = ins & (z > sub)
        if L: m &= z < -2.2
        if m.any(): sub[m] = z[m]; N[L][y0:y1 + 1, x0:x1 + 1][m] = nrm[t]

def shift(a, dy, dx):
    p = max(abs(dy), abs(dx)); q = np.pad(a, p, mode='edge')
    return q[p + dy:p + dy + a.shape[0], p + dx:p + dx + a.shape[1]]

def bake(d, n):
    empty = d <= -13.9
    # Fill holes with the nearest surface so that they cast no occlusion.
    idx = nd.distance_transform_edt(empty, return_distances=False, return_indices=True)
    d = d[idx[0], idx[1]]; n = n[idx[0], idx[1]]
    # Occlusion over a range of radii; deep steps count only so far.
    occ = np.zeros_like(d)
    for i in range(16):
        ang = i / 16 * 2 * np.pi; best = np.zeros_like(d)
        for rad in (2, 4, 7, 11, 16, 24, 36):
            rise = np.minimum(shift(d, int(round(np.sin(ang) * rad)), int(round(np.cos(ang) * rad))) - d, 1.5)
            best = np.maximum(best, rise / (rad / RES))
        occ += best / np.sqrt(1 + best ** 2)
    ao = 1 - occ / 16
    # Shadows cast upward by light grazing from below and a little to one side.
    sh = np.zeros_like(d)
    for k, (sx, slope) in enumerate(((0.0, .9), (.25, 1.3), (-.2, 1.8), (.1, .6))):
        s = np.zeros_like(d)
        for rad in (2, 3, 5, 7, 10, 14, 19, 25, 32):
            rise = shift(d, rad, int(round(sx * rad))) - d
            rise = np.where(rise > 2.5, 0, rise)
            s = np.maximum(s, np.clip((rise - slope * rad / RES) / .08, 0, 1) * (1 - rad / 48))
        sh += s / 4
    # Facing: undersides and one flank catch the light.
    lam = np.clip(-n[..., 1] * .8 + n[..., 0] * .35 + n[..., 2] * .55, 0, 1.2)
    rel = .5 + (lam - .55) * .55 - sh * .45
    ao[empty] = 1; rel[empty] = .5
    return np.stack([ao, np.clip(rel, 0, 1), np.clip((d + 14) / 16, 0, 1)], -1)

np.savez(out, front=bake(D[0], N[0]).astype(np.float16), back=bake(D[1], N[1]).astype(np.float16))
print('wrote', out)
