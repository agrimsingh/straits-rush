"""Pack baked module G-buffers into a hero foliage atlas.
Usage: python pack.py <bakedir> <assetdir>"""
import json, os, sys
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

SIZE = 2048
# Mean linear albedo, close to the (0.05, 0.07, 0.035) the hero runtime is tuned for.
TARGET = {'angsana': [0.058, 0.080, 0.036], 'rain': [0.055, 0.078, 0.035], 'flame': [0.062, 0.082, 0.036],
          'bucida': [0.060, 0.082, 0.036], 'trumpet': [0.056, 0.078, 0.036], 'ficus': [0.050, 0.074, 0.034], 'casuarina': [0.068, 0.084, 0.038]}
# Muted greens matched to measured saturation and white balance in street photos.
BRIGHT = {'angsana': [0.068, 0.092, 0.042], 'fern': [0.075, 0.1, 0.042], 'flame': [0.068, 0.094, 0.041]}
NAME = {'spreading': 'leaves', 'fine': 'fronds', 'grove': 'grove', 'tufts': 'tufts'}
dec = lambda c: np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
enc = lambda c: np.where(c <= 0.0031308, c * 12.92, 1.055 * np.clip(c, 0, 1) ** (1 / 2.4) - 0.055)
q8 = lambda im: Image.fromarray(np.clip(np.round(im * 255), 0, 255).astype(np.uint8), 'RGBA')


def fill(img, w):
    """Fill empty texels with blurred neighbourhood colour."""
    out = np.zeros_like(img); have = np.zeros_like(w)
    mean = (img * w[..., None]).sum((0, 1)) / max(w.sum(), 1)
    for s in (2, 8, 32):
        W = ndi.gaussian_filter(w, s)
        C = np.stack([ndi.gaussian_filter(img[..., i] * w, s) for i in range(img.shape[2])], -1) / np.maximum(W, 1e-5)[..., None]
        a = np.clip(W * 6, 0, 1) * (1 - have)
        out += C * a[..., None]; have += a
    out += mean * (1 - have)[..., None]
    return img * w[..., None] + out * (1 - w[..., None])


