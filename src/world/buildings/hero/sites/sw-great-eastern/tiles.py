"""Draws the stone, paving and sign tiles of Great Eastern Centre and packs them.

    python tiles.py <data dir>        (needs numpy, scipy, PIL)
"""
import json, os, sys, tempfile, shutil
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage as nd

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../sculpt'))
import pack

rng = np.random.default_rng(2002)
TMP = tempfile.mkdtemp()
META = {}
FONTS = {
    'sans': ['/System/Library/Fonts/Supplemental/Arial Bold.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'],
    'reg': ['/System/Library/Fonts/Supplemental/Arial.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'],
    'serif': ['/System/Library/Fonts/Supplemental/Georgia Bold.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf'],
    'it': ['/System/Library/Fonts/Supplemental/Georgia Bold Italic.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSerif-BoldItalic.ttf'],
}


def font(px, name='sans'):
    for f in FONTS[name]:
        if os.path.exists(f):
            return ImageFont.truetype(f, px)
    return ImageFont.load_default(px)


def noise(h, w, s, wrap=True):
    n = nd.gaussian_filter(rng.standard_normal((h, w)), s, mode='wrap' if wrap else 'reflect')
    return (n - n.mean()) / (n.std() + 1e-9)


def lin(c):
    c = np.asarray(c, np.float32) / 255
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def save(name, col, hgt, alpha, size, bump, ao=None, linear=False, **kw):
    """`bump` scales the normal map in metres; parallax stays off."""
    hgt = np.clip(hgt, 0, 1)
    mode = 'wrap' if kw.get('map') == 'world' else 'nearest'
    if ao is None:
        ao = np.clip(1 - np.maximum(nd.gaussian_filter(hgt, 3, mode=mode) - hgt, 0) * 1.2, 0.5, 1)
    H, W = hgt.shape
    k = bump / (size[0] / W)
    gy = (np.roll(hgt, -1, 0) - np.roll(hgt, 1, 0)) * 0.5 if mode == 'wrap' else np.gradient(hgt, axis=0)
    gx = (np.roll(hgt, -1, 1) - np.roll(hgt, 1, 1)) * 0.5 if mode == 'wrap' else np.gradient(hgt, axis=1)
    n = np.dstack([-gx * k, gy * k])
    n = n / np.maximum(1, np.linalg.norm(n, axis=2, keepdims=True) / 0.9)
    pack.save_tile(TMP, name, col if linear else lin(np.clip(col, 0, 255)), np.clip(alpha, 0, 1), n, ao, hgt)
    META[name] = dict(size=list(size), depth=0.0, **kw)


def ashlar(name, bw, bh, nx, ny, ppm, joint=0.015, dark=0.32, vary=0.025, rough=0.72, bond=0.5, **kw):
    """Running-bond granite panels. Row 0 of the image is the top."""
    W, H = int(round(bw * nx * ppm)), int(round(bh * ny * ppm))
    y, x = np.mgrid[0:H, 0:W].astype(float)
    X, Y = (x + 0.5) / ppm, (H - y - 0.5) / ppm
    row = np.floor(Y / bh).astype(int) % ny
    Xs = X + (row % 2) * bw * bond
    colm = np.floor(Xs / bw).astype(int) % nx
    fx, fy = Xs % bw, Y % bh
    e = np.minimum(np.minimum(fx, bw - fx), np.minimum(fy, bh - fy))
    px = 1 / ppm
    j = np.clip((joint - e) / px + 0.5, 0, 1)
    tone = rng.normal(0, vary, (ny, nx))[row, colm]
    warm = rng.normal(0, 0.012, (ny, nx))[row, colm]
    rr = rng.normal(0, 0.04, (ny, nx))[row, colm]
    grain = noise(H, W, 0.7) * 0.018 + noise(H, W, 3) * 0.012 + noise(H, W, 18) * 0.015
    edge = np.exp(-e / 0.04) * 0.03
    v = 0.5 * (1 + tone + grain - edge) * (1 - dark * j)
    col = np.dstack([v * (1 + warm), v, v * (1 - warm)])
    hgt = np.clip((e - joint * 0.5) / (joint * 1.6), 0, 1) * 0.9 + 0.05 + noise(H, W, 1.2) * 0.01
    ao = 1 - 0.28 * j - 0.06 * np.exp(-e / 0.04)
    save(name, col, hgt, rough + rr + j * 0.15, (bw * nx, bh * ny), 0.009, ao=ao, linear=True, map='world', **kw)


