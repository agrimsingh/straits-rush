"""Turns photographs of a building into de-lit PBR maps for the per-site hero atlas.

Images are float32 HxWx3 arrays in 0..1, sRGB encoded, top row first.
Needs numpy, Pillow and opencv-python-headless.
"""
import json
import os
import re

import cv2
import numpy as np
from PIL import Image, ImageOps

Image.MAX_IMAGE_PIXELS = None


def check_license(lic):
    """Only CC0 and CC BY photos may become textures."""
    s = (lic or '').strip().lower().replace('-', ' ')
    if re.fullmatch(r'cc0( 1\.0)?', s) or re.fullmatch(r'cc by( \d(\.\d)?)?( [a-z]{2,})?', s) and ' sa' not in s and ' nc' not in s and ' nd' not in s:
        return lic
    raise ValueError(f'license {lic!r} is not CC0 or CC BY')


def load(path):
    im = ImageOps.exif_transpose(Image.open(path)).convert('RGB')
    return np.asarray(im, np.float32) / 255


def save(path, img, quality=92):
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    a = (np.clip(img, 0, 1) * 255 + 0.5).astype(np.uint8)
    if a.ndim == 3:
        a = a[..., ::-1] if a.shape[2] == 3 else a[..., [2, 1, 0, 3]]
    cv2.imwrite(str(path), a, [cv2.IMWRITE_JPEG_QUALITY, quality] if str(path).lower().endswith(('.jpg', '.jpeg')) else [])


def to_lin(c):
    c = np.asarray(c, np.float32)
    return np.where(c <= 0.04045, c / 12.92, ((np.maximum(c, 0) + 0.055) / 1.055) ** 2.4)


def to_srgb(c):
    c = np.clip(np.asarray(c, np.float32), 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)


def rgb(h):
    return np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)], np.float32)


def lum(img):
    return img[..., 0] * 0.2126 + img[..., 1] * 0.7152 + img[..., 2] * 0.0722


def resize(img, w, h):
    up = w > img.shape[1] or h > img.shape[0]
    return cv2.resize(img, (int(w), int(h)), interpolation=cv2.INTER_CUBIC if up else cv2.INTER_AREA)


def blur(img, sx, sy=None, wrap=False):
    sy = sx if sy is None else sy
    if not wrap:
        return cv2.GaussianBlur(img, (0, 0), max(sx, 0.1), sigmaY=max(sy, 0.1), borderType=cv2.BORDER_REFLECT)
    px, py = min(int(sx * 3) + 1, img.shape[1]), min(int(sy * 3) + 1, img.shape[0])
    pad = ((py, py), (px, px)) + (((0, 0),) if img.ndim == 3 else ())
    p = cv2.GaussianBlur(np.pad(img, pad, mode='wrap'), (0, 0), max(sx, 0.1), sigmaY=max(sy, 0.1))
    return p[py:-py, px:-px]


def rectify(img, quad, size):
    """Warp the quad (top-left, top-right, bottom-right, bottom-left) to a frontal (w, h) rectangle."""
    w, h = size
    M = cv2.getPerspectiveTransform(np.float32(quad), np.float32([[0, 0], [w, 0], [w, h], [0, h]]))
    return np.clip(cv2.warpPerspective(img, M, (w, h), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REFLECT), 0, 1)


def delight(img, target=None, sigma=0.25, keep=0.3, gain=1.0, chroma=0.3):
    """Divide out low-frequency illumination.

    sigma: scale of the removed lighting as a share of the shorter side.
    keep: share of that low-frequency variation left in.
    gain: contrast of the remaining detail. chroma: share of the photo's colour variation kept.
    target: '#rrggbb' or sRGB triple for the mean albedo.
    """
    L = np.maximum(to_lin(img), 1e-3)
    s = max(2.0, sigma * min(img.shape[:2]))
    logL = np.log(L)
    low = blur(logL, s)
    mean = logL.reshape(-1, 3).mean(0)
    d = (logL - low) * gain + (low - mean) * keep
    g = d.mean(-1, keepdims=True)
    d = g + (d - g) * chroma
    base = np.log(to_lin(rgb(target) if isinstance(target, str) else target)) if target is not None else mean
    return to_srgb(np.exp(base + np.clip(d, -1.5, 1.0)))


