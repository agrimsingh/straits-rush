"""Packs the generated 2x2 texture sheets into one 4x4 sheet for cross-photo.
usage: pack.py <dir with cp-tex-a..f.jpg> <out.webp>"""
import sys
import numpy as np
from PIL import Image, ImageFilter

N = 512
src, out = sys.argv[1:3]


def quad(sheet, i):
    im = Image.open(f'{src}/cp-tex-{sheet}.jpg').convert('RGB')
    w = im.width // 2
    x, y = (i % 2) * w, (i // 2) * w
    return im.crop((x + 6, y + 6, x + w - 6, y + w - 6)).resize((N, N), Image.LANCZOS)


def arr(im): return np.asarray(im, np.float32) / 255
def img(a): return Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8))


def blur(a, r):
    t = np.tile(a, (3, 3, 1))
    return arr(img(t).filter(ImageFilter.GaussianBlur(r)))[N:2 * N, N:2 * N]


def flatten(a, k=0.7):
    """Remove slow lighting drift, keeping local contrast."""
    return a * (a.mean((0, 1)) / np.maximum(blur(a, 70), 0.03)) ** k


def seamless(im, k=0.7):
    a = flatten(arr(im), k)
    r = np.roll(a, (N // 2, N // 2), (0, 1))
    u = np.abs(np.linspace(-1, 1, N))
    d = np.maximum(u[None, :], u[:, None])
    rng = np.random.default_rng(3)
    n = arr(img(rng.random((N, N, 1)).repeat(3, 2)).filter(ImageFilter.GaussianBlur(6)))[..., 0]
    w = np.clip((d - 0.78) / 0.16 + (n - 0.5) * 6, 0, 1)[..., None]
    return img(a * (1 - w) + r * w)


def sat(im, k, gain=1.0):
    a = arr(im); l = a.mean(2, keepdims=True)
    return img((l + (a - l) * k) * gain)


def span(a, axis, n):
    """Span of whole repeats along one axis, cut on the darkest joints."""
    p = a.mean(2).mean(axis)
    p = np.convolve(np.pad(p, 2, mode='edge'), np.ones(5) / 5, 'valid')
    step = N / n
    best = None
    for st in np.arange(step * 0.85, step * 1.15, 0.5):
        for o in range(0, int(st), 2):
            js = np.arange(o, N - 4, st).astype(int)
            js = js[js > 6]
            v = p[js].mean()
            if best is None or v < best[0]: best = (v, js)
    return int(best[1][0]), int(best[1][-1])


def tiled(im, nx, ny):
    a = arr(im)
    x0, x1 = span(a, 0, nx) if nx else (0, N)
    y0, y1 = span(a, 1, ny) if ny else (0, N)
    return im.crop((x0, y0, x1, y1)).resize((N, N), Image.LANCZOS)


def poster(im):
    w = int(N * 0.7); x = (N - w) // 2
    return sat(im.crop((x, 0, x + w, N)).resize((N, N), Image.LANCZOS), 0.85)


tiles = [
    seamless(quad('e', 0), 0.5),                # 0 white kerb paint
    seamless(quad('e', 1), 0.5),                # 1 black kerb paint
    seamless(quad('e', 2), 0.3),                # 2 coated metal
    tiled(quad('e', 3), 0, 19),                 # 3 strip soffit
    tiled(quad('f', 2), 14, 0),                 # 4 roof sheet
    tiled(quad('f', 0), 6, 6),                  # 5 terracotta tiles
    sat(seamless(quad('f', 1), 0.5), 0.85),     # 6 grass
    tiled(quad('f', 3), 0, 12),                 # 7 pavers
    sat(seamless(quad('a', 2)), 0.8),           # 8 mulch
    seamless(quad('a', 3), 0.5),                # 9 concrete
    tiled(quad('b', 1), 4, 4),                  # 10 granite slabs
    tiled(quad('b', 2), 9, 0),                  # 11 slats
    seamless(quad('c', 1), 0.6),                # 12 brushed steel
    sat(seamless(quad('d', 0)), 0.85),          # 13 groundcover
    seamless(quad('d', 2), 0.5),                # 14 dark metal
    poster(quad('c', 2)),                       # 15 poster
]
sheet = Image.new('RGB', (N * 4, N * 4))
for i, t in enumerate(tiles): sheet.paste(t, ((i % 4) * N, (i // 4) * N))
sheet.save(out, quality=88, method=6)