def smooth():
    H = W = 256
    n = noise(H, W, 24) * 0.015 + noise(H, W, 4) * 0.012 + noise(H, W, 0.7) * 0.018
    col = np.repeat((0.5 * (1 + n))[..., None], 3, 2)
    save('smooth', col, 0.5 + noise(H, W, 1.5) * 0.05, 0.7 + n, (3.0, 3.0), 0.004, ao=np.ones((H, W)), linear=True, map='world')


def paving():
    ashlar('pave', 1.2, 0.6, 3, 6, 64, joint=0.012, dark=0.3, vary=0.05, rough=0.62)


def soffit():
    ashlar('soffit', 1.2, 1.2, 3, 3, 56, joint=0.012, dark=0.35, vary=0.02, rough=0.6, bond=0)


def strip():
    """Back of one storey of a recessed tower strip, 2.4 x 4.2 m, with occlusion in its corners and grime under the sill."""
    W, H, L, T = 96, 168, 2.4, 4.2
    y, x = np.mgrid[0:H, 0:W].astype(float)
    X, Y = (x + 0.5) / W * L, T - (y + 0.5) / H * T
    row = np.floor(Y / 0.84).astype(int)
    Xs = X + (row % 2) * 0.6
    fx, fy = Xs % 1.2, Y % 0.84
    e = np.minimum(np.minimum(fx, 1.2 - fx), np.minimum(fy, 0.84 - fy))
    j = np.clip((0.022 - e) / 0.025 + 0.5, 0, 1)
    tone = rng.normal(0, 0.03, (6, 4))[row, np.floor(Xs / 1.2).astype(int)]
    side = np.minimum(X, L - X)
    dx = np.abs(X - L / 2)
    win = np.hypot(np.maximum(dx - 0.72, 0), np.maximum(np.maximum(0.85 - Y, Y - 3.35), 0))
    ao = (1 - 0.22 * np.exp(-side / 0.15)) * (1 - 0.2 * np.exp(-win / 0.08)) * (1 - 0.3 * j)
    st = nd.gaussian_filter(rng.standard_normal((H, W)), (10, 2)); st = np.clip(0.6 + 0.4 * st / st.std(), 0, 1.5)
    dirt = 0.1 * np.clip((0.8 - dx) / 0.2, 0, 1) * (Y < 0.85) * np.exp(-np.maximum(0.85 - Y, 0) / 0.4) * st
    v = 0.5 * (1 + tone * 0.7 + noise(H, W, 1, False) * 0.015 - dirt * 0.7) * (1 - 0.3 * j)
    save('strip', np.dstack([v, v, v * (1 - dirt * 0.3)]), 1 - j, 0.72, (L, T), 0.015, ao=ao, linear=True)


def pier():
    """Stone between two podium slots, 2.1 x 9.4 m: occlusion beside the openings and faint run-off from the course above."""
    W, H, L, T = 84, 376, 2.1, 9.4
    y, x = np.mgrid[0:H, 0:W].astype(float)
    X, Y = (x + 0.5) / W * L, T - (y + 0.5) / H * T
    bh = 0.94
    row = np.floor(Y / bh).astype(int)
    bw = 1.05
    Xs = X + (row % 2) * bw / 2
    fx, fy = Xs % bw, Y % bh
    e = np.minimum(np.minimum(fx, bw - fx), np.minimum(fy, bh - fy))
    j = np.clip((0.018 - e) / 0.025 + 0.5, 0, 1)
    tone = rng.normal(0, 0.025, (11, 4))[row, np.floor(Xs / bw).astype(int)]
    side = np.minimum(X, L - X)
    st = nd.gaussian_filter(rng.standard_normal((H, W)), (16, 2.5)); st = np.clip(0.6 + 0.45 * st / st.std(), 0, 1.6)
    dirt = 0.1 * np.exp(-(T - Y) / 1.2) * st + 0.04 * np.exp(-side / 0.3) * st
    ao = (1 - 0.22 * np.exp(-side / 0.12)) * (1 - 0.35 * np.exp(-(T - Y) / 0.25)) * (1 - 0.28 * j)
    v = 0.5 * (1 + tone + noise(H, W, 0.8, False) * 0.018 - dirt) * (1 - 0.28 * j)
    save('pier', np.dstack([v, v * (1 - dirt * .1), v * (1 - dirt * .3)]), 1 - j, 0.72, (L, T), 0.012, ao=ao, linear=True)


