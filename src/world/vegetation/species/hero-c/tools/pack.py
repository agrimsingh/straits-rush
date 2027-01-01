"""Turn baked G-buffers into the hero-c foliage atlas. Usage: python pack.py <gbufdir> <assetdir>"""
import json, os, sys, glob
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

SIZE = 2048
def dec(c): return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
def enc(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)


def load(d, c):
    w, h = c['iw'] * c['ss'], c['ih'] * c['ss']
    a = np.fromfile(f"{d}/{c['name']}.a", np.uint8).reshape(h, w, 4)[::-1].astype(np.float32) / 255
    b = np.fromfile(f"{d}/{c['name']}.b", np.uint8).reshape(h, w, 4)[::-1].astype(np.float32) / 255
    z = np.fromfile(f"{d}/{c['name']}.z", np.uint16).reshape(h, w)[::-1].astype(np.float32) / 65000
    return a, b, z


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


def ao_from_depth(z, m, depth_m, pxm):
    """Local occlusion: compare each texel with the dilated heights around it."""
    zm = z * depth_m
    valid = zm[m > 0]
    lo, hi = np.percentile(valid, [3, 97])
    span = max(hi - lo, 0.02)
    occ = np.zeros_like(zm)
    filled = np.where(m > 0, zm, lo - span)
    for rad, k in ((0.008, 2.5), (0.025, 1.5)):
        r = max(2, int(rad * pxm))
        top = ndi.maximum_filter(filled, r * 2 + 1)
        top = ndi.uniform_filter(top, r * 2 + 1)
        occ += np.clip((top - zm) / (rad * 3), 0, 1) * k
    # Neighbourhood density.
    dens = ndi.gaussian_filter(m, max(3, 0.05 * pxm))
    glob_ = np.clip((zm - lo) / span, 0, 1)
    ao = 1 - 0.07 * occ - 0.22 * (1 - glob_) - 0.2 * np.clip(dens - 0.4, 0, 0.6)
    return np.clip(ao, 0.4, 1)


def outline(alpha, pad, w, h):
    """Tight 6-gon with fixed topology (ccw): bottom-right, mid-right, top-right, top-left, mid-left, bottom-left."""
    mask = ndi.binary_dilation(alpha > 0.3, iterations=1)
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


def process(d, c):
    a, b, z = load(d, c)
    s = c['ss']
    m = (a[..., 3] > 0.5).astype(np.float32)
    cnt = down(np.ones_like(m), m, s)
    cov = cnt / (s * s)
    inv = 1 / np.maximum(cnt, 1)
    col = down(dec(a[..., :3]), m, s) * inv[..., None]
    nrm = down(b[..., :2] * 2 - 1, m, s) * inv[..., None]
    tr = down(b[..., 2], m, s) * inv
    zd = down(z, m, s) * inv
    ao = ao_from_depth(zd, (cnt > 0).astype(np.float32), c['depth'], c['iw'] / c['size'][0])
    if c['kind'] == 'stem':
        # Faint moss toward the foot and a few pale lichen flecks.
        h, w = ao.shape; rng = np.random.default_rng(4)
        f = lambda s: (lambda q: (q - q.mean()) / q.std())(ndi.gaussian_filter(rng.standard_normal((h, w)), s, mode='wrap'))
        t = np.linspace(1, 0, h)[:, None]
        moss = np.clip((f(6) * 0.6 + (0.45 - t) * 3), 0, 1)[..., None] * 0.7
        lichen = np.clip((f(2.5) - 1.8) * 3, 0, 1)[..., None] * 0.5
        col = col * (1 + moss * (np.array([0.8, 1.25, 0.7]) - 1)) * (1 + lichen * np.array([0.5, 0.6, 0.55]))
        return col, nrm, tr, np.ones_like(ao), cov
    if c['kind'] in ('leaf', 'blade', 'bract', 'spathe', 'mulch'):
        l = col[..., 1:2] / max(float(col[cnt > 0][:, 1].mean()), 1e-4)
        return col, nrm, tr, np.clip(0.75 + 0.2 * l[..., 0], 0.6, 1), cov
    # Gentle depth-based cavity: front leaves read crisper, recessed ones darker. No directional light.
    pxm = c['iw'] / c['size'][0]
    valid = (cnt > 0).astype(np.float32)
    zm = zd * c['depth']
    lo, hi = np.percentile(zm[cnt > 0], [2, 98])
    blur = lambda x, s_: ndi.gaussian_filter(x * valid, s_) / np.maximum(ndi.gaussian_filter(valid, s_), 1e-3)
    hz = np.where(cnt > 0, np.clip((zm - lo) / max(hi - lo, 1e-3), 0, 1), 0)
    rad = max(3, 0.03 * pxm)
    rel = hz
    loc = np.clip(0.5 + (rel - blur(hz, rad)) * 3.0 + (hz - 0.5) * 0.6, 0, 1)
    amp = 0.15 if c['kind'] == 'head' else 0.25 if c['kind'] == 'twig' or c['name'].startswith('tuft.') else 0.4
    before = col[cnt > 0].mean(0)
    # Contact shade where one leaf overlaps another keeps every leaf outline readable.
    fine = max(1.5, 0.006 * pxm)
    edge = np.clip((blur(zm, fine) - zm) / 0.006, 0, 1)
    rim = np.clip((zm - blur(zm, fine)) / 0.008, 0, 1)
    col = col * ((1 - amp + 2 * amp * loc) * (0.8 + 0.2 * ao) * (1 - 0.45 * edge) * (1 + 0.12 * rim))[..., None]
    soft = np.stack([blur(col[..., i], 1.5) for i in range(3)], -1)
    col = np.maximum(col + (col - soft) * 0.6, 0)
    col = col * (before * 0.93 / np.maximum(col[cnt > 0].mean(0), 1e-5))
    if c['kind'] in ('core', 'petal'):
        # Fully opaque, so gaps between cards show shaded leaves and never a hole.
        mean = col[cnt > 0].mean(0)
        hole = cnt == 0
        col[hole] = mean * 0.45; ao[hole] = 0.45; loc[hole] = 0.2; tr[hole] = 0.1; nrm[hole] = 0
        cov = np.ones_like(cov); tr = tr * 0.4
    if True:
        gy, gx = np.gradient(blur(hz, rad * 0.5))
        g = rad * 1.2
        tx = nrm[..., 0] * 1.0 - gx * g; ty = nrm[..., 1] * 1.0 + gy * g
        l = np.sqrt(tx ** 2 + ty ** 2 + 0.8)
        nrm = np.stack([tx / l, ty / l], -1)
    ao = np.clip(0.5 + 0.6 * loc * (0.4 + 0.6 * ao) + 0.05 - 0.15 * edge, 0.4, 1)
    return col, nrm, tr, ao, cov


