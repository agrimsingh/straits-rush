"""Image helpers shared by the hero material tools."""
import os
import cv2
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter
import fetch

WORK, HIGH = fetch.WORK, fetch.HIGH


def lin(c):
    c = np.asarray(c, np.float32)
    return np.where(c <= 0.04045, c / 12.92, ((np.maximum(c, 0) + 0.055) / 1.055) ** 2.4).astype(np.float32)


def srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055).astype(np.float32)


def lum(c):
    return c[..., 0] * 0.2126 + c[..., 1] * 0.7152 + c[..., 2] * 0.0722


def hexc(h):
    return lin([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)])


def load(path, n, gray=False):
    im = Image.open(path)
    if im.mode in ('I;16', 'I'):
        a = np.asarray(im, np.float32) / 65535
        a = a if gray else np.repeat(a[..., None], 3, -1)
    else:
        a = np.asarray(im.convert('L' if gray else 'RGB'), np.float32) / 255
    return resize(a, n)


def resize(a, n):
    if a.shape[0] == n and a.shape[1] == n: return a
    return cv2.resize(a, (n, n), interpolation=cv2.INTER_AREA if a.shape[0] > n else cv2.INTER_CUBIC)


def blur(a, s, mode='wrap'):
    sig = (s, s) if np.isscalar(s) else s
    if HIGH and mode == 'wrap' and min(sig) >= 32 and a.shape[0] == a.shape[1] and a.shape[0] % 8 == 0:
        n = a.shape[0]; f = 8  # wide blurs are smooth enough to compute on a coarser grid
        small = gaussian_filter(resize(np.ascontiguousarray(a, np.float32), n // f), tuple(v / f for v in sig) + ((0,) if a.ndim == 3 else ()), mode=mode)
        pad = np.pad(small, ((2, 2), (2, 2)) + ((0, 0),) * (a.ndim - 2), mode='wrap')
        return cv2.resize(pad, (n + 4 * f, n + 4 * f), interpolation=cv2.INTER_CUBIC)[2 * f:-2 * f, 2 * f:-2 * f]
    return gaussian_filter(a, sig + ((0,) if a.ndim == 3 else ()), mode=mode)


def norm01(a, lo=1, hi=99):
    l, h = np.percentile(a, [lo, hi])
    return np.clip((a - l) / max(h - l, 1e-6), 0, 1).astype(np.float32)


def height_normal(h, k):
    """OpenGL tangent-space xy from a height field."""
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * k
    dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * k
    n = np.stack([-dx, dy, np.ones_like(h)], -1)
    return n[..., :2] / np.linalg.norm(n, axis=-1, keepdims=True)


def to8(a):
    return (np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)


def save(a, path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    Image.fromarray(to8(a)).save(path, compress_level=1)
    return path


def mean3(a):
    return [round(float(v), 4) for v in a.reshape(-1, 3).mean(0)]
