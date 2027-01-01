"""Draws the masonry, ornament and fabric tiles of 35 Robinson Road and packs them.

    python tiles.py <data dir> <subfolder>        (needs numpy, scipy, PIL)
"""
import json, os, sys, tempfile, shutil
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage as nd

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../sculpt'))
import pack

rng = np.random.default_rng(1927)
TMP = tempfile.mkdtemp()
META = {}


def noise(h, w, s, wrap=True):
    n = nd.gaussian_filter(rng.standard_normal((h, w)), s, mode='wrap' if wrap else 'reflect')
    return (n - n.mean()) / (n.std() + 1e-9)


def lin(c):
    c = np.asarray(c, np.float32) / 255
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def grid(L, T, ppm):
    W, H = int(round(L * ppm)), int(round(T * ppm))
    y, x = np.mgrid[0:H, 0:W].astype(float)
    return W, H, (x + 0.5) / ppm, T - (y + 0.5) / ppm


def save(name, col, hgt, alpha, size, bump, ao=None, linear=True, **kw):
    hgt = np.clip(hgt, 0, 1)
    wrap = kw.get('map') == 'world' or kw.get('repeat')
    mode = 'wrap' if wrap else 'nearest'
    if ao is None:
        ao = np.clip(1 - np.maximum(nd.gaussian_filter(hgt, 3, mode=mode) - hgt, 0) * 1.2, 0.45, 1)
    H, W = hgt.shape
    k = bump / (size[0] / W)
    gy = (np.roll(hgt, -1, 0) - np.roll(hgt, 1, 0)) * 0.5 if wrap else np.gradient(hgt, axis=0)
    gx = (np.roll(hgt, -1, 1) - np.roll(hgt, 1, 1)) * 0.5 if wrap else np.gradient(hgt, axis=1)
    n = np.dstack([-gx * k, gy * k])
    n = n / np.maximum(1, np.linalg.norm(n, axis=2, keepdims=True) / 0.9)
    if col.ndim == 2:
        col = np.repeat(col[..., None], 3, 2)
    pack.save_tile(TMP, name, col if linear else lin(np.clip(col, 0, 255)), np.clip(alpha, 0, 1), n, np.clip(ao, 0, 1), hgt)
    META[name] = dict(size=list(size), depth=0.0, **kw)


def mottle(H, W, a=1.0, wrap=True):
    return a * (noise(H, W, 0.8, wrap) * 0.02 + noise(H, W, 3, wrap) * 0.025 + noise(H, W, 14, wrap) * 0.03)


def masonry(name, bw, bh, nx, ny, ppm, joint, dark, vary=0.035, bump=0.02, **kw):
    L, T = bw * nx, bh * ny
    W, H, X, Y = grid(L, T, ppm)
    row = np.floor(Y / bh).astype(int) % ny
    Xs = X + (row % 2) * bw / 2
    c = np.floor(Xs / bw).astype(int) % nx
    fx, fy = Xs % bw, Y % bh
    e = np.minimum(np.minimum(fx, bw - fx), np.minimum(fy, bh - fy))
    j = np.clip((joint - e) / (1 / ppm) + 0.5, 0, 1)
    tone = rng.normal(0, vary, (ny, nx))[row, c]
    warm = rng.normal(0, 0.012, (ny, nx))[row, c]
    v = 0.5 * (1 + tone + mottle(H, W)) * (1 - dark * j) * (1 - 0.05 * np.exp(-e / 0.05))
    hgt = np.clip((e - joint * 0.4) / (joint * 1.5), 0, 1) * 0.9 + 0.05 + noise(H, W, 1.5) * 0.02
    save(name, np.dstack([v * (1 + warm), v, v * (1 - warm)]), hgt, 0.82 + j * 0.1, (L, T), bump, ao=1 - 0.35 * j, map='world', **kw)


def smooth():
    H = W = 256
    n = mottle(H, W, 0.8)
    save('smooth', 0.5 * (1 + n), 0.5 + noise(H, W, 1.5) * 0.04, 0.8, (3.0, 3.0), 0.004, ao=np.ones((H, W)), map='world')