def natural(col, ao, c):
    """Pull colour toward measured street photos: less saturated, slightly warmer greens and patchy variation."""
    l = (col @ np.array([0.2126, 0.7152, 0.0722], np.float32))[..., None]
    gm = np.clip((col[..., 1] / np.maximum(col[..., 0], 1e-4) - 1.05) / 0.3, 0, 1)[..., None]
    soft = c['kind'] in ('turf', 'blade', 'clump', 'stand')
    fresh = c.get('type', '').startswith('ix') and c['type'] != 'ixora'
    green = (l + (col - l) * (0.82 if soft else 0.88 if fresh else 0.75)) * np.array([1.05, 1.0, 0.94] if soft else [1.1, 1.0, 0.9], np.float32)
    other = l + (col - l) * (1.0 if c['kind'] in ('head', 'spathe', 'bract', 'petal') else 0.92)
    col = other + (green - other) * gm
    h, w = ao.shape; rng = np.random.default_rng(sum(map(ord, c['name'])))
    s = max(4, min(h, w) / 7)
    f = lambda: (lambda q: (q - q.mean()) / max(q.std(), 1e-6))(ndi.gaussian_filter(rng.standard_normal((h, w)).astype(np.float32), s, mode='wrap'))
    warm, val = f()[..., None], f()[..., None]
    col = col * (1 + warm * np.array([0.05, 0.0, -0.04], np.float32)) * (1 + 0.06 * val)
    # The surface map has no roughness channel, so micro occlusion carries the breakup in sheen.
    ao = np.clip(ao * (1 + 0.12 * f()), 0.3, 1)
    return col.astype(np.float32), ao.astype(np.float32)


