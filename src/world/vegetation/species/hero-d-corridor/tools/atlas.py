"""Turn the Cycles passes into the foliage atlas.  python atlas.py <workdir> <assetdir>"""
import json, sys
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

W, OUT = sys.argv[1:3]
D = f'{W}/bake'
meta = json.load(open(f'{D}/cells.json')); U = meta['cell']; S = U * meta['grid']
rd = lambda n: np.load(f'{D}/{n}.npy').astype(np.float32)[::-1]
alb, nor, ao, tr = rd('albedo'), rd('normal'), rd('ao'), rd('trans')
a = alb[..., 3]; inv = 1 / np.maximum(a, 1e-3)[..., None]
col, nor, ao, tr = alb[..., :3] * inv, nor[..., :2] * inv * 2 - 1, ao[..., :3] * inv, tr[..., 0] * inv[..., 0]
enc = lambda c: np.where(c <= 0.0031308, c * 12.92, 1.055 * np.clip(c, 0, 1) ** (1 / 2.4) - 0.055)
# Mean linear albedo of all leaf texels. Hero atlases bypass the runtime grade, so this is final.
# Hopea is a dark, slightly muted green; Sterculia a little fresher.
TARGETS = {'hopea': np.array([0.064, 0.1, 0.04]), 'sterculia': np.array([0.066, 0.106, 0.037])}
LUM = np.array([0.2126, 0.7152, 0.0722])
crng = np.random.default_rng(5)


def fill(img, w):
    idx = ndi.distance_transform_edt(w < 0.5, return_distances=False, return_indices=True)
    near = img[idx[0], idx[1]]
    Wd = ndi.gaussian_filter(w, 10)
    blur = np.stack([ndi.gaussian_filter(img[..., i] * w, 10) for i in range(img.shape[2])], -1) / np.maximum(Wd, 1e-4)[..., None]
    mean = (img * w[..., None]).sum((0, 1)) / max(w.sum(), 1)
    k = np.clip(Wd * 5, 0, 1)[..., None]
    far = blur * k + mean * (1 - k)
    dist = np.clip(ndi.distance_transform_edt(w < 0.5) / 6, 0, 1)[..., None]
    return near * (1 - dist) + far * dist


