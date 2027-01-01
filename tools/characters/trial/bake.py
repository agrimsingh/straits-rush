"""Bake generated spectator line-ups into a relightable relief atlas.

python3 tools/characters/trial/bake.py <source dir> <out dir>

Each figure is keyed off its green backdrop, de-lit, and fitted with a procedural body relief
(silhouette inflation plus an anatomical depth prior), normals and occlusion.
"""
import json, os, sys
import numpy as np, cv2
from scipy import ndimage as ndi
from PIL import Image

# sheet: (kind, yaw of the photographed body in degrees, four labels "<m|f><action>[s]")
# action: c cheer (raised arms), k clap, f film, w watch. Trailing s marks an older adult.
SHEETS = {
    'stand1': ('stand', 25, 'mc ff mw fk'),
    'stand2': ('stand', 25, 'fc mc fw mf'),
    'stand3': ('stand', 20, 'mc fc mc ff'),
    'stand4': ('stand', 30, 'mw fw mk mw'),
    'stand5': ('stand', 10, 'fc mf fk mc'),
    'stand6': ('stand', 30, 'fc mw ff mk'),
    'stand7': ('stand', 25, 'fc mw fw mc'),
    'stand8': ('stand', 30, 'mc fk mw fc'),
    'stand9': ('stand', 40, 'mk ff mw fc'),
    'stand10': ('stand', 30, 'mw fw mw fw'),
    'stand11': ('stand', 20, 'fw mw mw mw'),
    'senior2': ('stand', 25, 'mws fws mks fws'),
    'senior1': ('stand', 25, 'mws fks mcs ffs'),
    'sit1': ('sit', 30, 'mc fw mf fk'),
    'sit2': ('sit', 30, 'mw fc mk fc'),
    'sit3': ('sit', 30, 'mws fks mc ff'),
    'sit4': ('sit', 30, 'mk fw mc fw'),
}
CW, CH = 288, 576
K = CW / 192  # filter sizes were tuned at 160 px/m
ATLAS_W = 3072
# World extent of one cell in metres.
MW, MH = 1.2, 2.4
PPM = CW / MW
FOOT = 12  # pixels below the soles
DMIN, DMAX = -0.2, 0.6


def key(img):
    a = img.astype(np.float32) / 255
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    ex = g - np.maximum(r, b)
    bg = np.percentile(ex, 60)
    alpha = 1 - np.clip((ex - 0.10) / (bg * 0.75 - 0.10), 0, 1)
    # Pull the matte in slightly to drop the fringe.
    alpha = np.clip((alpha - 0.25) / 0.7, 0, 1)
    alpha = np.minimum(alpha, cv2.erode(alpha, np.ones((3, 3))) * 0.5 + alpha * 0.5)
    lim = np.maximum(r, b)
    a[..., 1] = np.minimum(g, lim + 0.01)
    return a, alpha


def split(alpha):
    m = alpha > 0.5
    lab, n = ndi.label(cv2.dilate(m.astype(np.uint8), np.ones((5, 5))))
    sizes = ndi.sum(m, lab, range(1, n + 1))
    big = list(np.argsort(sizes)[::-1][:4] + 1)
    cents = {i: ndi.center_of_mass(lab == i) for i in range(1, n + 1)}
    big.sort(key=lambda i: cents[i][1])
    owner = {i: i for i in big}
    for i in range(1, n + 1):
        if i not in owner and sizes[i - 1] > 20:
            owner[i] = min(big, key=lambda j: abs(cents[j][1] - cents[i][1]))
    return [np.isin(lab, [i for i, o in owner.items() if o == j]) for j in big]


def bleed(rgb, mask):
    """Fill everything outside mask with the nearest inside colour."""
    idx = ndi.distance_transform_edt(~mask, return_distances=False, return_indices=True)
    out = rgb[idx[0], idx[1]]
    sm = cv2.GaussianBlur(out, (0, 0), 3 * K)
    return np.where(mask[..., None], rgb, sm)


