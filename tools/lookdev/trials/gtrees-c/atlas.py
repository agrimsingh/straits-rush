"""Build the textures of the hero garden trees.
python3 tools/lookdev/trials/gtrees-c/atlas.py OUT MASS [ASSETS]
MASS holds the generated crown masses mass-<kind>-0.jpg. Each cell is an upright piece of crown whose natural rim
faces one of ANG (degrees, 0 right and 90 up)."""
import json, math, os, sys
import numpy as np, cv2
from PIL import Image
from scipy import ndimage as ndi

OUT, MASS = sys.argv[1], sys.argv[2]
A = (sys.argv[3] if len(sys.argv) > 3 else 'public/__cursor/assets') + '/vegetation/atlas/'
CELL, COLS = 512, 4
ANG = [-25, 15, 50, 85]
LW = np.array([0.2126, 0.7152, 0.0722], np.float32)
lin = lambda c: np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4).astype(np.float32)
srgb = lambda c: np.where(c <= 0.0031308, c * 12.92, 1.055 * np.maximum(c, 0) ** (1 / 2.4) - 0.055)
R = np.random.default_rng(23)
# family: source mass, mean linear albedo, share of the mass one cell spans, share of dark gaps opened
FAM = {
    'fine': ('rain', (0.068, 0.090, 0.038), 0.55, 0.08),
    'oval': ('angsana', (0.070, 0.090, 0.036), 0.55, 0.1),
    'broad': ('sepetir', (0.062, 0.086, 0.038), 0.55, 0.1),
    'small': ('mahogany', (0.062, 0.086, 0.038), 0.55, 0.06),
}


def fill(c, a, thr=0.6):
    idx = ndi.distance_transform_edt(a <= thr, return_distances=False, return_indices=True)
    return c[idx[0], idx[1]]


def mass(name, target):
    """Key a generated crown mass off its blue backdrop."""
    img = np.asarray(Image.open(f'{MASS}/mass-{name}-0.jpg').convert('RGB'), np.float32) / 255
    border = np.concatenate([img[:8].reshape(-1, 3), img[:, :8].reshape(-1, 3), img[:, -8:].reshape(-1, 3)])
    bg = np.median(border, 0)
    blue = lambda c: c[..., 2] - np.maximum(c[..., 0], c[..., 1])
    b, b0 = blue(img), blue(bg)
    fg = min(float(np.median(b[b < b0 * 0.2])), -0.03)
    a = np.clip((np.clip((b0 * 0.85 - b) / (b0 * 0.85 - (fg + 0.05)), 0, 1) - 0.15) / 0.75, 0, 1)
    c = np.clip((img - (1 - a[..., None]) * bg) / np.maximum(a[..., None], 0.3), 0, 1)
    c[..., 2] = np.minimum(c[..., 2], np.maximum(c[..., 0], c[..., 1]) * 0.85)
    lab, n = ndi.label(a > 0.3)
    sz = ndi.sum(a > 0.3, lab, range(1, n + 1))
    a = a * ndi.binary_dilation(np.isin(lab, 1 + np.where(sz > 20)[0]), iterations=3)
    c = lin(c); m = a > 0.8
    c *= np.array(target, np.float32) / c[m].mean(0)
    l = c @ LW; w = (a > 0.5).astype(np.float32); sig = c.shape[0] / 14
    low = cv2.GaussianBlur(l * w, (0, 0), sig) / (cv2.GaussianBlur(w, (0, 0), sig) + 1e-3)
    c *= np.clip(((l[m].mean()) / (low + 1e-4)) ** 0.7, 0.6, 1.8)[..., None]
    return c, a.astype(np.float32)


def noise(sig):
    n = ndi.gaussian_filter(R.normal(size=(CELL, CELL)), sig)
    return (n / n.std()).astype(np.float32)


