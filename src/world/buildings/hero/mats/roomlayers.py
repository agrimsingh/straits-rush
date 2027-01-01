"""Strengthens form and falloff in the colour layers and packs the depth layers of roomslices.py for the shader.
python3 roomlayers.py writes each room's measured colours and layer depths to rooms/tones.ts."""
import json, os
import cv2
import numpy as np
from common import WORK, lin, load, lum, resize, srgb

HERE = os.path.dirname(os.path.abspath(__file__))
GEO, SLICES, BUILT = f'{WORK}/geo', f'{WORK}/slices', f'{WORK}/kitrooms'
# Extra layers after the colour layers, in this order. Keep in step with rooms/pin.ts.
# plates: the room behind its furniture, covering the image rows below BAND (measured from the top)
# masks: coverage of the near and far furniture and of both together, over the same rows
# sides: left then right wall seen square on, front of the room at the left
# sky: daylight window masks, three to a tile
BAND = .3
PLATES, SIDES, SKIES = (2, 3), (2, 4), (3, 3)
LAYOUT = 2


def geo(name):
    a = np.load(f'{GEO}/{name}.npy').astype(np.float32)
    return a[..., 0], a[..., 1], a[..., 2], a[..., 3], a[..., 4]


def shell(n):
    """Depth of the empty room box seen by the render camera."""
    c = (np.arange(n, dtype=np.float32) + .5) / n - .5
    e = np.maximum(np.abs(c)[None], np.abs(c)[:, None])
    return np.minimum(.5 / np.maximum(e, 1e-4) - 1, 1.).astype(np.float32)


def gblur(a, s):
    return cv2.GaussianBlur(a, (0, 0), s, borderType=cv2.BORDER_REPLICATE)


def falloff(P, lamps, size):
    """Light pooling under each lamp and fading between them, as a gain around 1 at room positions P."""
    W, H, D = size; k = H / 3.3
    L = np.array(lamps, np.float32).reshape(-1, 4)
    L = L[(L[:, 2] > 1.2 * k) & (L[:, 1] < D + 3)]
    if len(L) < 2: return np.ones(P.shape[:2], np.float32)
    keep = []  # thin out dense fittings so that pools stay distinct
    for q in L[np.argsort(-L[:, 3], kind='stable')]:
        if all(np.hypot(*(q[:2] - o[:2])) > 1.6 * k for o in keep): keep.append(q)
    e = np.zeros(P.shape[:2], np.float32)
    for x, y, z, w in keep:
        dz = np.maximum(z - P[..., 2], .3 * k) / k
        r2 = ((P[..., 0] - x) ** 2 + (P[..., 1] - y) ** 2) / (k * k)
        e += (1 / (1 + r2 / (.3 + .3 * dz ** 2))) ** 1.5 / (1 + (r2 + dz ** 2) / 8) * w ** .3
    e /= np.percentile(e, 90) + 1e-6
    return (.65 + .55 * np.clip(e, 0, 1.2)).astype(np.float32)


def form(img, name, lamps=(), size=(5, 3.3, 7)):
    """Deepen contact shadows and corners, pool light under lamps and give each finish its own tone."""
    n = img.shape[0]
    d, sky, ao, gloss, mid = geo(name)
    # denoise occlusion without bleeding across silhouettes
    ao = cv2.bilateralFilter(ao, 9, .25, 4)
    ao, gloss, mid = (resize(x, n) for x in (ao, gloss, mid))
    l = lum(img)
    lit = np.clip((l - .6) / .3, 0, 1)
    occ = np.clip(ao, 0, 1) ** 2.0
    k = 1 - (1 - (.15 + .85 * occ)) * (1 - lit)
    # per-finish drift in level and hue, plus slow mottling over each surface
    rng = np.random.default_rng(sum(map(ord, name)))
    t1, t2 = np.sin(mid * 91.7), np.sin(mid * 47.3 + 1.)
    mot = gblur(rng.standard_normal((n, n)).astype(np.float32), n / 28)
    mot = mot / (mot.std() + 1e-6)
    fine = gblur(rng.standard_normal((n, n)).astype(np.float32), n / 160)
    fine = fine / (fine.std() + 1e-6)
    k = k * (1 + (1 - lit) * (.1 * t1 + .07 * np.clip(mot, -2, 2) + .035 * (1 - gloss) * fine))
    W, H, D = size; m = 128
    dd = np.minimum(cv2.resize(d, (m, m), interpolation=cv2.INTER_NEAREST), 1.3)
    c = (np.arange(m, dtype=np.float32) + .5) / m - .5
    P = np.stack([W / 2 + c[None] * W * (1 + dd), dd * D, H / 2 - c[:, None] * H * (1 + dd)], -1)
    fo = cv2.resize(gblur(falloff(P, lamps, size), 1.5), (n, n), interpolation=cv2.INTER_LINEAR)
    k = k * (1 + (fo - 1) * (1 - lit))
    out = img * k[..., None]
    w = (.08 * t2 * (1 - lit))[..., None]
    out = out * (1 + w * np.array([1, 0, -1], np.float32))
    # polished finishes keep crisper highlights
    hi = np.maximum(l - gblur(l, n / 60), 0)
    out = out + (hi * gloss * .8)[..., None]
    target = l.mean()
    for _ in range(3): out = np.minimum(out * (target / (lum(out).mean() + 1e-8)), 1)
    return out.astype(np.float32)