def head_top(m, kind):
    h = np.ptp(np.nonzero(m)[0])
    rad = int(h * (0.042 if kind == 'stand' else 0.05))
    k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * rad + 1, 2 * rad + 1))
    o = cv2.morphologyEx(m.astype(np.uint8), cv2.MORPH_OPEN, k)
    lab, n = ndi.label(o)
    if n > 1:
        o = lab == (np.argmax(ndi.sum(o, lab, range(1, n + 1))) + 1)
    ys, xs = np.nonzero(o)
    top = ys.min()
    band = (ys < top + rad * 2)
    return top, xs[band].mean()


def mblur(v, w, s):
    return cv2.GaussianBlur(v * w, (0, 0), s) / np.maximum(cv2.GaussianBlur(w, (0, 0), s), 1e-3)


def to_lin(c): return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
def to_srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)


def figure(rgb, alpha, kind, label, yaw):
    ys, xs = np.nonzero(alpha > 0.5)
    y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    rgb, alpha = rgb[y0:y1, x0:x1], alpha[y0:y1, x0:x1]
    m = alpha > 0.5
    top, hx = head_top(m, kind)
    H = y1 - y0
    stature = (1.72 if label[0] == 'm' else 1.61) - (0.05 if label.endswith('s') else 0)
    body = stature if kind == 'stand' else stature * 0.77
    s = body * PPM / (H - top)
    s = min(s, (CH - FOOT - 8) / H, (CW - 12) / (x1 - x0))
    w, h = round((x1 - x0) * s), round(H * s)
    # Anchor: under the feet when standing, under the hips when seated.
    if kind == 'stand':
        fy, fx = np.nonzero(m[int(H * 0.6):])
        ax = 0.5 * fx.mean() + 0.5 * hx
    else:
        by, bx = np.nonzero(m[int(top + (H - top) * 0.45):int(top + (H - top) * 0.62)])
        ax = np.percentile(bx, 70)
    ox = int(np.clip(CW / 2 - ax * s, 6, CW - 6 - w))
    oy = CH - FOOT - h
    core = cv2.erode((alpha > 0.9).astype(np.uint8), np.ones((3, 3))) > 0
    rgb = bleed(rgb, core)
    C = np.zeros((CH, CW, 3), np.float32); A = np.zeros((CH, CW), np.float32)
    C[oy:oy + h, ox:ox + w] = cv2.resize(rgb, (w, h), interpolation=cv2.INTER_AREA)
    A[oy:oy + h, ox:ox + w] = cv2.resize(alpha, (w, h), interpolation=cv2.INTER_AREA)
    M = A > 0.5
    C = bleed(C, cv2.erode(M.astype(np.uint8), np.ones((3, 3))) > 0)
    anchor = ox + ax * s
    headY = oy + top * s
    headX = ox + hx * s
    bodyH = (H - top) * s

    yy, xx = np.mgrid[0:CH, 0:CW].astype(np.float32)
    up = (CH - FOOT - yy) / PPM            # metres above ground
    side = (xx - anchor) / PPM
    t = (yy - headY) / bodyH               # 0 crown .. 1 soles

    # ---- relief
    d = ndi.distance_transform_edt(M).astype(np.float32) / PPM
    R = np.maximum(ndi.maximum_filter(d, size=int(0.16 * PPM)), 0.02)
    R = np.maximum(cv2.GaussianBlur(R, (0, 0), 6 * K), d + 1e-3)
    q = np.clip(d / R, 0, 1)
    infl = np.sqrt(1 - (1 - q) ** 2) * np.minimum(R, 0.2) * 1.0
    infl = cv2.GaussianBlur(infl, (0, 0), 2.0 * K)
    act = label[1]
    base = np.zeros_like(d)
    hx_m = (headX - anchor) / PPM
    if kind == 'stand':
        # The body is turned toward image left, so the image-right shoulder sits nearer.
        base += np.clip(side - hx_m, -0.3, 0.3) * np.sin(np.radians(yaw)) * 0.6
        chest = np.exp(-(((side - hx_m) / 0.16) ** 2 + ((t - 0.3) / 0.14) ** 2))
        base += 0.04 * chest
        if act in 'kf':
            base += (0.16 if act == 'f' else 0.12) * np.exp(-(((side - hx_m + 0.08) / 0.18) ** 2 + ((t - (0.16 if act == 'f' else 0.3)) / 0.1) ** 2))
        base += 0.05 * np.clip((t - 0.93) / 0.07, 0, 1)
    else:
        # Thighs run forward from the hips; shins drop from the knees.
        lap = np.clip((t - 0.52) / 0.16, 0, 1)
        fwd = np.clip((0.05 - side) / 0.4, 0, 1)
        base += 0.36 * np.maximum(lap * fwd, np.clip((t - 0.7) / 0.1, 0, 1))
        if act in 'kf':
            base += 0.14 * np.exp(-(((side - hx_m + 0.1) / 0.16) ** 2 + ((t - 0.3) / 0.12) ** 2))
        base = cv2.GaussianBlur(base, (0, 0), 5 * K)
    depth = base + infl

    # ---- de-light: remove low-frequency shading that follows the form, keep material colour
    L = to_lin(C)
    lum = L @ np.array([0.2126, 0.7152, 0.0722], np.float32)
    gy, gx = np.gradient(cv2.GaussianBlur(infl, (0, 0), 1.5 * K) * PPM * 1.25)
    N = np.dstack([-gx, gy, np.ones_like(gx)])
    N /= np.linalg.norm(N, axis=2, keepdims=True)
    ll = np.log(lum + 0.02)
    wgt = M.astype(np.float32)
    # Fit a first-order light over the figure within chroma-normalised residuals.
    resid = ll - mblur(ll, wgt, 14 * K)
    X = np.stack([N[..., 0][M], N[..., 1][M], N[..., 2][M] - 0.8], 1)
    coef = np.linalg.lstsq(X, np.clip(resid[M], -0.5, 0.5), rcond=None)[0]
    shade = np.exp(-(N[..., 0] * coef[0] + N[..., 1] * coef[1] + (N[..., 2] - 0.8) * coef[2]) * 0.8)
    L = L * np.clip(shade, 0.8, 1.25)[..., None]
    # Compress highlights into a plausible albedo range and calm saturation.
    lum = (L @ np.array([0.2126, 0.7152, 0.0722], np.float32))[..., None]
    L = lum + (L - lum) * 0.8
    L = L * 0.78
    L = np.where(L > 0.55, 0.55 + (L - 0.55) * 0.5, L)
    C = to_srgb(L)

    # ---- fine relief from folds
    ll = np.log((L @ np.array([0.2126, 0.7152, 0.0722], np.float32)) + 0.03)
    fine = np.clip(mblur(ll, wgt, 1.2 * K) - mblur(ll, wgt, 6 * K), -0.35, 0.35)
    fy_, fx_ = np.gradient(fine * 2.4 * K)
    Nf = np.dstack([N[..., 0] - fx_, N[..., 1] + fy_, N[..., 2]])
    Nf /= np.linalg.norm(Nf, axis=2, keepdims=True)
    Nf = np.where(M[..., None], Nf, np.array([0, 0, 1], np.float32))

    # ---- occlusion: concavities of the relief and of the silhouette
    cav = np.clip((cv2.GaussianBlur(depth, (0, 0), 8 * K) - depth) * 8, 0, 0.5)
    cover = cv2.GaussianBlur(wgt, (0, 0), 10 * K)
    ao = 1 - cav - 0.25 * np.clip(-fine, 0, 0.4) * 2
    ao -= 0.12 * np.clip((cover - 0.75) * 4, 0, 1) * (1 - q)
    ao = np.clip(ao, 0.45, 1)

    # Cavity occlusion travels in the albedo so the shader needs only two samplers.
    C = to_srgb(L * (0.35 + 0.65 * ao)[..., None])
    # Extend normals and a smoothed depth past the silhouette for filtering and coarse grids.
    Nf = bleed(Nf, cv2.erode(M.astype(np.uint8), np.ones((3, 3))) > 0)
    Nf /= np.linalg.norm(Nf, axis=2, keepdims=True)
    ext = bleed(depth[..., None].repeat(3, 2), M)[..., 0]
    depth = cv2.GaussianBlur(ext, (0, 0), 4 * K)
    sh = 0.2 if kind == 'stand' else 0.26
    piv = [[(headX + sgn * 0.17 * PPM - anchor) / PPM, (CH - FOOT - (headY + sh * bodyH)) / PPM] for sgn in (-1, 1)]
    by, bx = np.nonzero(A > 0.05)
    box = [max(0, bx.min() - 4) / CW, max(0, CH - by.max() - 5) / CH, min(CW, bx.max() + 5) / CW, min(CH, CH - by.min() + 4) / CH]

    meta = dict(kind=kind, act=act, senior=label.endswith('s'), yaw=yaw,
                anchor=round(float(anchor / CW), 4), box=[round(float(v), 4) for v in box], height=round(float(bodyH / PPM), 3),
                piv=[[round(float(a), 3), round(float(b), 3)] for a, b in piv])
    return C, A, Nf, depth, meta


