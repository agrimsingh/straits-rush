"""Cut generated plant photographs out of their backdrops, de-light them and pack the hedge kit's layers.
usage: atlas.py <photos dir> <out dir> [preview.jpg]
Writes <out dir>/kit.pack.bin, one archive holding kit.json, color.webp and mask.webp.

Each layer is 1024 x 512 and repeats sideways. Strips take half a layer, plants a quarter to a half,
and ground tiles a whole layer that repeats both ways.
"""
import json, sys, os, subprocess, tempfile
import numpy as np
from PIL import Image
from scipy import ndimage as nd

# Colour families: mean linear luminance and the ratio of red and blue to green.
GREEN, DEEP, FRESH, GOLD = (0.075, 0.66, 0.36), (0.066, 0.60, 0.39), (0.088, 0.74, 0.33), (0.105, 0.84, 0.30)
RED = (0.040, 2.4, 1.1)
STRIPS = {'clip': ('clip', GREEN), 'loose': ('loose', GREEN), 'mass': ('tall', DEEP), 'fine': ('fine', GOLD),
          'edge': ('edge', GOLD), 'pandan': ('pandan', GREEN), 'ginger': ('ginger', DEEP),
          'strap': ('strap', GREEN), 'leafy': ('leafy', GREEN), 'lush': ('lush', FRESH),
          'liriope': ('liriope', GREEN), 'fern': ('fern', GREEN)}
PLANTS = {'loose': ('loose', GREEN), 'pandan': ('pandan', GREEN), 'galangal': ('galangal', DEEP), 'broad': ('broad', GREEN),
          'heart': ('heart', FRESH), 'fern': ('fern', GREEN), 'palm': ('lady', GREEN), 'red': ('galangal', RED)}
# name: (photo, mean linear rgb)
TILES = {'lawn': ('lawn2', (0.085, 0.115, 0.038)), 'top': ('top2', (0.047, 0.070, 0.025)),
         'leaf': ('top', (0.046, 0.070, 0.026)), 'cover': ('cover2', (0.044, 0.066, 0.024)), 'soil': ('soil', (0.060, 0.043, 0.030))}
LIME = (0.09, 0.78, 0.30)
# Plants whose flowers or coloured leaves keep a colour of their own. name: (photo, family, accent rgb, kind)
ACCENTS = {'lily': ('strap', GREEN, (0.30, 0.30, 0.27), 'white'), 'plum': ('ixora', (0.036, 2.0, 0.95), None, 'red'),
           'ixora': ('ixora', GREEN, (0.30, 0.05, 0.03), 'red'), 'bloom': ('ixora', GREEN, (0.42, 0.42, 0.38), 'red'),
           'gold': ('ixora', GREEN, (0.40, 0.28, 0.03), 'red'), 'lime': ('ginger', LIME, None, 'red'),
           'tuft': ('liriope', FRESH, None, 'tuft'), 'wine': ('ginger', (0.034, 2.1, 0.95), None, 'red')}
W = np.array([0.2126, 0.7152, 0.0722])
LW, LH, PAD = 1024, 512, 8


def lin(c): return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
def srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)
def load(p): return np.asarray(Image.open(p).convert('RGB')).astype(np.float32) / 255


def key(img):
    """Alpha and unmixed colour against the flat backdrop."""
    bg = np.median(img[:20].reshape(-1, 3), 0)
    r, g, b = img[..., 0], img[..., 1], img[..., 2]
    if bg[0] > 0.5:  # magenta
        k = np.minimum(r, b) - g
        k0 = min(bg[0], bg[2]) - bg[1]
    else:
        k = b - np.maximum(r, g)
        k0 = bg[2] - max(bg[0], bg[1])
    a = np.clip(1 - (k / k0 - 0.25) / 0.45, 0, 1)
    a = nd.grey_erosion(a, size=2)
    c = np.clip((img - (1 - a[..., None]) * bg) / np.maximum(a, 0.3)[..., None], 0, 1)
    # Despill what is left of the backdrop.
    if bg[0] > 0.5:
        s = np.maximum(0, np.minimum(c[..., 0], c[..., 2]) - c[..., 1] * 1.05)
        c[..., 0] -= s; c[..., 2] -= s
    else:
        c[..., 2] = np.minimum(c[..., 2], np.maximum(c[..., 1], c[..., 0] * 0.9))
    return c, a


def blur_in(v, m, s):
    return nd.gaussian_filter(v * m, s) / np.maximum(nd.gaussian_filter(m, s), 1e-3)


