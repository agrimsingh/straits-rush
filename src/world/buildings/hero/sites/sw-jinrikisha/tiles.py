"""Draws the brick, plaster and ornament tiles of Jinrikisha Station and packs them.

    python tiles.py <data dir>        (needs numpy, scipy, PIL)
"""
import json, os, sys, tempfile, shutil
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage as nd

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../sculpt'))
import pack

rng = np.random.default_rng(1903)
TMP = tempfile.mkdtemp()
META = {}
FONTS = '/System/Library/Fonts/Supplemental/'
WHITE = (224, 221, 213)
BRICK = (156, 116, 98)


def font(px, name='Georgia Bold.ttf'):
    for f in (FONTS + name, '/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf'):
        if os.path.exists(f):
            return ImageFont.truetype(f, px)
    return ImageFont.load_default(px)


def noise(h, w, s, wrap=True):
    n = nd.gaussian_filter(rng.standard_normal((h, w)), s, mode='wrap' if wrap else 'reflect')
    return (n - n.mean()) / (n.std() + 1e-9)


def lin(c):
    c = np.asarray(c, np.float32) / 255
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def save(name, col, hgt, alpha, size, depth, ao=None, linear=False, **kw):
    hgt = np.clip(hgt, 0, 1)
    mode = 'wrap' if kw.get('map') == 'world' else 'nearest'
    if ao is None:
        ao = np.clip(1 - np.maximum(nd.gaussian_filter(hgt, 4, mode=mode) - hgt, 0) * 1.6, 0.45, 1)
    H, W = hgt.shape
    k = depth / (size[0] / W)
    gy = (np.roll(hgt, -1, 0) - np.roll(hgt, 1, 0)) * 0.5 if mode == 'wrap' else np.gradient(hgt, axis=0)
    gx = (np.roll(hgt, -1, 1) - np.roll(hgt, 1, 1)) * 0.5 if mode == 'wrap' else np.gradient(hgt, axis=1)
    n = np.dstack([-gx * k, gy * k])
    n = n / np.maximum(1, np.linalg.norm(n, axis=2, keepdims=True) / 0.9)
    pack.save_tile(TMP, name, col if linear else lin(np.clip(col, 0, 255)), np.clip(alpha, 0, 1), n, ao, hgt)
    META[name] = dict(size=list(size), depth=depth, **kw)


def brick_field(H, W, rows, cols, base=BRICK):
    """Flemish bond: stretcher and header alternate, offset by half a unit each course."""
    y, x = np.mgrid[0:H, 0:W].astype(float)
    ch, unit = H / rows, W / cols
    r = np.floor(y / ch).astype(int)
    u = (x + (r % 2) * unit * 0.5) % W
    c = np.floor(u / unit).astype(int)
    fu = u - c * unit
    split = unit * 2 / 3
    head = fu >= split
    lu = np.where(head, fu - split, fu)
    bw = np.where(head, unit - split, split)
    fv = y - r * ch
    edge = np.minimum(np.minimum(lu, bw - lu), np.minimum(fv, ch - fv))
    edge = edge + noise(H, W, 2) * 0.5
    m = max(1.0, ch * 0.075)
    face = np.clip((edge - m) / 1.6, 0, 1)
    tab = rng.standard_normal((rows, cols, 2, 3))
    t = tab[r % rows, c % cols, head.astype(int)]
    k = 1 + t[..., 0] * 0.075 + np.where(head, -0.05, 0.0)
    col = np.array(base, float)[None, None] * k[..., None]
    col[..., 0] *= 1 + t[..., 1] * 0.035
    col[..., 2] *= 1 - t[..., 1] * 0.04
    dark = t[..., 2] > 1.7
    col[dark] *= 0.8
    grain = noise(H, W, 1.2) * 0.035 + noise(H, W, 6) * 0.03
    col *= (1 + grain)[..., None]
    mort = np.array([160, 140, 126], float)[None, None] * (1 + grain)[..., None]
    col = mort * (1 - face[..., None]) + col * face[..., None]
    hgt = 0.35 + 0.55 * face + t[..., 0] * 0.03 + noise(H, W, 1.5) * 0.03
    return col, hgt, face