def section(c, a, ang, span, gaps):
    ys, xs = np.nonzero(a[::4, ::4] > 0.5); ys, xs = ys * 4.0, xs * 4.0
    x0, x1 = np.percentile(xs, [1, 99]); y0, y1 = np.percentile(ys, [1, 99])
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    d = np.array([math.cos(ang), -math.sin(ang)])
    along = (xs - cx) * d[0] + (ys - cy) * d[1]; across = -(xs - cx) * d[1] + (ys - cy) * d[0]
    sp = max(x1 - x0, y1 - y0) * span
    rim = np.percentile(along[np.abs(across) < sp * 0.3], 98)
    ctr = np.array([cx, cy]) + d * (rim - sp * 0.38)
    M = cv2.getRotationMatrix2D(tuple(ctr), 0, CELL / sp); M[:, 2] += (CELL / 2 - ctr[0], CELL / 2 - ctr[1])
    C = cv2.warpAffine(c * a[..., None], M, (CELL, CELL), flags=cv2.INTER_CUBIC)
    A_ = np.clip(cv2.warpAffine(a, M, (CELL, CELL)), 0, 1)
    C = np.clip(C / np.maximum(A_[..., None], 1e-3), 0, 1)
    gy, gx = (np.mgrid[0:CELL, 0:CELL] / CELL - 0.5) * 2
    nz = noise(22)
    lum = C @ LW
    m = A_ > 0.5
    rel = np.clip(lum / lum[m].mean() - 1, -0.8, 1.2) * m
    crease = np.clip(cv2.GaussianBlur(rel, (0, 0), 1.2) - cv2.GaussianBlur(rel, (0, 0), 12), -0.6, 0.6)
    t = gx * d[0] - gy * d[1]
    q = np.hypot(gx, gy) - 0.3 * np.clip(t, 0, 1) + 0.16 * nz - 0.5 * crease
    keep = np.clip((0.72 - q) * 12, 0, 1) * np.clip((0.93 - np.hypot(gx, gy) + 0.08 * nz) * 15, 0, 1)
    keep *= np.clip((0.97 - np.maximum(abs(gx), abs(gy))) * 30, 0, 1)
    # Open gaps between sprays where the mass is darkest, so light and sky pass through.
    w = m.astype(np.float32)
    spray = cv2.GaussianBlur(rel, (0, 0), 3) / (cv2.GaussianBlur(w, (0, 0), 3) + 1e-3) + 0.2 * noise(14) + 0.8 * crease
    inner = (A_ * keep) > 0.5
    thr = np.quantile(spray[inner], gaps)
    keep *= np.clip((spray - thr) * 14 + 0.5, 0, 1)
    A_ = (A_ * keep).astype(np.float32)
    lab, n = ndi.label(A_ > 0.5)
    if n:
        sz = ndi.sum(A_ > 0.5, lab, range(1, n + 1))
        A_ = A_ * ndi.binary_dilation(np.isin(lab, 1 + np.where(sz > 60)[0]), iterations=2)
    h = cv2.GaussianBlur(rel, (0, 0), 2.5)
    dx, dy = cv2.Sobel(h, cv2.CV_32F, 1, 0), cv2.Sobel(h, cv2.CV_32F, 0, 1)
    k = 0.16 / (dx.std() + 1e-6)
    return C, A_.astype(np.float32), np.dstack([0.5 - dx * k, 0.5 + dy * k, np.clip(0.78 + rel * 0.35, 0.35, 1), np.clip(0.6 + rel * 0.4, 0.15, 1)]).astype(np.float32)


N = CELL * COLS
alb = np.zeros((N, N, 4), np.float32); srf = np.zeros((N, N, 4), np.float32)
meta = {'ang': ANG, 'rows': {}, 'cover': {}}
for r, (name, (ms, target, span, gaps)) in enumerate(FAM.items()):
    mc, ma = mass(ms, target)
    cov = []
    for i, ang in enumerate(ANG):
        c, a, s = section(mc, ma, math.radians(ang + R.uniform(-6, 6)), span, gaps)
        m = a > 0.5
        c *= np.array(target, np.float32) / c[m].mean(0)
        c = fill(c, a)
        # Crisp up the leaf edges a little.
        c = np.clip(c + 0.6 * (c - cv2.GaussianBlur(c, (0, 0), 2.0)), 0, 1)
        s = fill(s, a)
        y, x = r * CELL, i * CELL
        alb[y:y + CELL, x:x + CELL] = np.dstack([srgb(np.clip(c, 0, 1)), a])
        srf[y:y + CELL, x:x + CELL] = s
        cov.append(float(m.mean()))
    meta['rows'][name] = r; meta['cover'][name] = round(sum(cov) / len(cov), 3)
    print(name, meta['cover'][name])

os.makedirs(OUT, exist_ok=True)
u8 = lambda v: (np.clip(v, 0, 1) * 255 + 0.5).astype(np.uint8)
Image.fromarray(u8(alb)).save(f'{OUT}/leaves.webp', quality=90, exact=True, method=4)
srf[..., 3] = np.maximum(srf[..., 3], 0.04)
Image.fromarray(u8(cv2.resize(srf, (N // 2, N // 2), interpolation=cv2.INTER_AREA))).save(f'{OUT}/leaves-s.webp', quality=88, exact=True, method=4)
# Bark: rough fissured bark above smoother mottled bark.
for kind, name in (('albedo', 'bark'), ('surface', 'bark-s')):
    t = [np.asarray(Image.open(A + b + f'.{kind}.webp').convert('RGBA').resize((1024, 1024)), np.float32) / 255 for b in ('hero-d/bark', 'hero-d-flame/bark')]
    if kind == 'albedo':
        for j, tgt in enumerate(((0.10, 0.086, 0.072), (0.11, 0.098, 0.085))):
            c = lin(t[j][..., :3]); c = c * np.array(tgt, np.float32) / c.reshape(-1, 3).mean(0)
            l = c @ LW; lm = l.mean()
            c = c * ((lm * (l / lm + 1e-3) ** 1.35) / (l + 1e-5))[..., None]
            t[j][..., :3] = srgb(np.clip(c, 0, 1))
    if kind == 'surface': t = [cv2.resize(x, (512, 512), interpolation=cv2.INTER_AREA) for x in t]
    for x in t: x[..., 3] = np.maximum(x[..., 3], 0.04)
    Image.fromarray(u8(np.concatenate(t, 0))).save(f'{OUT}/{name}.webp', quality=88, exact=True, method=4)
json.dump(meta, open(f'{OUT}/atlas.json', 'w'))