def delight(c, a, fam, chroma):
    lum, rr, bb = fam
    L = lin(c)
    m = (a > 0.5).astype(np.float32)
    y = L @ W
    mean = y[m > 0].mean()
    # Remove broad lighting gradients; keep the small-scale shading between leaves.
    low = blur_in(y, m, max(c.shape[:2]) / 10)
    L = L * np.clip((mean / np.maximum(low, 1e-4)) ** 0.6, 0.6, 1.6)[..., None]
    # Backdrop left in fine tips.
    L[..., 0] = np.minimum(L[..., 0], L[..., 1] * 1.0); L[..., 2] = np.minimum(L[..., 2], L[..., 1] * 0.8)
    y = L @ W
    L = y[..., None] + (L - y[..., None]) * chroma
    # Move the mean colour onto the family's, keeping each leaf's own variation.
    leaf = m > 0
    want = np.array([rr, 1.0, bb]); want *= lum / (want @ W)
    L = L * (want / L[leaf].mean(0))
    return np.minimum(L, 0.6)


def accented(c, a, fam, col, kind):
    """De-light the leaves and give flowers or red leaves the accent colour."""
    r, g, b = c[..., 0], c[..., 1], c[..., 2]
    m = (r - g * 1.15) / 0.12 if kind == 'red' else (np.minimum(np.minimum(r, g), b) - 0.55) / 0.15
    m = np.clip(m, 0, 1) * (a > 0.3)
    m = nd.gaussian_filter(m, 1.0)
    y = lin(c) @ W
    if (m > 0.5).sum() < 10: return delight(c, a, fam, 0.85), a
    if col is None:
        # Recolour the accent as leaves.
        L = delight(c, a * (m < 0.3), fam, 0.85)
        leaf = L[(a > 0.5) & (m < 0.1)].mean(0)
        k = np.clip(y / y[m > 0.5].mean(), 0.4, 1.8)[..., None]
        return L * (1 - m[..., None]) + leaf * k * m[..., None], a
    L = delight(c, a * (m < 0.3), fam, 0.85)
    k = np.clip(y / y[m > 0.5].mean(), 0.5, 1.4)[..., None]
    return L * (1 - m[..., None]) + np.array(col) * k * m[..., None], a


def dilate(L, a):
    solid = a > 0.6
    idx = nd.distance_transform_edt(~solid, return_distances=False, return_indices=True)
    return L[idx[0], idx[1]]


def resize(arr, w, h):
    return np.stack([np.asarray(Image.fromarray(arr[..., i].astype(np.float32), 'F').resize((w, h), Image.LANCZOS)) for i in range(arr.shape[2])], -1)


def crop(c, a, strip):
    m = a > 0.5
    rows = np.where(m.mean(1) > (0.004 if strip else 0.003))[0]
    cols = np.where(m.mean(0) > 0.003)[0]
    y0, y1 = max(0, rows[0] - 4), rows[-1]
    # Drop the ragged last rows.
    full = np.where(m.mean(1) > (0.6 if strip else 0.08))[0]
    y1 = min(y1, full[-1] + (0 if strip else 4))
    x0, x1 = (4, c.shape[1] - 4) if strip else (max(0, cols[0] - 4), cols[-1] + 4)
    if strip:
        # Drop rounded ends.
        cover = m[y0:y1].mean(0)
        dense = np.where(cover > 0.8 * np.median(cover))[0]
        x0, x1 = max(x0, dense[0] + 8), min(x1, dense[-1] - 8)
    return c[y0:y1, x0:x1], a[y0:y1, x0:x1]


def wrap(L, a, n=160):
    """Make a strip repeat sideways by cross-fading its ends."""
    t = np.linspace(0, 1, n)[None, :, None]
    out, al = L[:, :-n].copy(), a[:, :-n].copy()
    out[:, :n] = L[:, -n:] * (1 - t) + L[:, :n] * t
    al[:, :n] = a[:, -n:] * (1 - t[..., 0]) + a[:, :n] * t[..., 0]
    return out, al