def inpaint(img, mask, r=5):
    a = (np.clip(img, 0, 1) * 255).astype(np.uint8)
    return cv2.inpaint(a, (np.asarray(mask) > 0.5).astype(np.uint8) * 255, r, cv2.INPAINT_TELEA).astype(np.float32) / 255


def seamless(img, axes=(0, 1), band=0.25):
    """Cross-fade with a half-shifted copy so opposite edges meet."""
    out = img
    for ax in axes:
        n = out.shape[ax]
        t = np.abs(np.linspace(-1, 1, n, dtype=np.float32))
        w = np.clip((t - (1 - band * 2)) / (band * 2), 0, 1)
        w = w * w * (3 - 2 * w)
        shape = [1] * out.ndim
        shape[ax] = n
        w = w.reshape(shape)
        sh = np.roll(out, n // 2, axis=ax)
        m = out.mean((0, 1))
        # keep contrast through the blend
        out = m + ((out - m) * (1 - w) + (sh - m) * w) / np.sqrt((1 - w) ** 2 + w ** 2)
    return out


def mirror_tile(img):
    """Wrap horizontally by mirroring, for panoramas and strips."""
    return np.concatenate([img, img[:, ::-1]], 1)


def normal_from_height(h, strength=1.0, wrap=False):
    """OpenGL tangent normal (+Y up the image) from a height field in pixel units."""
    mode = 'wrap' if wrap else 'edge'
    p = np.pad(h, 1, mode=mode)
    dx = (p[1:-1, 2:] - p[1:-1, :-2]) * 0.5 * strength
    dy = (p[2:, 1:-1] - p[:-2, 1:-1]) * 0.5 * strength
    n = np.stack([-dx, dy, np.ones_like(h)], -1)
    return n / np.linalg.norm(n, axis=-1, keepdims=True) * 0.5 + 0.5


def derive(albedo, rough=0.5, metal=0.0, height=None, relief=1.0, rough_var=0.08, ao=None, wrap=False):
    """Roughness, occlusion and normal from de-lit detail. Darker detail reads as grime: rougher and less metallic."""
    g = lum(albedo)
    s = max(2.0, min(g.shape) / 16)
    d = g - blur(g, s, wrap=wrap)
    d = d / (d.std() + 1e-4)
    d = np.clip(d, -3, 3) / 3
    h = d * 0.6 * relief + (0 if height is None else height)
    r = np.clip(rough - d * rough_var, 0.04, 1)
    m = np.clip(metal + np.minimum(d, 0) * 0.15 * (np.asarray(metal) > 0), 0, 1) * np.ones_like(g)
    o = np.clip(1 + np.minimum(d, 0) * 0.25, 0, 1) if ao is None else ao
    return normal_from_height(h, 1.0, wrap), np.stack([o, r, m], -1).astype(np.float32)


def detail(img, sigma=0.25, keep=0.5, chroma=0.3):
    """Log-domain detail of a de-lit photo, centred on zero. Multiply a base colour by exp(detail)."""
    L = np.log(np.maximum(to_lin(img), 1e-3))
    low = blur(L, max(2.0, sigma * min(img.shape[:2])))
    d = (L - low) + (low - L.reshape(-1, 3).mean(0)) * keep
    g = d.mean(-1, keepdims=True)
    return (g + (d - g) * chroma).astype(np.float32)


def norm(x):
    """Zero mean, unit deviation."""
    return ((x - x.mean()) / (x.std() + 1e-6)).astype(np.float32)


def harvest(d, cols, rows, inset=0.12):
    """Cut the interiors of a cols x rows grid of panels out of a rectified patch."""
    h, w = d.shape[:2]
    out = []
    for j in range(rows):
        for i in range(cols):
            x0, x1 = (i + inset) * w / cols, (i + 1 - inset) * w / cols
            y0, y1 = (j + inset) * h / rows, (j + 1 - inset) * h / rows
            out.append(d[int(y0):int(y1), int(x0):int(x1)])
    return out


def cladding(panels, cols, rows, cell, base, tone=0.04, inner=0.03, joint=1.5, joint_dark=0.45, rough=0.4, metal=0.0,
             rough_var=0.04, tilt=0.02, bow=0.015, grain=None, streak=None, seed=1, hjoint=True, vjoint=True, groove=1.0):
    """Re-lay harvested photo panels on a clean, tileable grid with crisp joints.

    panels: log detail patches from `harvest`. cell: (w, h) pixels of one panel.
    tone / inner: deviation of per-panel tone and of the detail inside each panel.
    joint: half width in pixels. groove: depth of the joint in the normal and occlusion maps. tilt / bow: per-panel slope that breaks up reflections.
    grain, streak: optional HxW fields (zero-centred log detail, and 0..1 grime) over the whole tile.
    Returns albedo, normal, orm.
    """
    rng = np.random.default_rng(seed)
    cw, ch = cell
    W, H = cw * cols, ch * rows
    means = np.array([p.reshape(-1, 3).mean(0) for p in panels])
    sd = lum(means).std() + 1e-6
    isd = np.mean([lum(p).std() for p in panels]) + 1e-6
    D = np.zeros((H, W, 3), np.float32)
    R = np.zeros((H, W), np.float32)
    N = np.zeros((H, W, 2), np.float32)
    yy, xx = np.mgrid[0:ch, 0:cw].astype(np.float32)
    u, v = (xx + 0.5) / cw * 2 - 1, (yy + 0.5) / ch * 2 - 1
    for j in range(rows):
        for i in range(cols):
            k = rng.integers(len(panels))
            p = panels[k] - means[k]
            if rng.random() < 0.5:
                p = p[:, ::-1]
            t = np.clip((means[k] - means.mean(0)) / sd, -1.6, 1.6)
            sl = (slice(j * ch, (j + 1) * ch), slice(i * cw, (i + 1) * cw))
            D[sl] = np.clip(resize(np.ascontiguousarray(p), cw, ch) / isd, -3, 3) * inner + t * tone
            R[sl] = rng.normal(0, rough_var)
            b = bow * rng.uniform(-1, 1)
            N[sl][..., 0] = rng.normal(0, tilt) + u * b
            N[sl][..., 1] = rng.normal(0, tilt) - v * b
    if grain is not None:
        D += grain[..., None]
    g = np.zeros((H, W), np.float32) if streak is None else streak
    # distance to the nearest joint, in pixels
    dx = np.minimum(xx + 0.5, cw - xx - 0.5) if vjoint else np.full_like(xx, 1e3)
    dy = np.minimum(yy + 0.5, ch - yy - 0.5) if hjoint else np.full_like(xx, 1e3)
    dist = np.tile(np.minimum(dx, dy), (rows, cols))
    J = np.clip(joint + 0.5 - dist, 0, 1) if joint > 0 else np.zeros_like(dist)
    edge = np.exp(-np.maximum(dist - joint, 0) / max(2.0, joint * 3))
    col = to_lin(rgb(base) if isinstance(base, str) else base)
    A = col * np.exp(D) * (1 - g[..., None] * np.float32([0.3, 0.31, 0.34])) * (1 - J[..., None] * joint_dark) * (1 - edge[..., None] * 0.06 * groove)
    hgt = np.clip((dist - joint * 0.5) / max(joint * 1.5, 1), 0, 1) * joint * 1.2 * groove
    n = normal_from_height(hgt.astype(np.float32), 1.0, True) * 2 - 1
    n[..., :2] += N
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    dl = lum(D)
    r = np.clip(rough + R + g * 0.2 - dl * 0.5 + J * 0.3, 0.05, 1)
    m = np.clip(metal * (1 - g * 0.5) * (1 - J), 0, 1)
    o = 1 - (J * 0.5 + edge * 0.1) * groove
    return to_srgb(A), n * 0.5 + 0.5, np.stack([o, r, m], -1).astype(np.float32)


def load_hdr(path):
    """Linear RGB from a Radiance .hdr."""
    return cv2.imread(str(path), cv2.IMREAD_ANYDEPTH | cv2.IMREAD_COLOR)[..., ::-1].copy()


def tonemap(lin, exposure=1.0):
    x = np.maximum(lin * exposure, 0)
    return to_srgb(x / (1 + x * 0.6) * 1.2)


def wrap_x(img, band=0.08):
    """Make a strip wrap horizontally by overlapping its ends."""
    n = max(2, int(img.shape[1] * band))
    w = np.linspace(0, 1, n, dtype=np.float32).reshape((1, n) + (1,) * (img.ndim - 2))
    out = img[:, :-n].copy()
    out[:, :n] = img[:, -n:] * (1 - w) + img[:, :n] * w
    return out


class Atlas:
    """Shelf-packs named tiles with wrapped gutters. Regions come back in the atlas convention (v up)."""

    def __init__(self, size=2048, pad=8, height=None):
        self.w, self.h, self.pad = size, height or size, pad
        self.tiles = []

    def add(self, name, albedo, normal=None, orm=None, wrap=True):
        h, w = albedo.shape[:2]
        if normal is None:
            normal = np.broadcast_to(np.float32([0.5, 0.5, 1]), (h, w, 3))
        if orm is None:
            orm = np.broadcast_to(np.float32([1, 0.6, 0]), (h, w, 3))
        self.tiles.append((name, [np.asarray(t, np.float32) for t in (albedo, normal, orm)], wrap))

    def write(self, out, prefix, strips=()):
        """`strips`: (name, image) full-width colour bands placed below the tiles, for glazing that shares the albedo."""
        p = self.pad
        gh = sum(im.shape[0] + 2 * p for _, im in strips)
        maps = [np.zeros((self.h, self.w, 3), np.float32) + np.float32(c) for c in ((0.5, 0.5, 0.5), (0.5, 0.5, 1), (1, 0.6, 0))]
        regions, x, y, row = {}, 0, 0, 0
        for name, t, wrap in sorted(self.tiles, key=lambda q: -q[1][0].shape[0]):
            h, w = t[0].shape[:2]
            if x + w + 2 * p > self.w:
                x, y, row = 0, y + row, 0
            if y + h + 2 * p > self.h - gh:
                raise ValueError(f'atlas full at {name}')
            for M, im in zip(maps, t):
                M[y:y + h + 2 * p, x:x + w + 2 * p] = np.pad(im, ((p, p), (p, p), (0, 0)), mode='wrap' if wrap else 'edge')
            regions[name] = [round(v, 6) for v in ((x + p) / self.w, 1 - (y + p + h) / self.h, (x + p + w) / self.w, 1 - (y + p) / self.h)]
            x += w + 2 * p
            row = max(row, h + 2 * p)
        print(f'atlas {prefix}: {y + row + gh}/{self.h} rows used')
        y = self.h - gh
        for name, im in strips:
            if name in regions:
                raise ValueError(f'atlas: duplicate region {name}')
            h = im.shape[0]
            maps[0][y:y + h + 2 * p] = np.pad(resize(im, self.w, h), ((p, p), (0, 0), (0, 0)), mode='edge')
            regions[name] = [0, round(1 - (y + p + h) / self.h, 6), 1, round(1 - (y + p) / self.h, 6)]
            y += h + 2 * p
        for n, M in zip(('albedo', 'normal', 'orm'), maps):
            save(os.path.join(out, f'{prefix}_{n}.png'), M)
        with open(os.path.join(out, f'{prefix}_regions.json'), 'w') as f:
            json.dump(regions, f)
        return regions