def match(plate, ref, ok):
    """Carry the local grading of `ref` over to `plate` through the pixels both share."""
    ok = ok.astype(np.float32); n = plate.shape[0]
    r = np.clip(np.log((lum(ref) + .01) / (lum(plate) + .01)), -1.5, 1.5)
    base = np.median(r[ok > 0]) if ok.any() else 0.
    num, den = gblur(r * ok, n / 24), gblur(ok, n / 24)
    return np.minimum(plate * np.exp((num + base * .15) / (den + .15))[..., None], 1)


def meta(name):
    p = f'{SLICES}/{name}.json'
    return json.load(open(p)) if os.path.exists(p) else None


def fill_void(s):
    """Where a side wall stops short of the back of the room, carry the wall on."""
    N = s.shape[1]; col = lum(s).mean(0); ref = np.median(col)
    end = N
    while end > N * .6 and col[end - 1] < ref * .08: end -= 1
    if end == N: return s
    end = max(end - 4, int(N * .6)); k = N - end
    s = s.copy(); s[:, end:] = s[:, end - k:end][:, ::-1]
    return s


def layers(name, img, grade, read, size):
    """Depth layers of one room from its graded image."""
    p = f'{SLICES}/{name}'; M = meta(name)
    m = np.load(p + '_mask.npy').astype(np.float32); n = m.shape[0]
    near, far, sky = m[..., 0].copy(), m[..., 1].copy(), m[..., 2]
    z0, z1 = M['depth']
    cut = int(BAND * n) + 4
    near[:cut] = 0; far[:cut] = 0
    if z1:
        # both layers read the one image, so where the near one hides much of the far one they move together
        closed = cv2.morphologyEx((far > .5).astype(np.uint8), cv2.MORPH_CLOSE, np.ones((25, 41), np.uint8))
        hidden = ((closed > 0) & (near > .5)).sum() / max(1, (far > .5).sum())
        if hidden > .12 or min(near.mean(), far.mean()) < .004:
            a, b = near.sum(), far.sum()
            z0, z1 = float((z0 * a + z1 * b) / max(a + b, 1e-3)), 0.
            near, far = np.maximum(near, far), far * 0
    if near.mean() < .002: z0, near = 0., near * 0
    cov = np.maximum(near, far)
    ref = resize(img, n)
    ok = cv2.erode((cov < .02).astype(np.uint8), np.ones((7, 7), np.uint8))
    plate = match(resize(grade(read(p + '_back.hdr')), n), ref, ok)
    W, H, D = size
    sides, skies = [], [sky]
    sm = np.load(p + '_side.npy').astype(np.float32)
    c = (np.arange(64, dtype=np.float32) + .5) / 64
    yy, xx = np.mgrid[:n, :n] / n - .5
    for i, t in enumerate('lr'):
        s, q = grade(read(f'{p}_{t}.hdr')), sm[..., i]
        if i: s, q = s[:, ::-1], q[:, ::-1]  # that camera saw the front of the room on its right
        s = fill_void(np.ascontiguousarray(s))
        wall = (np.abs(xx) > np.abs(yy)) & ((xx > 0) == bool(i)) & (shell(n) < .9) & (ok > 0)
        want = lum(ref)[wall].mean() if wall.sum() > 50 else lum(ref).mean()
        P = np.stack([np.full((64, 64), W - .4 if i else .4, np.float32), np.broadcast_to(c[None] * D, (64, 64)), np.broadcast_to((1 - c[:, None]) * H, (64, 64))], -1)
        N = s.shape[0]
        fo = cv2.resize(falloff(P, M['lamps'], size), (N, N), interpolation=cv2.INTER_LINEAR)
        # the back corner, the foot and the head of the wall darken
        u = (np.arange(N) + .5) / N
        edge = (.65 + .35 * np.clip((1 - u) / .1, 0, 1))[None] * (.65 + .35 * np.clip(np.minimum(u, 1 - u) / .1, 0, 1))[:, None]
        lit = np.clip((lum(s) - .6) / .3, 0, 1)
        s = s * (1 + (fo * edge - 1) * (1 - lit))[..., None]
        sides.append(np.minimum(s * np.clip(want / (lum(s).mean() + 1e-6), .4, 2.5), 1).astype(np.float32))
        skies.append(np.ascontiguousarray(q))
    return dict(plate=plate.astype(np.float32), mask=np.stack([near, far], -1), sides=sides, depth=[round(z0, 3), round(z1, 3)], sky=skies)