def seamless(L, axis):
    n = L.shape[axis]
    r = np.roll(L, n // 2, axis)
    e = np.clip(np.minimum(np.arange(n), n - 1 - np.arange(n)) / (n * 0.2), 0, 1)
    f = (e[None, :, None] if axis == 1 else e[:, None, None])
    mu = L.reshape(-1, 3).mean(0)
    # Keep contrast through the blend.
    return mu + ((L - mu) * f + (r - mu) * (1 - f)) / np.sqrt(f ** 2 + (1 - f) ** 2)


def main(src, dst, preview=None):
    os.makedirs(dst, exist_ok=True)
    layers, cells = [], {}

    def layer():
        layers.append(np.zeros((LH, LW, 4), np.float32)); return len(layers) - 1

    def put(name, k, x, y, w, h, L, a, aspect, full):
        """Place content in a slot. `full` slots span the layer and repeat sideways."""
        px = 0 if full else PAD
        cw, ch = w - 2 * px, h - 2 * PAD
        rgba = np.clip(resize(np.dstack([dilate(L, a), a]), cw, ch), 0, 1)
        slot = np.pad(rgba, ((PAD, PAD), (px, px), (0, 0)), mode='edge')
        slot[:PAD, :, 3] = 0; slot[:, :px, 3] = 0
        if px: slot[:, -px:, 3] = 0
        layers[k][y:y + h, x:x + w] = slot
        m = rgba[..., 3] > 0.5
        rows = m.mean(1)
        body = 1 - np.argmax(rows > 0.8 * rows.max()) / ch
        # Rows are stored top first; v runs downward in the shader.
        cells[name] = {'layer': k, 'rect': [round((x + px) / LW, 5), round((y + PAD + ch) / LH, 5), round((x + px + cw) / LW, 5), round((y + PAD) / LH, 5)],
                       'aspect': round(aspect, 4), 'body': round(float(body), 3), 'fill': round(float(m.mean()), 3)}

    for i, (n, (f, fam)) in enumerate(STRIPS.items()):
        if i % 2 == 0: k = layer()
        c, a = crop(*key(load(f'{src}/strip_{f}.jpg')), True)
        if n == 'fern':
            c, a = c[:int(a.shape[0] * 0.85)], a[:int(a.shape[0] * 0.85)]
        if n == 'clip':
            # The lit rim along the top of this photograph.
            cut = a.shape[0] // 10; c, a = c[cut:], a[cut:]
        L, a = wrap(delight(c, a, fam, 0.85), a)
        put('s_' + n, k, 0, (i % 2) * 256, LW, 256, L, a, a.shape[1] / a.shape[0], True)
    for i, (n, (f, fam)) in enumerate(PLANTS.items()):
        if i % 2 == 0: k = layer()
        c, a = crop(*key(load(f'{src}/bush_{f}.jpg')), False)
        put('b_' + n, k, (i % 2) * 512, 0, 512, 512, delight(c, a, fam, 0.85), a, a.shape[1] / a.shape[0], False)
    for i, (n, (f, fam, col, kind)) in enumerate(ACCENTS.items()):
        if i % 8 == 0: k = layer()
        if kind == 'tuft':
            # One rounded clump out of a strip.
            c, a = crop(*key(load(f'{src}/strip_{f}.jpg')), True)
            h = a.shape[0]; w = int(h * 1.4); x = a.shape[1] // 3
            c, a = c[:, x:x + w], a[:, x:x + w].copy()
            yy, xx = np.mgrid[0:h, 0:w] / np.array([h, w])[:, None, None]
            a *= np.clip((1 - np.hypot((xx - 0.5) * 2, (1 - yy) * 0.95)) * 6, 0, 1)
            put('b_' + n, k, (i % 4) * 256, ((i // 4) % 2) * 256, 256, 256, delight(c, a, fam, 0.85), a, w / h, False)
            continue
        c, a = crop(*key(load(f'{src}/bush_{f}.jpg')), False)
        put('b_' + n, k, (i % 4) * 256, ((i // 4) % 2) * 256, 256, 256, *accented(c, a, fam, col, kind), a.shape[1] / a.shape[0], False)
    for n, (f, target) in TILES.items():
        k = layer()
        L = resize(lin(load(f'{src}/tex_{f}.jpg')), 1024, 1024).clip(0)
        yy = L @ W
        L = L * ((yy.mean() / nd.gaussian_filter(yy, 90, mode='reflect')) ** 0.8)[..., None]
        yy = (L @ W)[..., None]
        L = yy + (L - yy) * 0.85
        L = L * (np.array(target) / L.reshape(-1, 3).mean(0))
        L = seamless(seamless(L[:LH], 1), 0)
        layers[k][..., :3] = L; layers[k][..., 3] = 1
        cells['t_' + n] = {'layer': k, 'rect': [0, 1, 1, 0], 'aspect': 2.0, 'body': 1.0, 'fill': 1.0}

    A = np.concatenate(layers, 0)
    out = np.dstack([srgb(A[..., :3]), A[..., 3]])
    im = Image.fromarray((out * 255 + 0.5).astype(np.uint8), 'RGBA')
    # Stored apart, because browsers drop colour under clear texels when they decode.
    root = os.path.abspath(os.path.join(os.path.dirname(__file__), *['..'] * 6))
    with tempfile.TemporaryDirectory() as tmp:
        im.convert('RGB').save(f'{tmp}/color.webp', quality=78, method=5)
        im.getchannel('A').save(f'{tmp}/mask.webp', quality=80, method=5)
        with open(f'{tmp}/kit.json', 'w') as f: json.dump({'size': [LW, LH], 'layers': len(layers), 'cells': cells}, f)
        subprocess.run(['node', f'{root}/scripts/assets/pack.mjs', 'create', tmp, f'{os.path.abspath(dst)}/kit.pack.bin', '--mount=none', '--mode=whole', '--max-mb=32'], check=True)
    if preview:
        bg = Image.new('RGBA', im.size, (150, 160, 175, 255)); bg.alpha_composite(im); bg.convert('RGB').resize((512, im.height // 2)).save(preview)
    print({k: (v['aspect'], v['body'], v['fill']) for k, v in cells.items()})


if __name__ == '__main__':
    main(*sys.argv[1:])