def brick():
    H = W = 512
    col, hgt, face = brick_field(H, W, 24, 5)  # 1.8 m square
    col *= (1 + noise(H, W, 40) * 0.035)[..., None]
    save('brick', col, hgt, 0.86 + 0.08 * (1 - face), (1.8, 1.8), 0.008, map='world', mode='color')


def bay(name):
    """Brick of one 3.4 x 8.0 m bay, with grime and the pools of its uplights in the glow mask."""
    W, H = 408, 960
    col, hgt, _ = brick_field(H, W, 106, 10)
    y, x = np.mgrid[0:H, 0:W].astype(float)
    X, Y = (x + 0.5) / W * 3.4, 8.0 - (y + 0.5) / H * 8.0
    E = np.minimum(X, 3.4 - X)
    dirt = 0.28 * np.exp(-np.maximum(Y - 0.3, 0) / 0.35) + 0.16 * np.exp(-np.maximum(4.2 - Y, 0) / 0.25) * (Y < 4.3)
    dirt += 0.18 * np.exp(-np.maximum(7.7 - Y, 0) / 0.3) + 0.12 * np.exp(-np.maximum(4.75 - Y, 0) / 0.2) * (Y < 4.8)
    st = nd.gaussian_filter(rng.standard_normal((H, W)), (40, 3))
    st /= st.std()
    dirt += 0.06 * np.maximum(st, 0) * np.clip((Y - 5.0) / 2.5, 0, 1)
    col *= ((1 - dirt) * (1 + noise(H, W, 50, False) * 0.04))[..., None]
    # uplights on the imposts and beside the feet of the window surrounds
    g = np.zeros_like(X)
    up = np.maximum(Y - 2.62, 0)
    g += (Y > 2.62) * (Y < 4.3) * np.exp(-((E - 0.35) / (0.3 + 0.3 * up)) ** 2) * np.exp(-up / 0.4)
    # pools beside the feet of the window surrounds
    up = np.maximum(Y - 4.7, 0)
    g += (Y > 4.7) * np.exp(-((np.abs(X - 1.7) - 0.95) / (0.16 + 0.16 * up)) ** 2) * np.exp(-up / 0.7)
    g *= np.clip(col.mean(2) / col.mean(), 0.6, 1.3) * 0.8
    # contact occlusion where trim meets the brick
    dx = np.abs(X - 1.7)
    def box(hw, y0, y1):
        return np.hypot(np.maximum(dx - hw, 0), np.maximum(np.maximum(y0 - Y, Y - y1), 0))
    rr = np.hypot(dx, Y - 2.6)
    dist = np.minimum.reduce([box(0.88, 4.86, 7.6), box(1.04, 4.86, 5.0), np.where(Y > 2.6, np.maximum(rr - 1.3, 0), 9),
                              np.abs(Y - 2.4) - 0.22, np.maximum(Y - 0.42, 0), np.maximum(4.2 - Y, 0) + 9 * (Y > 4.4), np.maximum(7.4 - Y, 0)])
    occ = 1 - 0.5 * np.exp(-np.maximum(dist, 0) / 0.09)
    ao = np.clip(1 - np.maximum(nd.gaussian_filter(hgt, 4, mode='nearest') - hgt, 0) * 1.6, 0.45, 1) * occ
    save(name, col, hgt, np.clip(g, 0, 1), (3.4, 8.0), 0.008, ao=ao, mode='color', glowMask=True, rough=0.88)


def plaster():
    H = W = 512
    n = noise(H, W, 40) * 0.012 + noise(H, W, 8) * 0.006 + noise(H, W, 1.2) * 0.008
    streak = nd.gaussian_filter(rng.standard_normal((H, W)), (50, 5), mode='wrap')
    streak /= streak.std()
    v = 0.5 * (1 + n - np.maximum(streak - 0.8, 0) * 0.03)
    col = np.repeat(v[..., None], 3, 2)
    save('plaster', col, 0.5 + noise(H, W, 3) * 0.04, 0.85, (3.0, 3.0), 0.003, linear=True, map='world')


def canvas(W, H, bg=WHITE, S=2):
    im = Image.new('RGB', (W * S, H * S), bg)
    hm = Image.new('L', (W * S, H * S), 110)
    return im, ImageDraw.Draw(im), hm, ImageDraw.Draw(hm)