A = np.zeros((S, S, 4), np.float32); F = np.zeros_like(A)
cells, mods, tot, tw = {}, [], np.zeros(3), 0
masks = []
for c in meta['cells']:
    C = U * c['span']
    x, y = c['slot'][0] * U, S - (c['slot'][1] + c['span']) * U
    sl = (slice(y, y + C), slice(x, x + C))
    cov = a[sl]; m = cov > 0.5
    o = ao[sl]; z = o[..., 2]
    lo, hi = np.percentile(z[m], [3, 97])
    vis = (0.35 + 0.65 * o[..., 0]) * (0.5 + 0.5 * o[..., 1]) * (0.7 + 0.3 * np.clip((z - lo) / (hi - lo + 1e-4), 0, 1))
    rel = vis / vis[m].mean()
    n = nor[sl]; nz = np.sqrt(np.clip(1 - (n ** 2).sum(-1), 0, 1))
    cc = col[sl] * np.clip(rel ** 1.3 * (0.7 + 0.45 * nz), 0.35, 2.0)[..., None]
    # Local contrast keeps single leaves apart once mips average them.
    w = m.astype(np.float32); l = cc @ LUM; sig = 5 * c['span']
    soft = ndi.gaussian_filter(l * w, sig) / np.maximum(ndi.gaussian_filter(w, sig), 1e-3)
    cc = cc * np.clip((l / np.maximum(soft, 1e-4)) ** 0.5, 0.65, 1.45)[..., None]
    if c['cls'] in ('mid', 'far', 'vfar'):
        # Clumps seen from the road: widen the range between lit tips and shaded core at the scale of
        # whole shoots, which survives the lower mips and the runtime's compressed highlights.
        l = cc @ LUM; mean_l = l[m].mean()
        for sg, amt in ((C / 40, 0.5), (C / 90, 0.4)):
            soft = ndi.gaussian_filter(l * w, sg) / np.maximum(ndi.gaussian_filter(w, sg), 1e-3)
            cc = cc * np.clip((l / np.maximum(soft, 1e-4)) ** amt, 0.5, 1.8)[..., None]; l = cc @ LUM
        cc = cc * np.clip((l / mean_l) ** 0.15, 0.6, 1.5)[..., None]
    green = m & (tr[sl] > 0.3)
    gain = TARGETS[c['sp']] / cc[green].mean(0)
    # Keep some difference between clusters of the same class.
    if c['cls'] in ('fine', 'fineside', 'mid', 'far', 'vfar'):
        k, h = crng.normal(1, 0.04), crng.normal(0, 0.02)
        gain = gain * [k * (1 + h), k, k * (1 - h)]
    cc = cc * gain
    tot += cc[green].sum(0); tw += green.sum()
    micro = np.clip(0.8 * rel, 0.25, 1); t = np.clip(tr[sl] * 1.1 * np.clip(rel, 0.5, 1.3), 0.05, 1)
    st = fill(np.concatenate([cc, n, micro[..., None], t[..., None]], -1), w)
    A[sl] = np.concatenate([enc(st[..., :3]), np.clip(cov * 1.15, 0, 1)[..., None]], -1)
    F[sl] = np.concatenate([st[..., 3:5] * .5 + .5, st[..., 5:]], -1)
    # Tight trapezoid around the content (bottom-up cell coordinates).
    mb = (cov > 0.4)[::-1]
    rows = np.nonzero(mb.sum(1) > 0)[0]; r0, r1 = rows[0], rows[-1] + 1
    def span(i, j):
        k = np.nonzero(mb[i:j].any(0))[0]; return k[0], k[-1] + 1
    rm = (r0 + r1) // 2; q = (r1 - r0) // 4
    b0, b1 = span(r0, rm), span(rm, r1); e0, e1 = span(r0, r0 + q), span(r1 - q, r1)
    # Expand the end spans until the trapezoid holds every texel, stalks included.
    rr_, cc_ = np.nonzero(mb); tt = (rr_ + 0.5 - r0) / (r1 - r0)
    def fit(e, b):
        return [b[0] + (e[0] - b[0]) * 0.5, b[1] - (b[1] - e[1]) * 0.5]
    f0, f1 = fit(e0, b0), fit(e1, b1)
    for side_, sg in ((0, 1), (1, -1)):
        need = (cc_ + (0 if sg > 0 else 1)) * sg - (f0[side_] * (1 - tt) + f1[side_] * tt) * sg
        push = max(0.0, -need.min())
        f0[side_] -= sg * push; f1[side_] -= sg * push
    f0, f1 = [[max(0, f[0] - 3), min(C, f[1] + 3)] for f in (f0, f1)]
    quad = [[f0[0] / C, r0 / C], [f0[1] / C, r0 / C], [f1[1] / C, r1 / C], [f1[0] / C, r1 / C]]
    rect = [x / S, 1 - (y + C) / S, (x + C) / S, 1 - y / S]
    cells[c['id']] = {'rect': rect, 'pivot': [0.5, 0.5], 'sizeM': [round(s, 3) for s in c['sizeM']], 'outline': [[round(u, 3), round(v, 3)] for u, v in quad]}
    area = float(m.sum() / C / C * c['sizeM'][0] * c['sizeM'][1])
    mods.append({**c, 'rect': rect, 'quad': quad, 'opaque': area})
    masks.append(mb.reshape(32, C // 32, 32, C // 32).mean((1, 3)))
    if c['id'].endswith('0') and not c['id'].endswith('10'): print(c['id'], np.round(c['sizeM'], 2), 'cover', round(m.mean(), 2), 'm2', round(area, 3))
q8 = lambda im: Image.fromarray(np.clip(np.round(im * 255), 0, 255).astype(np.uint8), 'RGBA')
q8(A).save(f'{OUT}/leaves.albedo.webp', quality=90, exact=True, method=4, alpha_quality=100)
q8(F.reshape(S // 2, 2, S // 2, 2, 4).mean((1, 3))).save(f'{OUT}/leaves.surface.webp', quality=88, exact=True, method=4, alpha_quality=80)
json.dump({'id': 'hero-d-corridor/leaves', 'kind': 'foliage', 'size': [S, S], 'roughness': 0.68, 'cells': cells,
           'meanAlbedo': [round(float(t), 4) for t in tot / tw], 'hero': {'fill': 2.0, 'translucency': 1.5, 'specular': 0.7, 'wrap': 1.1, 'normal': 1.3, 'contact': 1.0}}, open(f'{OUT}/leaves.json', 'w'))
json.dump(mods, open(f'{D}/mods.json', 'w'))
np.save(f'{D}/masks.npy', np.array(masks, np.float32))
Image.fromarray(((A[..., :3] * 1.5 * A[..., 3:] + 0.75 * (1 - A[..., 3:])).clip(0, 1) * 255).astype(np.uint8)).save(f'{D}/prev.jpg', quality=88)
