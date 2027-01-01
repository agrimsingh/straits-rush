"""Quick software clay renders for sculpting iteration (no browser needed)."""
import numpy as np
from numba import njit
from PIL import Image


@njit(cache=True)
def raster(P, f, W, H):
    zb = np.full((H, W), 1e9)
    tri = np.full((H, W), -1, np.int64)
    bary = np.zeros((H, W, 3))
    for i in range(f.shape[0]):
        a, b, c = P[f[i, 0]], P[f[i, 1]], P[f[i, 2]]
        x0 = max(int(min(a[0], b[0], c[0])), 0); x1 = min(int(max(a[0], b[0], c[0])) + 1, W - 1)
        y0 = max(int(min(a[1], b[1], c[1])), 0); y1 = min(int(max(a[1], b[1], c[1])) + 1, H - 1)
        den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if abs(den) < 1e-12:
            continue
        for y in range(y0, y1 + 1):
            for x in range(x0, x1 + 1):
                px, py = x + 0.5, y + 0.5
                w0 = ((b[1] - c[1]) * (px - c[0]) + (c[0] - b[0]) * (py - c[1])) / den
                w1 = ((c[1] - a[1]) * (px - c[0]) + (a[0] - c[0]) * (py - c[1])) / den
                w2 = 1 - w0 - w1
                if w0 >= -1e-6 and w1 >= -1e-6 and w2 >= -1e-6:
                    z = w0 * a[2] + w1 * b[2] + w2 * c[2]
                    if z < zb[y, x]:
                        zb[y, x] = z; tri[y, x] = i
                        bary[y, x, 0] = w0; bary[y, x, 1] = w1; bary[y, x, 2] = w2
    return zb, tri, bary


def render(m, target, size, az=0, el=0, px=480, col=None):
    a, e = np.radians([az, el])
    back = np.array([np.sin(a) * np.cos(e), np.sin(e), -np.cos(a) * np.cos(e)])
    right = np.cross([0, 1, 0], back); right /= np.linalg.norm(right)
    up = np.cross(back, right)
    R = np.stack([right, up, back])
    q = (m.v - np.asarray(target)) @ R.T
    P = np.stack([(q[:, 0] / size + 0.5) * px, (0.5 - q[:, 1] / size) * px, -q[:, 2]], 1)
    _, tri, bary = raster(P, m.f.astype(np.int64), px, px)
    img = np.full((px, px, 3), 0.32)
    mask = tri >= 0
    F = m.f[tri[mask]]; B = bary[mask]
    n = norm3((m.normals()[F] * B[..., None]).sum(1) @ R.T)
    L = norm3(np.array([-0.5, 0.6, 0.65]))
    dif = np.clip(n @ L, 0, 1)
    h = norm3(L + [0, 0, 1])
    spec = np.clip(n @ h, 0, 1) ** 40 * 0.25
    rim = np.clip(n @ norm3(np.array([0.8, 0.2, -0.3])), 0, 1) * 0.25
    base = np.array([0.62, 0.6, 0.58]) if col is None else (col[F] * B[..., None]).sum(1)
    c = base * (0.18 + 0.85 * dif[:, None] + 0.1 * n[:, 1:2]) + spec[:, None] + rim[:, None]
    img[mask] = c
    return Image.fromarray((np.clip(img, 0, 1) ** (1 / 1.6) * 255).astype(np.uint8))


def norm3(a):
    return a / np.maximum(np.linalg.norm(a, axis=-1, keepdims=True), 1e-9)


def sheet(m, target, size, path, views=((0, 0), (40, 8), (90, 0), (20, 60)), col=None, px=480, cols=4):
    ims = [render(m, target, size, az, el, px, col) for az, el in views]
    rows = (len(ims) + cols - 1) // cols
    out = Image.new('RGB', (px * cols, px * rows))
    for i, im in enumerate(ims):
        out.paste(im, ((i % cols) * px, (i // cols) * px))
    out.save(path, quality=90)