def shaft():
    """Column shaft wrapped once around and along: drum joints, with uplight from the foot in the glow mask."""
    W, H = 128, 512
    y, x = np.mgrid[0:H, 0:W].astype(float)
    u, v = (x + 0.5) / W, 1 - (y + 0.5) / H
    f = (v * 3) % 1
    j = np.clip(1 - np.minimum(f, 1 - f) * H / 3 / 1.6, 0, 1)
    st = noise(H, W, (30, 3), False)
    col = 0.5 * (1 + mottle(H, W, 1.1, False) - 0.03 * np.clip(st, 0, 3)) * (1 - 0.35 * j)
    # two uplights either side of the front (u = 0.5 faces the street)
    side = np.minimum(np.abs(u - 0.36), np.abs(u - 0.64))
    beam = np.exp(-(side / (0.07 + 0.16 * v)) ** 2)
    g = (0.15 + 0.85 * beam) * (0.18 + 0.82 * np.exp(-v / 0.5)) * (1 - 0.6 * j)
    ao = 1 - 0.3 * np.exp(-(1 - v) / 0.03) - 0.2 * j
    save('shaft', col, 1 - j, g, (3.0, 6.4), 0.01, ao=ao, glowMask='lit', rough=0.8)


def uplit(name, L, T, bw, bh, beams, ppm=48, joint=0.014, dark=0.3):
    """Ashlar panel lit from below by fittings at the given positions across it."""
    W, H, X, Y = grid(L, T, ppm)
    row = np.floor(Y / bh).astype(int)
    Xs = X + (row % 2) * bw / 2 + 0.13
    c = np.floor(Xs / bw).astype(int)
    fx, fy = Xs % bw, Y % bh
    e = np.minimum(np.minimum(fx, bw - fx), np.minimum(fy, bh - fy))
    j = np.clip((joint - e) / (1 / ppm) + 0.5, 0, 1) if joint else np.zeros_like(X)
    tone = rng.normal(0, 0.035, (row.max() + 1, c.max() + 1))[row, c]
    st = np.clip(0.5 + 0.5 * noise(H, W, (18, 2.5), False), 0, 2)
    dirt = 0.08 * np.exp(-(T - Y) / 1.0) * st
    col = 0.5 * (1 + tone + mottle(H, W, 1, False) - dirt) * (1 - dark * j)
    g = np.full_like(X, 0.08)
    for b in beams:
        g += np.exp(-((X - b * L) / (0.25 + 0.28 * Y)) ** 2) * (0.15 + 0.85 * np.exp(-Y / (T * 0.5)))
    g = np.clip(g, 0, 1) * (1 - 0.6 * j)
    ao = (1 - 0.3 * j) * (1 - 0.3 * np.exp(-(T - Y) / 0.3))
    save(name, col, 1 - j, g, (L, T), 0.012, ao=ao, glowMask='lit', rough=0.82)


def fan():
    """Flat arch of radiating voussoirs over a ground-floor opening, 5.0 x 1.15 m."""
    L, T, ppm = 5.0, 1.15, 96
    W, H, X, Y = grid(L, T, ppm)
    cx = X - L / 2
    a = np.arctan2(cx, Y + 3.2)
    r = np.hypot(cx, Y + 3.2)
    step = 0.14
    k = np.round(a / step)
    e = np.abs(a - k * step) * r
    inside = np.abs(cx) < 1.8 + Y * 0.55
    fx = (X + (np.floor(Y / 0.46) % 2) * 0.45) % 0.9
    fy = Y % 0.46
    e2 = np.minimum(np.minimum(fx, 0.9 - fx), np.minimum(fy, 0.46 - fy))
    edge = np.abs(np.abs(cx) - (1.75 + Y * 0.62))
    e = np.minimum(np.where(inside, e, e2), edge)
    j = np.clip((0.016 - e) / (1 / ppm) + 0.5, 0, 1)
    idx = np.floor(a / step).astype(int) + 20
    tone = rng.normal(0, 0.035, 60)[idx] * inside
    col = 0.5 * (1 + tone + mottle(H, W, 1, False)) * (1 - 0.3 * j)
    save('fan', col, 1 - j, 0.82, (L, T), 0.02, ao=(1 - 0.35 * j) * (1 - 0.25 * np.exp(-(T - Y) / 0.15)))


def stripes():
    """Black and ivory striped valance."""
    L, T, ppm = 1.2, 0.9, 128
    W, H, X, Y = grid(L, T, ppm)
    s = np.clip(np.sin(X / 0.2 * 2 * np.pi) * 3 + 0.5, 0, 1)[..., None]
    col = np.array([34, 34, 36]) * (1 - s) + np.array([214, 208, 194]) * s
    fold = np.sin(X / 0.6 * 2 * np.pi)
    col = col * (0.93 + 0.07 * fold)[..., None]
    save('stripes', col, 0.5 + 0.3 * fold, 0.9, (L, T), 0.01, ao=1 - 0.25 * np.exp(-(T - Y) / 0.12), linear=False, mode='color', repeat='u', far=True)


