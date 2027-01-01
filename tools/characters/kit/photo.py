"""Helpers for the AI-generated source images: loading, matting, de-lighting and sampling.

The images live outside git. KIT_SOURCES names a folder or a .zip holding them."""
import io, os, zipfile
from functools import lru_cache
import numpy as np
from core import *

SOURCES = os.environ.get('KIT_SOURCES', '.cache/studio/internal/characters/sources/kit/kit-r3-sources.zip')
LUM = np.array([0.2126, 0.7152, 0.0722])


def available():
    return os.path.exists(SOURCES)


@lru_cache(None)
def raw(name):
    """sRGB float image."""
    if SOURCES.endswith('.zip'):
        with zipfile.ZipFile(SOURCES) as z:
            im = Image.open(io.BytesIO(z.read(name + '.jpg')))
            return np.asarray(im.convert('RGB'), float) / 255
    return np.asarray(Image.open(os.path.join(SOURCES, name + '.jpg')).convert('RGB'), float) / 255


def load(name):
    return to_lin(raw(name))


def lum(c):
    return c @ LUM


def sample(img, x, y, mode='nearest'):
    """Bilinear lookup at pixel coordinates."""
    x, y = np.broadcast_arrays(x, y)
    co = [y.ravel(), x.ravel()]
    if img.ndim == 2:
        return ndi.map_coordinates(img, co, order=1, mode=mode).reshape(x.shape)
    return np.stack([ndi.map_coordinates(img[..., i], co, order=1, mode=mode).reshape(x.shape) for i in range(img.shape[2])], -1)


def matte(name, tol=0.05):
    im = raw(name)
    bg = np.median(np.concatenate([im[:20, :20].reshape(-1, 3), im[:20, -20:].reshape(-1, 3)]), 0)
    m = np.abs(im - bg).max(-1) > tol
    m = ndi.binary_opening(m, iterations=2)
    return ndi.binary_fill_holes(m)


def mblur(a, m, s):
    """Blur of `a` that only averages where mask m is set."""
    m = np.asarray(m, float)
    w = ndi.gaussian_filter(m, s, mode='nearest')
    if a.ndim == 3:
        v = ndi.gaussian_filter(a * m[..., None], (s, s, 0), mode='nearest')
        return v / np.maximum(w, 1e-6)[..., None]
    return ndi.gaussian_filter(a * m, s, mode='nearest') / np.maximum(w, 1e-6)


def fill(img, m):
    """Extend the masked region outward over everything else."""
    m = np.asarray(m, bool)
    _, (iy, ix) = ndi.distance_transform_edt(~m, return_indices=True)
    out = img[iy, ix]
    soft = ndi.gaussian_filter(out, (6, 6, 0) if img.ndim == 3 else 6)
    d = ss(0, 10, ndi.distance_transform_edt(~m))
    return mix(out, soft, d[..., None] if img.ndim == 3 else d)


def delight(img, skin, ref, s=40, keep=0.25, lim=(0.6, 2.4)):
    """Divide out broad shading estimated over `skin`, leaving `keep` of it. Features outside the
    mask take the correction of the skin around them."""
    L = lum(img)
    sh = mblur(L, skin, s)
    far = mblur(L, skin, s * 3)
    w = ndi.gaussian_filter(np.asarray(skin, float), s)
    sh = mix(far, sh, ss(0.05, 0.4, w))
    gain = np.clip((ref / np.maximum(sh, 1e-4)) ** (1 - keep), *lim)
    return img * gain[..., None]


def hexof(c):
    return '#' + ''.join(f'{int(v * 255 + 0.5):02x}' for v in to_srgb(c))


@lru_cache(None)
def tile(name, n=512):
    """Seamless, flattened fabric tile normalised to mean 1 (luminance ratio and colour ratio)."""
    im = np.asarray(Image.fromarray((raw(name) * 255).astype(np.uint8)).resize((n, n), Image.LANCZOS), float) / 255
    c = to_lin(im)
    c = c / np.maximum(ndi.gaussian_filter(c, (n / 8, n / 8, 0), mode='reflect'), 1e-4)
    # cross-fade with a half-offset copy so the edges wrap
    r = np.roll(c, (n // 2, n // 2), (0, 1))
    t = np.abs(np.linspace(-1, 1, n))
    w = ss(1.0, 0.6, np.maximum(t[:, None], t[None]))[..., None]
    return mix(r, c, w)


def tiled(name, u, v, size):
    T = tile(name)
    n = len(T)
    return sample(T, (u / size * n) % n, (v / size * n) % n, 'grid-wrap')


@lru_cache(None)
def print_tile(name, n=768):
    im = np.asarray(Image.fromarray((raw(name) * 255).astype(np.uint8)).resize((n, n), Image.LANCZOS), float) / 255
    return to_lin(im)


def printed(name, u, v, size):
    """Mirror-repeated print, so no seam or ghosting shows."""
    T = print_tile(name); n = len(T)
    return sample(T, u / size * n, v / size * n, 'mirror')