S = 3


class Art:
    def __init__(self, W, H, bg, g=0):
        self.W, self.H = W, H
        self.im = Image.new('RGB', (W * S, H * S), bg)
        self.gl = Image.new('L', (W * S, H * S), g)
        self.d, self.g = ImageDraw.Draw(self.im), ImageDraw.Draw(self.gl)

    def text(self, xy, t, px, fill, f='sans', glow=255, maxw=None):
        F = font(px * S, f)
        while maxw and self.d.textlength(t, font=F) > maxw * S:
            px -= 1; F = font(px * S, f)
        p = (xy[0] * S, xy[1] * S)
        self.d.text(p, t, font=F, fill=fill, anchor='mm'); self.g.text(p, t, font=F, fill=glow, anchor='mm')

    def shape(self, fn, box, fill, glow=0):
        b = [v * S for v in box]
        getattr(self.d, fn)(b, fill=fill); getattr(self.g, fn)(b, fill=glow)

    def done(self, name, size, lit=True, rough=0.5, lum=False, **kw):
        col = np.asarray(self.im.resize((self.W, self.H), Image.LANCZOS)).astype(float)
        g = np.asarray(self.gl.resize((self.W, self.H), Image.LANCZOS)).astype(float) / 255
        if lum: g = g * np.clip(col.mean(2) / 200, 0, 1.2)
        hgt = np.full(g.shape, 0.5); ao = np.ones(g.shape)
        if lit: save(name, col, hgt, g, size, 0.0, ao=ao, mode='color', glowMask=True, rough=rough, **kw)
        else: save(name, col, hgt, rough, size, 0.0, ao=ao, mode='color', **kw)


def signs():
    def board(name, bg, fg, t, sub=None, f='sans', W=384, H=72, size=(3.2, 0.6)):
        a = Art(W, H, bg, 20)
        a.text((W / 2, H * (0.4 if sub else 0.52)), t, int(H * 0.6), fg, f, maxw=W - 24)
        if sub: a.text((W / 2, H * 0.82), sub, int(H * 0.2), fg, 'reg', maxw=W - 40)
        a.done(name, size, far=True)
    board('acai', (52, 30, 58), (240, 228, 236), 'Absolute Açaí', f='serif')
    board('soula', (236, 232, 222), (70, 96, 70), 'Soulalife', f='serif')
    board('vegan', (58, 84, 52), (240, 238, 220), 'VEGAN BOWL')
    board('mexxis', (30, 30, 32), (226, 200, 150), 'MEXXIS', 'HAIR & BEAUTY STUDIO', f='serif')
    board('carpark', (150, 146, 140), (40, 62, 120), 'GREAT EASTERN CENTRE CARPARK', W=640, H=48, size=(9.0, 0.68))
    # Red hoarding behind the glass of the west entrance.
    a = Art(320, 160, (150, 28, 38), 50)
    a.text((160, 78), 'Reach for Greatness', 30, (245, 240, 235), 'it', maxw=270)
    a.done('hoard', (6.4, 3.2), rough=0.6)
    # Striped clearance bar over the car park ramp.
    a = Art(256, 16, (30, 30, 30))
    for i in range(-1, 17):
        x = i * 16 * S
        a.d.polygon([(x, 16 * S), (x + 8 * S, 16 * S), (x + 16 * S, 0), (x + 8 * S, 0)], fill=(220, 180, 40))
    a.done('hazard', (8, 0.3), lit=False)


def screens():
    """Abstract content for the video wall inside the corner lobby."""
    W, H = 256, 100
    y, x = np.mgrid[0:H, 0:W].astype(float)
    n = noise(H, W, (10, 30), False); m = noise(H, W, (6, 14), False)
    t = np.clip(0.5 + 0.3 * n + 0.15 * m, 0, 1)[..., None]
    col = np.array([40, 60, 100]) * (1 - t) + np.array([110, 130, 160]) * t
    col += (np.clip(m - 1, 0, 2) * 40)[..., None]
    save('screen', col, np.full((H, W), .5), 0.3 + 0.6 * t[..., 0], (3.6, 1.4), 0, ao=np.ones((H, W)), mode='color', glowMask=True, rough=0.3)