def main():
    src, out = sys.argv[1], sys.argv[2]
    os.makedirs(out, exist_ok=True)
    u8 = lambda v: (np.clip(v, 0, 1) * 255 + 0.5).astype(np.uint8)
    items = []
    for name, (kind, yaw, labels) in SHEETS.items():
        img = np.array(Image.open(os.path.join(src, name + '.jpg')).convert('RGB'))
        rgb, alpha = key(img)
        for k, (lab, own) in enumerate(zip(labels.split(), split(alpha))):
            C, A, N, D, meta = figure(rgb, alpha * own, kind, lab, yaw)
            meta['id'] = f'{name}-{k}'
            b = meta['box']
            # Crop to the figure plus a gutter against mip bleeding.
            x0, x1 = max(0, int(b[0] * CW) - 8), min(CW, int(b[2] * CW) + 9)
            y0, y1 = max(0, int((1 - b[3]) * CH) - 8), CH
            x0 -= x0 % 2; y0 -= y0 % 2
            alb = u8(np.dstack([C, A]))[y0:y1, x0:x1]
            nrm = u8(np.dstack([N[..., 0] * 0.5 + 0.5, N[..., 1] * 0.5 + 0.5, (D - DMIN) / (DMAX - DMIN)]))[y0:y1, x0:x1]
            items.append((meta, alb, nrm, x0, y0))
    # Shelf packing, tallest first.
    x = y = shelf = 0
    place = {}
    for i in sorted(range(len(items)), key=lambda i: -items[i][1].shape[0]):
        h, w = items[i][1].shape[:2]
        if x + w > ATLAS_W: x, y, shelf = 0, y + shelf, 0
        place[i] = (x, y); x += (w + 3) & ~3; shelf = max(shelf, (h + 3) & ~3)
    W, H = ATLAS_W, (y + shelf + 7) & ~7
    alb = np.zeros((H, W, 4), np.uint8); alb[..., :3] = 110
    nrm = np.zeros((H, W, 3), np.uint8); nrm[...] = (128, 128, 64)
    for i, (meta, a, n, x0, y0) in enumerate(items):
        px, py = place[i]; h, w = a.shape[:2]
        alb[py:py + h, px:px + w] = a; nrm[py:py + h, px:px + w] = n
        # Origin of the virtual cell in atlas uv.
        meta['at'] = [round((px - x0) / W, 6), round((py - y0) / H, 6)]
    Image.fromarray(alb).save(os.path.join(out, 'albedo.webp'), quality=88, alpha_quality=90, exact=True, method=5)
    Image.fromarray(nrm).resize((W // 2, H // 2), Image.BILINEAR).save(os.path.join(out, 'relief.webp'), quality=92)
    json.dump(dict(size=[CW / W, CH / H], cell=[MW, MH], foot=FOOT / PPM, depth=[DMIN, DMAX], figures=[it[0] for it in items]),
              open(os.path.join(out, 'figures.json'), 'w'), separators=(',', ':'))
    print(len(items), 'figures', W, H)


main()