def process(d, v, R, ss):
    rd = lambda e, t, c: np.fromfile(f"{d}/{v['name']}.{e}", t).reshape((R, R, c) if c else (R, R))[::-1].astype(np.float32)
    a, b, z = rd('a', np.uint8, 4) / 255, rd('b', np.uint8, 4) / 255, rd('z', np.uint16, 0) / 65000
    m = (a[..., 3] > 0.5).astype(np.float32)
    col, nrm, tr = dec(a[..., :3]), b[..., :2] * 2 - 1, b[..., 2]
    flower = ((np.abs(tr - 0.1) < 0.01) & (m > 0)).astype(np.float32)
    tr = np.where(flower > 0, 0.45, tr)
    pxm = R / v['size'][0]
    zm = z * v['depth']
    lo, hi = np.percentile(zm[m > 0], [2, 98])
    hz = np.where(m > 0, zm, lo - 1)

    def occ(rad, depth):
        r = max(2, int(rad * pxm)); k = 4
        small = hz[::k, ::k]
        top = ndi.uniform_filter(ndi.maximum_filter(small, max(1, 2 * r // k)), max(1, r // k))
        top = np.kron(top, np.ones((k, k), np.float32))[:R, :R]
        return np.clip((top - hz) / depth, 0, 1)
    vis = (1 - 0.55 * occ(0.04, 0.1)) * (1 - 0.45 * occ(0.15, 0.4)) * (0.7 + 0.3 * np.clip((zm - lo) / (hi - lo), 0, 1))
    deep = v.get('deep', 0)
    if deep:
        # High-tier clumps keep the shading of their whole dome.
        span = v['size'][0]
        vis = vis * (1 - 0.5 * deep * occ(0.12 * span, 0.25 * span)) * (1 - 0.3 * deep * (1 - np.clip((zm - lo) / (hi - lo), 0, 1)))
    rel = vis / vis[m > 0].mean()
    # Soft sky term from the leaf normal keeps per-leaf grain at a distance.
    nz = np.sqrt(np.clip(1 - (nrm ** 2).sum(-1), 0, 1))
    sky = 0.82 + 0.3 * nz + 0.15 * nrm[..., 1] * v.get('up', 1)
    k = np.clip(rel ** (0.6 + 0.25 * deep) * sky, 0.5 - 0.1 * deep, 1.7)
    k = np.where(flower > 0, np.clip(rel ** 0.4 * sky, 0.7, 1.2), k)
    cool = np.clip(1 - k, 0, 1)
    col = col * k[..., None] * np.stack([1 + 0.1 * cool, np.ones_like(k), 1 + 0.25 * cool], -1)
    ao = np.clip(0.78 * rel, 0.2, 1)
    ao = np.where(flower > 0, 0.9, ao)
    tr = np.clip(tr * np.clip(rel, 0.5, 1.3), 0, 1)
    if v.get('vary'):
        # Translucency differs from leaf to leaf and patch to patch.
        nz = ndi.gaussian_filter(np.random.default_rng(len(v['name']) + v['slot']).standard_normal((R, R)).astype(np.float32), R / 24)
        tr = np.clip(tr * (1 + 0.25 * nz / nz.std()), 0.05, 1)
    st = np.concatenate([col, nrm, ao[..., None], tr[..., None], flower[..., None]], -1) * m[..., None]
    n = R // ss
    cnt = m.reshape(n, ss, n, ss).sum((1, 3))
    st = st.reshape(n, ss, n, ss, -1).sum((1, 3)) / np.maximum(cnt, 1)[..., None]
    return st, np.clip(cnt / (ss * ss) * 1.1, 0, 1)


def trim(cov):
    """Per-row extents on a 3-row grid, so cards can hug the content."""
    n = cov.shape[0]
    mask = cov[::-1] > 0.4  # bottom-up
    rows = np.nonzero(mask.sum(1) > 1)[0]
    r0, r1 = rows[0], rows[-1] + 1
    rm = (r0 + r1) // 2
    def span(a, b):
        c = np.nonzero(mask[a:b].sum(0) > 1)[0]
        return (c[0], c[-1] + 1) if len(c) else (n // 2 - 4, n // 2 + 4)
    s0, s1 = span(r0, rm), span(rm, r1)
    e0, e1 = span(r0, r0 + (rm - r0) // 3), span(r1 - (r1 - rm) // 3, r1)
    mid = (min(s0[0], s1[0]), max(s0[1], s1[1]))
    # Widen the end rows enough to keep the half-band inside.
    def end(e, s):
        return (max(0, min(e[0], s[0] + (e[0] - s[0]) // 3)), min(n, max(e[1], s[1] - (s[1] - e[1]) // 3)))
    return [(r0, *end(e0, s0)), (rm, *mid), (r1, *end(e1, s1))]


d, out = sys.argv[1:3]
os.makedirs(out, exist_ok=True)
meta = json.load(open(f'{d}/meta.json'))
C, P, ss = meta['cell'], meta['pad'], meta['ss']
R = (C - 2 * P) * ss
A = np.zeros((SIZE, SIZE, 4), np.float32); S = np.zeros_like(A)
cells, mods, tot, tw = {}, [], np.zeros(3), 0
for mod in meta['mods']:
    v = mod['view']
    v['up'] = -1 if mod['hang'] else 1
    high = meta['id'] in ('fine', 'tufts')
    if high: v['deep'] = 0.4 if mod['lod'] else 0.2; v['vary'] = True
    st, cov = process(d, v, R, ss)
    sel = cov > 0.5
    g = sel & (st[..., 6] > 0.2)
    green = g & (st[..., 7] < 0.05)
    gain = np.array((BRIGHT if high else TARGET)[mod['set']]) / st[..., :3][green].mean(0) if green.sum() > 50 else np.ones(3)
    gm = (np.clip(st[..., 6] / 0.3, 0, 1) * (1 - st[..., 7]))[..., None]
    st[..., :3] *= 1 + (gain - 1) * gm
    if mod['lod'] == 0:
        # Crisp up the nearest sprays.
        w = (cov > 0).astype(np.float32)
        num = np.stack([ndi.gaussian_filter(st[..., i] * w, 1.6) for i in range(3)], -1)
        blur = num / np.maximum(ndi.gaussian_filter(w, 1.6), 1e-4)[..., None]
        st[..., :3] = np.clip(st[..., :3] + 0.6 * (st[..., :3] - blur) * w[..., None], 0, 1)
    # Report leaves only, so blossom does not skew the mean.
    acc = green
    tot += st[..., :3][acc].sum(0); tw += acc.sum()
    full = fill(np.pad(st, ((P, P), (P, P), (0, 0))), np.pad((cov > 0).astype(np.float32), P))
    x, y = (v['slot'] % 4) * C, (v['slot'] // 4) * C
    A[y:y + C, x:x + C, :3] = enc(full[..., :3]); A[y:y + C, x:x + C, 3] = np.pad(cov, P)
    S[y:y + C, x:x + C, :2] = full[..., 3:5] * .5 + .5; S[y:y + C, x:x + C, 2] = full[..., 5]; S[y:y + C, x:x + C, 3] = np.maximum(full[..., 6], 10 / 255)
    f = lambda p: round((p + P) / C, 4)
    rows = [[f(r), f(l), f(rr)] for r, l, rr in trim(cov)]
    cells[v['name']] = {'rect': [x / SIZE, 1 - (y + C) / SIZE, (x + C) / SIZE, 1 - y / SIZE],
                        'pivot': [round(p, 4) for p in v['pivot']], 'sizeM': [round(p, 3) for p in v['size']],
                        'outline': [[rows[0][2], rows[0][0]], [rows[1][2], rows[1][0]], [rows[2][2], rows[2][0]], [rows[2][1], rows[2][0]], [rows[1][1], rows[1][0]], [rows[0][1], rows[0][0]]]}
    cover = round(float(sel.sum() / C / C), 3)
    print(v['name'], 'cover', cover)
    # Coarse opacity grid (bottom-up) for measuring opaque leaf area.
    G = 32
    grid = np.pad(cov, P)[::-1].reshape(G, C // G, G, C // G).mean((1, 3))
    mods.append({'grid': [round(float(g), 2) for g in grid.ravel()], 'set': mod['set'], 'bloom': mod.get('bloom', False), 'id': mod['id'], 'lod': mod['lod'], 'hang': mod['hang'], 'leaves': mod['leaves'], 'area': round(mod['area'], 3), 'cover': cover, 'pts': mod['pts']})
q8(A).save(f'{out}/{NAME[meta["id"]]}.albedo.webp', quality=90, exact=True, method=4, alpha_quality=100)
q8(S.reshape(SIZE // 2, 2, SIZE // 2, 2, 4).mean((1, 3))).save(f'{out}/{NAME[meta["id"]]}.surface.webp', quality=85, exact=True, method=4, alpha_quality=80)
json.dump({'id': f'hero-a/{NAME[meta["id"]]}', 'kind': 'foliage', 'size': [SIZE, SIZE], 'roughness': 0.7 if high else 0.6, 'cells': cells,
           'meanAlbedo': [round(float(t), 4) for t in tot / tw],
           # Extra sky fill keeps the shaded underside readable.
           'hero': {'fill': 2.0, 'translucency': 1.2, 'normal': 1.1, 'specular': 0.8, 'wrap': 1.15} if high else {'fill': 1.5, 'translucency': 1.2}}, open(f'{out}/{NAME[meta["id"]]}.json', 'w'))
json.dump(mods, open(f'{d}/modules.json', 'w'))
prev = A[..., :3] * A[..., 3:] + 0.8 * (1 - A[..., 3:])
Image.fromarray((prev * 255).astype(np.uint8)).save(f'{d}/prev.jpg', quality=88)