def lobbyart():
    """The tall artwork wall behind the portico doors."""
    W, H = 256, 192
    a = Art(W, H, (196, 180, 150), 200)
    for _ in range(90):
        cx, cy, r = rng.uniform(0, W), rng.uniform(0, H), rng.uniform(6, 26)
        c = [(170, 140, 90), (120, 110, 96), (214, 200, 170), (150, 70, 50), (90, 100, 110)][rng.integers(5)]
        a.shape('rectangle', (cx - r, cy - r * .6, cx + r, cy + r * .6), c, 200)
    for i in range(1, 6): a.shape('rectangle', (i * W / 6 - 1, 0, i * W / 6 + 1, H), (60, 52, 44), 0)
    a.done('art', (8, 6), rough=0.5, lum=True)


def panel():
    """Recessed emblem panel of the chamfer, 9.67 x 8.64 m: corner occlusion and run-off below the sill of the recess."""
    L, T, ppm = 9.67, 8.64, 56
    W, H = int(L * ppm), int(T * ppm)
    y, x = np.mgrid[0:H, 0:W].astype(float)
    X, Y = (x + 0.5) / W * L, T - (y + 0.5) / H * T
    bw, bh = L / 7.5, T / 9
    row = np.floor(Y / bh).astype(int)
    Xs = X + (row % 2) * bw / 2
    fx, fy = Xs % bw, Y % bh
    e = np.minimum(np.minimum(fx, bw - fx), np.minimum(fy, bh - fy))
    j = np.clip((0.016 - e) / (1 / ppm) + 0.5, 0, 1)
    tone = rng.normal(0, 0.025, (10, 10))[row, np.floor(Xs / bw).astype(int)]
    side, head = np.minimum(X, L - X), T - Y
    st = nd.gaussian_filter(rng.standard_normal((H, W)), (22, 3)); st = np.clip(0.6 + 0.45 * st / st.std(), 0, 1.6)
    dirt = 0.07 * np.exp(-head / 1.0) * st + 0.06 * np.exp(-Y / 0.8) * st
    # Faint run-off under the emblem.
    under = np.clip(1 - np.abs(X - L / 2) / 4.2, 0, 1) ** 0.3 * (Y < 2.7) * np.exp(-np.maximum(2.7 - Y, 0) / 0.7)
    dirt = dirt + 0.05 * under * st
    ao = (1 - 0.3 * np.exp(-side / 0.2)) * (1 - 0.4 * np.exp(-head / 0.3)) * (1 - 0.2 * np.exp(-Y / 0.18)) * (1 - 0.3 * j)
    v = 0.5 * (1 + tone + noise(H, W, 0.8, False) * 0.015 - dirt) * (1 - 0.3 * j)
    save('panel', np.dstack([v, v * (1 - dirt * .1), v * (1 - dirt * .3)]), 1 - j, 0.7, (L, T), 0.012, ao=ao, linear=True)


def menu():
    a = Art(256, 64, (34, 32, 30), 0)
    for i in range(3):
        x0 = 6 + i * 84
        a.shape('rectangle', (x0, 6, x0 + 50, 12), (220, 180, 120), 255)
        for r in range(5):
            a.shape('rectangle', (x0, 20 + r * 8, x0 + rng.uniform(30, 52), 23 + r * 8), (220, 214, 200), 200)
            a.shape('rectangle', (x0 + 62, 20 + r * 8, x0 + 72, 23 + r * 8), (220, 214, 200), 200)
    a.done('menu', (3.0, 0.75), rough=0.5)


ashlar('ashlar', 1.3, 0.95, 5, 6, 72, far=True)
ashlar('tower', 1.6, 0.84, 4, 10, 56, joint=0.016, dark=0.26, far=True)
ashlar('base', 1.3, 1.0, 4, 4, 64, vary=0.03, rough=0.6, bond=0)
smooth(); paving(); soffit(); strip(); pier(); signs(); screens(); lobbyart(); panel(); menu()
json.dump(META, open(f'{TMP}/tiles.json', 'w'))
pack.main(TMP, sys.argv[1], 2048)
shutil.rmtree(TMP)