def main():
    d, out = sys.argv[1:3]
    os.makedirs(out, exist_ok=True)
    names = sys.argv[4:] or [os.path.basename(p)[:-5] for p in sorted(glob.glob(d + '/*.json'))]
    
    for name in names:
        meta = json.load(open(f'{d}/{name}.json'))
        pad = meta['pad']
        A = np.zeros((SIZE, SIZE, 4), np.float32)
        Sf = np.zeros((SIZE, SIZE, 4), np.float32)
        filled = np.zeros((SIZE, SIZE), bool)
        data = [(c, process(d, c)) for c in meta['cells']]
        # Match distant composites to the mean colour and AO of their near cells.
        cells, tot, totw, extra = {}, np.zeros(3), 0, {}
        byname = {c['name']: dd for c, dd in data}
        for c, (col, nrm, tr, ao, cov) in data:
            key = c.get('match') or c['name'].replace('lod-cluster.', '')
            if key in byname:
                rc, _, _, rao, rcov = byname[key]
                rm, cm = rc[rcov > .5].mean(0), col[cov > .5].mean(0)
                if any(q in key for q in ('ixora', 'boug', 'ix', 'murrayaW', 'bg', 'grass', 'syR')): rm = cm
                col = col * np.clip(rm / cm, 0.8, 1.25)
                ao = np.clip(ao * (rao[rcov > .5].mean() / ao[cov > .5].mean()), 0.3, 1)
            # Pull greens toward the albedo the hero lighting expects, (0.05, 0.07, 0.035).
            if c['kind'] not in ('stem', 'mulch'):
                gm = np.clip((col[..., 1] / np.maximum(col[..., 0], 1e-4) - 1.1) / 0.3, 0, 1)[..., None]
                col = col * (1 + gm * (np.array([0.95, 0.86, 1.05] if c['kind'] in ('blade', 'bract', 'spathe', 'stand', 'clump', 'turf', 'tihead') else [1.25, 1.06, 1.08], np.float32) - 1))
                col, ao = natural(col, ao, c)
            x, y, w, h = c['rect']
            wgt = cov * (cov > 0)
            stack = np.concatenate([col, nrm, ao[..., None], tr[..., None]], -1).astype(np.float32)
            big = np.pad(stack, ((pad, pad), (pad, pad), (0, 0)))
            bw = np.pad(np.where(wgt > 0, np.maximum(wgt, 0.01), 0), pad)
            full = pushpull(big, np.minimum(1, bw * 4))
            # Grass blades take their outline from the mesh.
            alpha = np.ones((h, w), np.float32) if c['name'] == 'blade.grass' else np.pad(cov, pad)
            A[y:y + h, x:x + w, :3] = enc(full[..., :3]); A[y:y + h, x:x + w, 3] = alpha
            Sf[y:y + h, x:x + w, :2] = full[..., 3:5] * 0.5 + 0.5; Sf[y:y + h, x:x + w, 2] = full[..., 5]; Sf[y:y + h, x:x + w, 3] = np.maximum(full[..., 6], 10 / 255)
            filled[y:y + h, x:x + w] = True
            sel = cov > 0.5
            tot += col[sel].sum(0); totw += sel.sum()
            fu = lambda s_: round((pad + s_ * c['iw']) / w, 3)
            fv = lambda t_: round((pad + t_ * c['ih']) / h, 3)
            W, H = c['size'][0] * w / c['iw'], c['size'][1] * h / c['ih']
            if c['kind'] == 'stem':
                cell = {'rect': [(x + 20) / SIZE, 1 - (y + h - 16) / SIZE, (x + w - 20) / SIZE, 1 - (y + 16) / SIZE], 'pivot': [0.5, 0], 'sizeM': [0.1, 0.4]}
                cells[c['name']] = cell; continue
            cell = {'rect': [x / SIZE, 1 - (y + h) / SIZE, (x + w) / SIZE, 1 - y / SIZE],
                    'pivot': [fu(c['pivot'][0]), fv(c['pivot'][1])], 'sizeM': [round(W, 3), round(H, 3)]}
            cell['outline'] = outline(cov, pad, w, h)
            extra[c['name']] = {'cover': round(float(sel.sum() / (w * h)), 3), 'mean': [round(float(v), 4) for v in col[sel].mean(0)]}
            cells[c['name']] = cell
            print(f"{c['name']:30s} cover {sel.sum() / (w * h):.2f} size {W:.2f}x{H:.2f} ao {ao[sel].mean():.2f} mean {np.round(col[sel].mean(0), 3)}")
        mean = tot / totw
        A[~filled] = [*enc(mean), 0]; Sf[~filled] = [0.5, 0.5, 1, 0.5]
        q = lambda im: Image.fromarray(np.clip(np.round(im * 255), 0, 255).astype(np.uint8), 'RGBA')
        q(A).save(f'{out}/{name}.albedo.webp', quality=94, exact=True, method=4, alpha_quality=100)
        half = Sf.reshape(SIZE // 2, 2, SIZE // 2, 2, 4).mean((1, 3))
        q(half).save(f'{out}/{name}.surface.webp', quality=85, exact=True, method=4, alpha_quality=80)
        man = {'id': f'hero-c/{name}', 'kind': 'foliage', 'size': [SIZE, SIZE], 'roughness': 0.55, 'hero': {'fill': 1.25, 'translucency': 0.85, 'specular': 0.7, 'wrap': 0.7, 'normal': 1.1}, 'cells': cells, 'cellStats': extra, 'meanAlbedo': [round(float(v), 4) for v in mean]}
        json.dump(man, open(f'{out}/{name}.json', 'w'))
        prev = np.array(A[..., :3]) * A[..., 3:] + 0.75 * (1 - A[..., 3:])
        Image.fromarray((prev * 255).astype(np.uint8)).save(f'{d}/prev-{name}.jpg', quality=90)


main()