def done(name, im, hm, size, depth, rough=0.75, weather=0.012, **kw):
    W, H = im.width // 2, im.height // 2
    col = np.asarray(im.resize((W, H), Image.LANCZOS)).astype(float)
    hgt = nd.gaussian_filter(np.asarray(hm.resize((W, H), Image.LANCZOS)).astype(float) / 255, 1.2)
    col *= (1 + noise(H, W, 10, False) * weather + noise(H, W, 1.5, False) * 0.015)[..., None]
    save(name, col, hgt, rough, size, depth, mode='color', **kw)


def both(d, h, fn, *a, fill=WHITE, hv=200, **kw):
    getattr(d, fn)(*a, fill=fill, **kw)
    getattr(h, fn)(*a, fill=hv, **kw)


def crest():
    W, H = 256, 256
    im, d, hm, h = canvas(W, H, (208, 205, 197))
    S = 2
    sh = (236, 233, 226)
    for sx in (-1, 1):
        for k in range(4):
            cx, cy = 128 + sx * (58 + k * 14), 150 - k * 22
            both(d, h, 'ellipse', ((cx - 22) * S, (cy - 14) * S, (cx + 22) * S, (cy + 14) * S), fill=sh, hv=190)
    both(d, h, 'ellipse', (62 * S, 48 * S, 194 * S, 208 * S), fill=sh, hv=230)
    both(d, h, 'ellipse', (80 * S, 68 * S, 176 * S, 188 * S), fill=(214, 211, 203), hv=170)
    both(d, h, 'polygon', [(100 * S, 56 * S), (96 * S, 18 * S), (114 * S, 34 * S), (128 * S, 10 * S), (142 * S, 34 * S), (160 * S, 18 * S), (156 * S, 56 * S)], fill=sh, hv=240)
    both(d, h, 'ellipse', (104 * S, 98 * S, 152 * S, 158 * S), fill=sh, hv=230)
    done('crest', im, hm, (0.9, 0.9), 0.06)


def lettering(name, text, W, H, size, px, ink=(128, 122, 114), bg=WHITE, frame=True, fnt='Georgia Bold.ttf'):
    im, d, hm, h = canvas(W, H, bg)
    S = 2
    if frame:
        d.rectangle((4 * S, 4 * S, (W - 4) * S, (H - 4) * S), outline=(196, 192, 184), width=5 * S)
        h.rectangle((4 * S, 4 * S, (W - 4) * S, (H - 4) * S), outline=220, width=6 * S)
    f = font(px * S, fnt)
    both(d, h, 'text', (W, H), text, fill=ink, hv=235, font=f, anchor='mm')
    done(name, im, hm, size, 0.03)


def plaque():
    W, H = 96, 224
    im, d, hm, h = canvas(W, H, (150, 122, 72))
    S = 2
    d.rectangle((5 * S, 5 * S, 91 * S, 219 * S), outline=(110, 88, 50), width=3 * S)
    d.text((96, 110), 'BORN', font=font(22 * S), fill=(60, 46, 26), anchor='mm')
    for i in range(6):
        d.rectangle((22 * S, (90 + i * 14) * S, 74 * S, (94 + i * 14) * S), fill=(112, 90, 52))
    done('plaque', im, hm, (0.5, 1.2), 0.01, rough=0.35)


def copper():
    H = W = 256
    y, x = np.mgrid[0:H, 0:W]
    seam = np.exp(-((x % 64) - 32.0) ** 2 / 6)
    st = nd.gaussian_filter(rng.standard_normal((H, W)), (30, 3), mode='wrap')
    st /= st.std()
    col = np.array([138, 152, 146], float)[None, None] * (1 + st * 0.06 + noise(H, W, 20) * 0.05 + seam * 0.12)[..., None]
    save('copper', col, 0.3 + seam * 0.6, 0.55, (2.0, 2.0), 0.012, map='world', mode='color')


brick()
bay('bay0')
bay('bay1')
plaster()
copper()
crest()
plaque()
lettering('date', '1903', 256, 112, (1.1, 0.48), 64)
lettering('name', 'JINRIKISHA STATION', 768, 96, (2.8, 0.35), 56, frame=False)
json.dump(META, open(f'{TMP}/tiles.json', 'w'))
pack.main(TMP, sys.argv[1], 1536)
shutil.rmtree(TMP)
