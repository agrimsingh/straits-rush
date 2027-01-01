"""Pack baked bough views into the hero foliage atlas: occlusion, colour calibration, dilation, outlines.
Usage: python pack_atlas.py <bakedir> <assetdir> [leaves|far]"""
import json, os, sys
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as ndi

SIZE = 2048
# Mean linear albedo, calibrated in game like the canopy set.
TARGET = {'mahogany': (0.052, 0.075, 0.033), 'syzygium': (0.050, 0.075, 0.033),
          'tembusu': (0.054, 0.078, 0.036), 'almond': (0.047, 0.075, 0.033), 'hopea': (0.050, 0.075, 0.036)}
def dec(c): return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
def enc(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)


def down(x, m, s):
    h, w = m.shape
    return (x * (m[..., None] if x.ndim == 3 else m)).reshape((h // s, s, w // s, s) + x.shape[2:]).sum((1, 3))


def pushpull(img, w):
    """Fill empty texels from a pyramid of weighted averages."""
    pyr = []
    C, Wt = img * w[..., None], w.copy()
    while min(Wt.shape) > 2:
        pyr.append((C, Wt))
        h, ww = Wt.shape
        if h % 2: C = np.concatenate([C, C[-1:]]); Wt = np.concatenate([Wt, Wt[-1:]])
        if ww % 2: C = np.concatenate([C, C[:, -1:]], 1); Wt = np.concatenate([Wt, Wt[:, -1:]], 1)
        C = C.reshape(C.shape[0] // 2, 2, C.shape[1] // 2, 2, -1).sum((1, 3))
        Wt = Wt.reshape(Wt.shape[0] // 2, 2, Wt.shape[1] // 2, 2).sum((1, 3))
    mean = (img * w[..., None]).sum((0, 1)) / max(w.sum(), 1e-6)
    cur = np.where(Wt[..., None] > 1e-6, C / np.maximum(Wt, 1e-6)[..., None], mean)
    for C, Wt in reversed(pyr):
        up = cur.repeat(2, 0).repeat(2, 1)[:Wt.shape[0], :Wt.shape[1]]
        up = ndi.uniform_filter(up, (3, 3, 1), mode='nearest')
        a = np.clip(Wt, 0, 1)[..., None]
        cur = C / np.maximum(Wt, 1e-6)[..., None] * a + up * (1 - a)
    return cur


def outline(alpha, pad, w, h, trim=0):
    """Tight 6-gon with fixed topology (ccw): bottom-right, mid-right, top-right, top-left, mid-left, bottom-left."""
    mask = ndi.binary_dilation(alpha > 0.3, iterations=1)
    if trim:
        # Let a sliver of stray leaf tips fall outside so the outline hugs the mass.
        m2 = alpha > 0.5
        cs = np.cumsum(m2.sum(1)) / max(m2.sum(), 1); cx = np.cumsum(m2.sum(0)) / max(m2.sum(), 1)
        mask = m2 & ((cs > trim) & (cs < 1 - trim))[:, None] & ((cx > trim) & (cx < 1 - trim))[None, :]
    rows = np.nonzero(mask.any(1))[0]
    r0, r1 = max(rows[0] - 1, 0), min(rows[-1] + 2, h - 2 * pad)
    rr = np.arange(rows[0], rows[-1] + 1)
    sub = mask[rr]
    has = sub.any(1)
    L = np.where(has, sub.argmax(1), 10 ** 6).astype(float)
    R = np.where(has, sub.shape[1] - sub[:, ::-1].argmax(1), -10 ** 6).astype(float)
    ys = rr + 0.5

    iw = alpha.shape[1]
    def enclose(E, ya, yb):
        sel = (ys >= ya - 1) & (ys <= yb + 1) & has
        f = np.clip((ys[sel] - ya) / (yb - ya), 0, 1)[:, None]
        d = np.linspace(-0.6, 0.6, 25)[None, :] * iw
        a0 = (E[sel][:, None] - f * d).max(0)
        return d[0], a0

    best = None
    for frac in (0.3, 0.4, 0.5, 0.6, 0.7):
        rm = r0 + (r1 - r0) * frac
        tot, sides = 0, []
        for E in (R, iw - L):
            segA, segB = enclose(E, r0, rm), enclose(E, rm, r1)
            A0 = segA[1][:, None]; A1 = (segA[1] + segA[0])[:, None]
            B0 = segB[1][None, :]; B1 = (segB[1] + segB[0])[None, :]
            M = np.maximum(A1, B0)
            cost = (A0 + M) * (rm - r0) + (M + B1) * (r1 - rm)
            i, j = np.unravel_index(cost.argmin(), cost.shape)
            tot += cost[i, j]
            a0, b1 = min(iw + 2, A0[i, 0]), min(iw + 2, B1[0, j])
            sides.append((a0, min(iw + 2, max(M[i, j], a0 + (b1 - a0) * frac)), b1))  # stays convex
        if best is None or tot < best[0]: best = (tot, rm, sides)
    _, rm, (rs, ls) = best
    for q in (0, 2):
        if rs[q] < iw - ls[q] + 6:
            mid = (rs[q] + iw - ls[q]) / 2
            rs = tuple(mid + 3 if t == q else v for t, v in enumerate(rs)); ls = tuple(iw - mid + 3 if t == q else v for t, v in enumerate(ls))
    rs = (rs[0], max(rs[1], rs[0] + (rs[2] - rs[0]) * (rm - r0) / (r1 - r0)), rs[2])
    ls = (ls[0], max(ls[1], ls[0] + (ls[2] - ls[0]) * (rm - r0) / (r1 - r0)), ls[2])
    P = lambda x, y: [round(float((x + pad) / w), 4), round(float(1 - (y + pad) / h), 4)]
    yy = (r0, rm, r1)
    right = [P(x, y) for x, y in zip(rs, yy)][::-1]
    left = [P(iw - x, y) for x, y in zip(ls, yy)]
    return right + left




def inside(sel, ol):
    """Share of opaque texels inside an outline, and the outline's share of the cell."""
    h, w = sel.shape; im = Image.new('1', (w, h))
    ImageDraw.Draw(im).polygon([(x * w, (1 - y) * h) for x, y in ol], fill=1)
    k = np.asarray(im)
    return float(sel[k].mean()), float(k.mean())


def process(d, c):
    s, w = c['ss'], c['iw'] * c['ss']
    rd = lambda e: np.fromfile(f"{d}/{c['name']}.{e}", np.uint8).reshape(w, w, 4)[::-1].astype(np.float32)
    a, b, zz = rd('a') / 255, rd('b') / 255, rd('z')
    m = (a[..., 3] > 0.5).astype(np.float32)
    z = (zz[..., 0] + zz[..., 1] / 255) / 255 * c['depth']
    col, nrm = dec(a[..., :3]).astype(np.float32), b[..., :2] * 2 - 1
    lo, hi = np.percentile(z[m > 0], [2, 98]); span = max(hi - lo, 0.05)
    hz = np.clip((z - lo) / span, 0, 1)
    fillz = np.where(m > 0, hz, 0)
    pxm = w / c['S']

    def top(r):
        r *= pxm; k = max(1, int(r / 6)); sm = fillz[::k, ::k]
        t = ndi.gaussian_filter(ndi.maximum_filter(sm, max(3, int(2 * r / k))), max(1, r / k))
        return np.kron(t, np.ones((k, k), np.float32))[:w, :w]
    o1 = np.clip((top(0.02) - hz) * span / 0.05, 0, 1)
    o2 = np.clip((top(0.12) - hz) * span / 0.3, 0, 1)
    vis = (1 - 0.6 * o1) * (1 - 0.45 * o2)
    nz = np.sqrt(np.clip(1 - (nrm ** 2).sum(-1), 0, 1))
    sky = 0.75 + 0.45 * np.clip(nrm[..., 1] * 0.5 + nz * 0.5, -0.4, 1)
    mv = vis[m > 0].mean()
    k = np.clip((vis / mv * sky) ** 1.25, 0.4, 2.2)
    cool = np.clip(1 - k, 0, 1)
    col = col * k[..., None] * np.stack([1 + 0.12 * cool, np.ones_like(k), 1 + 0.25 * cool], -1)
    cnt = down(np.ones_like(m), m, s); inv = 1 / np.maximum(cnt, 1)
    D = lambda x: down(x, m, s) * (inv[..., None] if x.ndim == 3 else inv)
    ao = D(np.clip(vis / mv * 0.75, 0.2, 1))
    tr = np.clip(D(b[..., 2]) * (0.6 + 0.6 * ao), 0, 1)
    # Unsharp mask on colour and a steeper alpha ramp keep leaf edges crisp.
    C = D(col); wgt = (cnt > 0).astype(np.float32)
    blur = ndi.gaussian_filter(C * wgt[..., None], (1.5, 1.5, 0)) / np.maximum(ndi.gaussian_filter(wgt, 1.5), 1e-3)[..., None]
    C = np.clip(C + 0.8 * (C - blur), 0, 1) * wgt[..., None]
    return C, D(nrm), tr, ao, np.clip((cnt / (s * s) - 0.42) * 2.2 + 0.5, 0, 1)


def main():
    d, out = sys.argv[1:3]
    name = sys.argv[3] if len(sys.argv) > 3 else 'leaves'
    os.makedirs(out, exist_ok=True)
    meta = json.load(open(f'{d}/leaves.json')); pad = meta['pad']
    A = np.zeros((SIZE, SIZE, 4), np.float32); Sf = np.zeros_like(A)
    cells, extra, tot, totw = {}, {}, np.zeros(3), 0
    for c in meta['cells']:
        col, nrm, tr, ao, cov = process(d, c)
        sel = cov > 0.5; g = sel & (tr > 0.1)
        if c['kind'] == 'almond': g &= col[..., 1] > col[..., 0] * 0.9
        gain = np.array(TARGET[c['kind']]) / col[g].mean(0)
        col = np.where((tr > 0.05)[..., None], col * gain, col)
        ao = np.clip(ao * (0.72 / ao[sel].mean()), 0.2, 1)
        x, y, w, h = c['rect']
        stack = np.concatenate([col, nrm, ao[..., None], tr[..., None]], -1).astype(np.float32)
        full = pushpull(np.pad(stack, ((pad, pad), (pad, pad), (0, 0))), np.pad(np.minimum(1, cov * 4), pad))
        A[y:y + h, x:x + w, :3] = enc(full[..., :3]); A[y:y + h, x:x + w, 3] = np.pad(cov, pad)
        Sf[y:y + h, x:x + w] = np.concatenate([full[..., 3:5] * 0.5 + 0.5, full[..., 5:6], np.maximum(full[..., 6:], 10 / 255)], -1)
        tot += col[sel].sum(0); totw += sel.sum()
        S, e = c['S'], c['S'] * pad / c['iw']
        x0, y0, W = c['x0'] - e, c['y0'] - e, S + 2 * e
        cells[c['name']] = {'rect': [x / SIZE, 1 - (y + h) / SIZE, (x + w) / SIZE, 1 - y / SIZE],
                            'pivot': [round(-x0 / W, 4), round(-y0 / W, 4)], 'sizeM': [round(W, 3), round(W, 3)],
                            'outline': outline(cov, pad, w, h, 0.012 if c['lod'] else 0.006)}
        extra[c['name']] = {'cover': round(float(sel.sum() / (w * h)), 3), 'mean': [round(float(v), 4) for v in col[sel].mean(0)],
                            'origin': [round(x0, 4), round(y0, 4)], 'lattice': c['lattice'], 'leaves': c['leaves']}
        f, ar = inside(np.pad(sel, pad), cells[c['name']]['outline'])
        extra[c['name']].update(fill=round(f, 3), quad=round(ar, 3))
        print(f"{c['name']:8s} cover {sel.sum() / (w * h):.2f} size {W:.2f} m fill {f:.2f}")
    q = lambda im: Image.fromarray(np.clip(np.round(im * 255), 0, 255).astype(np.uint8), 'RGBA')
    q(A).save(f'{out}/{name}.albedo.webp', quality=95, exact=True, method=4, alpha_quality=100)
    q(Sf.reshape(SIZE // 2, 2, SIZE // 2, 2, 4).mean((1, 3))).save(f'{out}/{name}.surface.webp', quality=85, exact=True, method=4, alpha_quality=80)
    json.dump({'id': f'hero-b/{name}', 'kind': 'foliage', 'size': [SIZE, SIZE], 'roughness': 0.64, 'hero': {'fill': 1.6, 'translucency': 1.3, 'specular': 0.85}, 'cells': cells, 'cellStats': extra,
               'meanAlbedo': [round(float(v), 4) for v in tot / totw]}, open(f'{out}/{name}.json', 'w'))
    prev = np.clip(A[..., :3] * 1.4, 0, 1) * A[..., 3:] + 0.75 * (1 - A[..., 3:])
    Image.fromarray((prev * 255).astype(np.uint8)).save(f'{d}/preview.jpg', quality=90)


main()