def sheets(tiles, n, grid):
    """Pack tiles into square layers, row by row from the top."""
    gx, gy = grid; tw, th = n // gx, n // gy; per = gx * gy; out = []
    for i in range(0, len(tiles), per):
        sheet = np.zeros((n, n, 3), np.float32)
        for j, t in enumerate(tiles[i:i + per]):
            y, x = (j // gx) * th, (j % gx) * tw
            sheet[y:y + th, x:x + tw] = cv2.resize(t, (tw, th), interpolation=cv2.INTER_AREA)
        out.append(sheet)
    return out


def band(a): return np.ascontiguousarray(a[int(round(BAND * a.shape[0])):])


def pack(items, skies, n):
    plates = [srgb(band(it['plate'])) for it in items]
    masks = [np.concatenate([m, cv2.dilate(m.max(-1), np.ones((9, 9), np.uint8))[..., None]], -1) for m in (band(it['mask']) for it in items)]
    sides = [srgb(s) for it in items for s in it['sides']]
    sky = []
    for i in range(0, len(skies), 3):
        ch = [np.clip(cv2.resize(cv2.dilate(q, np.ones((5, 5), np.uint8)), (128, 128), interpolation=cv2.INTER_AREA) * 1.4, 0, 1) for q in skies[i:i + 3]]
        sky.append(np.stack(ch + [ch[0] * 0] * (3 - len(ch)), -1).astype(np.float32))
    return sheets(plates, n, PLATES) + sheets(masks, n, PLATES) + sheets(sides, n, SIDES) + sheets(sky, n, SKIES)


def tones(img, sky):
    """Median sRGB of the left wall, right wall, ceiling, floor and the most colourful furnishing of a linear image."""
    n = img.shape[0]
    cut = lambda x0, y0, x1, y1: img[int(y0 * n):int(y1 * n), int(x0 * n):int(x1 * n)].reshape(-1, 3)
    med = lambda c: np.median(c, 0)
    sky = resize(sky, n)
    mid = cut(.2, .4, .8, .85)[sky[int(.4 * n):int(.85 * n), int(.2 * n):int(.8 * n)].reshape(-1) < .1]
    ch = (mid.max(1) - mid.min(1)) / (mid.max(1) + .05) * (lum(mid) < .5)
    acc = med(mid[ch >= np.percentile(ch, 85)])
    cols = [med(cut(.03, .2, .18, .6)), med(cut(.82, .2, .97, .6)), med(cut(.3, .03, .7, .15)), med(cut(.3, .88, .7, .98)), acc]
    return [''.join(f'{int(round(v * 255)):02x}' for v in srgb(c)) for c in cols]


if __name__ == '__main__':
    T = json.load(open(f'{BUILT}/layers.json'))
    rows = []
    for k, (name, e) in enumerate(T['rooms'].items()):
        t = ' '.join(tones(lin(load(f'{BUILT}/rooms/{k:03}_{name}.png', 188)), geo(name)[1]))
        rows.append(f"  '{name}': ['{t}', {', '.join(str(v) for v in [e['slot'], *e['depth'], *e['sky']])}],\n")
    with open(os.path.join(HERE, '../../rooms/tones.ts'), 'w') as f:
        f.write("// Per room, written by hero/mats/roomlayers.py: colours measured from its render (left wall, right wall, ceiling,\n"
                "// floor, accent), its slot among the depth layers (-1 for none), the depths of its two furniture layers (0 for none)\n"
                "// and the window masks of its front view and two side walls (-1 for none).\nimport type { RoomId } from './catalog';\n\n"
                f"export const LAYER_SLOTS = {sum(e['slot'] >= 0 for e in T['rooms'].values())};\n"
                f"export const LAYER_SHEETS = {T['sheets']};\n"
                "export const TONES: Record<RoomId, readonly [string, number, number, number, number, number, number]> = {\n" + ''.join(rows) + "};\n")
