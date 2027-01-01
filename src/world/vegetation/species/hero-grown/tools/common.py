"""Image helpers for keying generated foliage off a blue backdrop."""
import numpy as np, cv2
from scipy import ndimage as ndi


def load(p):
    return cv2.cvtColor(cv2.imread(p), cv2.COLOR_BGR2RGB).astype(np.float32) / 255


def key(img):
    """Unmixed colour and alpha for foliage on a blue backdrop."""
    border = np.concatenate([img[:8].reshape(-1, 3), img[:, :8].reshape(-1, 3), img[:, -8:].reshape(-1, 3)])
    bg = np.median(border, 0)
    blue = lambda c: c[..., 2] - np.maximum(c[..., 0], c[..., 1])
    b, b0 = blue(img), blue(bg)
    solid = b < b0 * 0.2
    fg = min(float(np.median(b[solid])), -0.03)
    a = np.clip((b0 * 0.85 - b) / (b0 * 0.85 - (fg + 0.05)), 0, 1)
    a = np.clip((a - 0.15) / 0.75, 0, 1)
    c = np.clip((img - (1 - a[..., None]) * bg) / np.maximum(a[..., None], 0.3), 0, 1)
    c[..., 2] = np.minimum(c[..., 2], np.maximum(c[..., 0], c[..., 1]) * 0.85)
    lab, n = ndi.label(a > 0.3)
    sz = ndi.sum(a > 0.3, lab, range(1, n + 1))
    keep = np.isin(lab, 1 + np.where(sz > 20)[0])
    return c, a * ndi.binary_dilation(keep, iterations=3)


def fill(c, a, thr=0.7):
    idx = ndi.distance_transform_edt(a <= thr, return_distances=False, return_indices=True)
    return c[idx[0], idx[1]]


lin = lambda c: np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
srgb = lambda c: np.where(c <= 0.0031308, c * 12.92, 1.055 * np.maximum(c, 0) ** (1 / 2.4) - 0.055)
LW = np.array([0.2126, 0.7152, 0.0722], np.float32)
