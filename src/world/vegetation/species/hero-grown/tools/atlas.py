"""Build the shared foliage atlas: upright sections cut from the rims of generated masses of crown."""
import glob, json, math, os
import numpy as np, cv2
from PIL import Image
from scipy import ndimage as ndi
from common import load, key, fill, lin, srgb, LW

CELL, COLS, PER = 512, 4, 4
# Share of the source mass's width one section spans.
SPAN = 0.6
# Rim direction of each section in degrees, 0 right and 90 up. Cards mirror them for the left side.
ANG = [-10, 22, 52, 82]
# Foliage family: (source crowns, target mean linear albedo).
FAMILIES = {
    'dense': ('mahogany', (0.058, 0.076, 0.036)),
    'drooping': ('angsana', (0.066, 0.084, 0.037)),
    'open': ('sepetir', (0.062, 0.080, 0.037)),
    'fine': ('rain', (0.064, 0.082, 0.038)),
}
LOOK = {'fill': 1.7, 'translucency': 1.0, 'normal': 0.8, 'specular': 0.6, 'wrap': 0.8, 'contact': 1.0}

def tone(c, a, target):
    L = lin(c)
    m = a > 0.8
    mean = L[m].mean(0)
    L = L * (np.array(target, np.float32) / mean)
    l = (L @ LW)[..., None]
    # Remove the broad light falloff across the crown; the engine supplies it.
    w = (a > 0.5).astype(np.float32)
    sig = c.shape[0] / 14
    low = cv2.GaussianBlur(l[..., 0] * w, (0, 0), sig) / (cv2.GaussianBlur(w, (0, 0), sig) + 1e-3)
    avg = (L[m] @ LW).mean()
    L = L * np.clip((avg / (low + 1e-4)) ** 0.7, 0.6, 1.8)[..., None]
    return np.clip(srgb(np.clip(L, 0, 1)), 0, 1).astype(np.float32)


def crown(path, target):
    c, a = key(load(path))
    g = (c[..., 1] - c[..., 0]) / (c[..., 1] + 0.03)
    leaf = np.clip((g + 0.04) / 0.06, 0, 1)
    leaf = cv2.GaussianBlur(leaf * a, (0, 0), 2) / (cv2.GaussianBlur(a, (0, 0), 2) + 1e-3)
    a = a * np.clip(leaf * 1.6, 0, 1)
    return tone(c, a, target), a


def section(c, a, ang, R):
    """Cut an upright piece of crown whose natural rim faces `ang`."""
    ys, xs = np.nonzero(a[::4, ::4] > 0.5); ys, xs = ys * 4.0, xs * 4.0
    x0, x1 = np.percentile(xs, [1, 99]); y0, y1 = np.percentile(ys, [1, 99])
    cx, cy, rx, ry = (x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2, (y1 - y0) / 2
    d = np.array([math.cos(ang), -math.sin(ang)])
    along = (xs - cx) * d[0] + (ys - cy) * d[1]
    across = -(xs - cx) * d[1] + (ys - cy) * d[0]
    span = max(rx, ry) * 2 * SPAN
    rim = np.percentile(along[np.abs(across) < span * 0.3], 98)
    ctr = np.array([cx, cy]) + d * (rim - span * 0.36)
    k = CELL / span
    M = cv2.getRotationMatrix2D(tuple(ctr), 0, k)
    M[:, 2] += (CELL / 2 - ctr[0], CELL / 2 - ctr[1])
    C = cv2.warpAffine(c * a[..., None], M, (CELL, CELL), flags=cv2.INTER_CUBIC)
    A = np.clip(cv2.warpAffine(a, M, (CELL, CELL), flags=cv2.INTER_LINEAR), 0, 1)
    C = np.clip(C / np.maximum(A[..., None], 1e-3), 0, 1)
    # Ragged inner cut that follows the dark creases between sprays.
    gy, gx = (np.mgrid[0:CELL, 0:CELL] / CELL - 0.5) * 2
    nz = ndi.gaussian_filter(R.normal(size=(CELL, CELL)), 22); nz /= nz.std()
    lum = C @ LW
    crease = np.clip((lum - cv2.GaussianBlur(lum, (0, 0), 10)) * 5, -0.6, 0.6)
    t = gx * d[0] - gy * d[1]
    q = np.hypot(gx, gy) - 0.3 * np.clip(t, 0, 1) + 0.14 * nz - 0.4 * crease
    keep = np.clip((0.74 - q) * 12, 0, 1) * np.clip((0.95 - np.hypot(gx, gy) + 0.1 * nz) * 15, 0, 1)
    e = np.clip((0.97 - np.maximum(abs(gx), abs(gy))) * 30, 0, 1)
    return C, A * keep * e


def build(src, out, look=LOOK):
    R = np.random.default_rng(7)
    n = CELL * COLS
    A = np.zeros((n, n, 4), np.float32); S = np.zeros((n, n, 4), np.float32)
    cells = {}
    for r, (fam, (name, target)) in enumerate(FAMILIES.items()):
        crowns = [crown(p, target) for p in sorted(glob.glob(f'{src}/mass-{name}-*.jpg'))]
        for i in range(PER):
            c, a = section(*crowns[i % len(crowns)], math.radians(ANG[i] + R.uniform(-6, 6)), R)
            c = fill(c, a, 0.6)
            y, x = r * CELL, i * CELL
            A[y:y + CELL, x:x + CELL] = np.dstack([c, a])
            # Relief, micro occlusion and translucency follow the photograph's own light and shade.
            l = c @ LW
            m = l[a > 0.5].mean()
            rel = np.clip(l / m - 1, -0.8, 1.2)
            h = cv2.GaussianBlur(rel, (0, 0), 2.5)
            gx, gy = cv2.Sobel(h, cv2.CV_32F, 1, 0), cv2.Sobel(h, cv2.CV_32F, 0, 1)
            k = 0.16 / (gx.std() + 1e-6)
            S[y:y + CELL, x:x + CELL] = np.dstack([0.5 - gx * k, 0.5 + gy * k, np.clip(0.78 + rel * 0.35, 0.3, 1), np.clip(0.62 + rel * 0.4, 0.15, 1)])
            cells[f'{fam}{i}'] = {'rect': [i / COLS, 1 - (r + 1) / COLS, (i + 1) / COLS, 1 - r / COLS], 'pivot': [0.5, 0.5], 'sizeM': [3, 3]}
    os.makedirs(out, exist_ok=True)
    u8 = lambda v: (np.clip(v, 0, 1) * 255 + 0.5).astype(np.uint8)
    Image.fromarray(u8(A)).save(f'{out}/leaves.albedo.webp', quality=92, exact=True, method=4)
    Image.fromarray(u8(S)).save(f'{out}/leaves.surface.webp', quality=90, exact=True, method=4)
    mean = lin(A[A[..., 3] > 0.5][:, :3]).mean(0)
    json.dump({'id': 'hero-grown/leaves', 'kind': 'foliage', 'size': [n, n], 'roughness': 0.68, 'cells': cells,
               'meanAlbedo': [round(float(v), 4) for v in mean], 'hero': look}, open(f'{out}/leaves.json', 'w'))