def fret():
    """Pierced parapet with eight-petal rosettes."""
    L, T, ppm = 1.6, 0.8, 160
    W, H, X, Y = grid(L, T, ppm)
    cx, cy = (X % 0.8) - 0.4, Y - 0.4
    r, a = np.hypot(cx, cy), np.arctan2(cy, cx)
    petal = 0.5 + 0.5 * np.cos(a * 8)
    frame = (np.abs(cx) > 0.33) | (np.abs(cy) > 0.31)
    hole = (r > 0.08) & (r < 0.29) & (petal < 0.45) | ((r > 0.33) & ~frame)
    hole = hole & ~frame
    m = nd.gaussian_filter(hole.astype(float), 1.0, mode='wrap')
    col = 0.5 * (1 + mottle(H, W)) * (1 - 0.6 * m)
    save('fret', col, 1 - m, 0.85, (L, T), 0.05, ao=1 - 0.5 * m, repeat='u', far=True)


def panel():
    """Recessed attic panel."""
    L, T, ppm = 1.8, 1.9, 96
    W, H, X, Y = grid(L, T, ppm)
    e = np.minimum(np.minimum(X, L - X), np.minimum(Y, T - Y))
    h = np.where(e < 0.14, 1.0, np.where(e < 0.22, 0.7, 0.3))
    h = nd.gaussian_filter(h, 1.2)
    st = np.clip(noise(H, W, (14, 3), False), 0, 3)
    col = 0.5 * (1 + mottle(H, W, 1, False) - 0.05 * st) * np.where(e < 0.22, 1.0, 0.9)
    save('panel', col, h, 0.85, (L, T), 0.05)


def roundel():
    """Wreath roundel on the pavilion attic."""
    L, ppm = 1.4, 128
    W, H, X, Y = grid(L, L, ppm)
    r, a = np.hypot(X - L / 2, Y - L / 2), np.arctan2(Y - L / 2, X - L / 2)
    ring = np.clip(1 - ((r - 0.5) / 0.12) ** 2, 0, 1) * (0.8 + 0.2 * np.sin(a * 24 + r * 30))
    h = np.where(r < 0.4, 0.1, ring)
    col = 0.5 * (1 + mottle(H, W, 1, False)) * (0.82 + 0.25 * ring) * np.where((r > 0.36) & (r < 0.42), 0.7, 1)
    save('roundel', col, h, 0.85, (L, L), 0.08, ao=np.where(r < 0.4, 0.75, 1.0))


def volute():
    """Ionic scroll."""
    L, ppm = 0.4, 320
    W, H, X, Y = grid(L, L, ppm)
    r, a = np.hypot(X - L / 2, Y - L / 2) / (L / 2), np.arctan2(Y - L / 2, X - L / 2)
    sp = (r * 3 - a / (2 * np.pi)) % 1
    g = np.clip(1 - np.abs(sp - 0.5) * 5, 0, 1) * (r < 0.95) * (r > 0.15)
    col = 0.5 * (1 - 0.5 * g) * (1 + mottle(H, W, 0.6, False))
    save('volute', col, 1 - g, 0.85, (L, L), 0.02)


def banner():
    W, H = 96, 240
    im = Image.new('RGB', (W * 3, H * 3), (28, 28, 30)); d = ImageDraw.Draw(im)
    f = '/System/Library/Fonts/Supplemental/Georgia.ttf'
    F = ImageFont.truetype(f, 150) if os.path.exists(f) else ImageFont.load_default(150)
    d.text((W * 1.5, H * 1.2), '35', font=F, fill=(225, 220, 210), anchor='mm')
    d.rectangle((W * 0.8, H * 1.75, W * 2.2, H * 1.78), fill=(200, 180, 140))
    col = np.asarray(im.resize((W, H), Image.LANCZOS)).astype(float)
    save('banner', col, np.full((H, W), 0.5), 0.9, (0.7, 1.75), 0, ao=np.ones((H, W)), linear=False, mode='color')


masonry('rustic', 0.92, 0.46, 4, 8, 96, 0.018, 0.4, bump=0.025, far=True)
masonry('ashlar', 0.8, 0.4, 4, 8, 96, 0.012, 0.3, bump=0.012, far=True)
smooth(); shaft()
uplit('pier', 1.7, 7.4, 0.8, 0.4, [0.5])
uplit('loggia', 5.9, 3.6, 5.9, 3.6, [0.3, 0.7], joint=0, dark=0)
fan(); stripes(); fret(); panel(); roundel(); volute(); banner()
json.dump(META, open(f'{TMP}/tiles.json', 'w'))
out = os.path.join(sys.argv[1], sys.argv[2])
pack.main(TMP, out, 2048)
m = json.load(open(f'{out}/sculpt.json'))
for k in ('albedo', 'normal', 'orm'):
    m[k] = f'{sys.argv[2]}/{m[k]}'
json.dump(m, open(f'{out}/sculpt.json', 'w'), indent=1)
shutil.rmtree(TMP)
