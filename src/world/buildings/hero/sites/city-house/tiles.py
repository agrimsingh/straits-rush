"""Draws the procedural surface tiles for City House and packs them with hero/sculpt/pack.py.

usage: python tiles.py <dataDir>
Needs numpy and pillow. Every tile is drawn from scratch; no photograph is copied.
"""
import json, os, shutil, sys, tempfile
import numpy as np
from PIL import Image, ImageDraw, ImageFont

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../sculpt'))
sys.dont_write_bytecode = True
import pack

rng = np.random.default_rng(36)
META = {}
TMP = tempfile.mkdtemp()


def noise(h, w, sy, sx=None):
    """Smooth noise in roughly -1..1 with features of sy by sx pixels."""
    sx = sx or sy
    a = rng.random((max(2, int(h / sy)) + 1, max(2, int(w / sx)) + 1)).astype(np.float32)
    return np.asarray(Image.fromarray(a).resize((w, h), Image.BICUBIC)) * 2 - 1


def normals(z, k):
    gy, gx = np.gradient(z)
    n = np.dstack([-gx * k, gy * k])
    return n / np.maximum(1, np.linalg.norm(n, axis=2, keepdims=True) / 0.95)


def lin(c):
    c = np.asarray(c, np.float32) / 255
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def save(name, color, alpha, z, ao, k=2.0, **meta):
    META[name] = meta
    pack.save_tile(TMP, name, color, alpha, normals(z, k), ao, np.clip(z, 0, 1))


def panels(name, nx, ny, pw, ph, stain=0.0, rough=0.6, size=(5.76, 6.6)):
    """A sheet of honed granite panels with fine joints. Each panel quad shows one cell."""
    H, W = ny * ph, nx * pw
    y, x = np.mgrid[0:H, 0:W].astype(np.float32)
    i, j = (x // pw).astype(int), (y // ph).astype(int)
    u, v = (x % pw) + 0.5, (y % ph) + 0.5
    e = np.minimum(np.minimum(u, pw - u), np.minimum(v, ph - v))
    joint = np.clip(1.8 - e * 0.8, 0, 1)
    bevel = np.clip((e - 0.5) / 3.0, 0, 1)
    tone = rng.normal(0, 0.016, (ny, nx))[j, i]
    warm = rng.normal(0, 0.006, (ny, nx))[j, i]
    grain = rng.normal(0, 1, (H, W)).astype(np.float32)
    fleck = (rng.random((H, W)) < 0.04) * -0.08
    cloud = noise(H, W, 60) * 0.02 + noise(H, W, 14) * 0.012
    streak = np.clip(noise(H, W, 160, 10) + 0.3 * noise(H, W, 40, 5), 0, 1)
    dirt = streak * (0.04 + stain) * (0.5 + 0.5 * (1 - v / ph)) + stain * 0.5 * np.clip(noise(H, W, 50), 0, 1)
    c = 0.5 * (1 + tone + cloud + grain * 0.025 + fleck) * (1 - dirt) * (1 - 0.26 * joint)
    col = np.dstack([c * (1 + warm + dirt * 0.15), c, c * (1 - warm - dirt * 0.2)])
    r = rough + rng.normal(0, 0.04, (ny, nx))[j, i] + noise(H, W, 40) * 0.05 + dirt * 0.4 + joint * 0.2
    z = 0.8 * bevel + grain * 0.01
    save(name, col, np.clip(r, 0.2, 1), z, 1 - 0.5 * joint, k=1.2, size=list(size))


def font(px, bold=True):
    for f in (['/System/Library/Fonts/Supplemental/Arial Bold.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'] if bold
              else ['/System/Library/Fonts/Supplemental/Arial.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf']):
        if os.path.exists(f):
            return ImageFont.truetype(f, px)
    return ImageFont.load_default(px)


def cloth(name, im, size):
    a = lin(np.asarray(im.convert('RGB')))
    H, W = a.shape[:2]
    y, x = np.mgrid[0:H, 0:W].astype(np.float32)
    wave = np.sin(x / W * 9 + noise(H, W, 80) * 2) * 0.5 + noise(H, W, 120, 40) * 0.5
    a = a * (1 + wave[..., None] * 0.04)
    save(name, a, 0.85 + 0.05 * wave, 0.5 + wave * 0.3, np.ones((H, W)), k=6, size=list(size), mode='color')


def mane(d, cx, cy, r, fg, bg):
    """Stylised lion head in profile, facing left."""
    P = lambda pts: [(cx + a * r, cy + b * r) for a, b in pts]
    d.polygon(P([(-1.0, -0.15), (-0.75, -0.5), (-0.35, -0.85), (0.2, -0.95), (0.7, -0.7), (1.0, -0.2), (1.0, 0.35),
                 (0.7, 0.8), (0.1, 1.0), (-0.4, 1.25), (-0.55, 0.7), (-0.8, 0.45), (-0.85, 0.2), (-1.0, 0.1)]), fill=fg)
    w = max(2, int(r * 0.09))
    for k in range(5):
        a = -0.25 + k * 0.24
        pts = [(a + 0.45 * np.sin(t * 2.4) - 0.5 * t * t, -0.8 + k * 0.08 + t * (1.9 - k * 0.22)) for t in np.linspace(0, 1, 12)]
        d.line(P(pts), fill=bg, width=w, joint='curve')
    d.polygon(P([(-0.62, -0.42), (-0.38, -0.45), (-0.5, -0.32)]), fill=bg)
    d.line(P([(-0.9, 0.18), (-0.55, 0.22)]), fill=bg, width=w)


def big_banner():
    W, H = 896, 400
    y, x = np.mgrid[0:H, 0:W].astype(np.float32)
    t = (x / W)[..., None]
    a = np.array([200, 40, 48]) * (1 - t) + np.array([150, 30, 44]) * t
    im = Image.fromarray(a.astype(np.uint8)); d = ImageDraw.Draw(im)
    for _ in range(40):
        px, py, s = rng.integers(0, W), rng.integers(0, H), rng.integers(2, 7)
        d.ellipse((px - s, py - s, px + s, py + s), fill=(235, 150, 150))
    curve = [(W * (0.3 + 0.7 * q), H * (1 - 0.62 * q ** 1.3)) for q in np.linspace(0, 1, 30)]
    d.polygon(curve + [(W, H), (W * 0.3, H)], fill=(236, 234, 232))
    d.line([(px, py - 14) for px, py in curve], fill=(225, 70, 80), width=12)
    mane(d, W * 0.2, H * 0.42, H * 0.26, (240, 236, 236), (190, 40, 48))
    f = font(50)
    for n, s in enumerate(['HAPPY BIRTHDAY', 'SINGAPORE']):
        d.text((W * 0.64, H * (0.24 + n * 0.16)), s, font=f, fill=(245, 242, 240), anchor='mm')
    d.polygon([(W * 0.6, H * 0.8), (W * 0.65, H * 0.8), (W * 0.645, H * 0.9), (W * 0.625, H * 0.93), (W * 0.605, H * 0.9)], fill=(90, 86, 84))
    d.text((W * 0.67, H * 0.87), 'City Developments Limited', font=font(20, False), fill=(70, 68, 66), anchor='lm')
    cloth('banner', im, (4.2, 1.9))


def tall_banner(name, base):
    W, H = 160, 560
    y, x = np.mgrid[0:H, 0:W].astype(np.float32)
    t = (y / H)[..., None]
    a = np.array(base, np.float32) * (1.15 - 0.4 * t) + np.zeros((H, W, 3))
    im = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)); d = ImageDraw.Draw(im)
    d.rectangle((0, 0, W, H * 0.36), fill=(190, 40, 48))
    mane(d, W * 0.52, H * 0.15, W * 0.24, (240, 236, 236), (190, 40, 48))
    for n, s in enumerate(['HAPPY', 'BIRTHDAY', 'SINGAPORE']):
        d.text((W / 2, H * (0.26 + n * 0.03)), s, font=font(15), fill=(245, 242, 240), anchor='mm')
    if base[0] > 150:
        d.rectangle((0, H * 0.78, W, H), fill=(236, 234, 232))
        d.ellipse((W * 0.38, H * 0.84, W * 0.62, H * 0.84 + W * 0.24), fill=(170, 40, 48))
    else:
        for n in range(6):
            yy = H * (0.45 + n * 0.06)
            d.text((W * 0.12, yy), ["CITY", "HOUSE", "", "36", "ROBINSON", "ROAD"][n], font=font(22), fill=(225, 220, 230))
        d.ellipse((W * 0.3, H * 0.82, W * 0.7, H * 0.82 + W * 0.4), outline=(230, 200, 120), width=6)
    cloth(name, im, (0.6, 2.25))


def canopy_glass():
    """Four by two panes of the sloped canopy: dusty grey glass with soft seams and streaks running down the slope."""
    nx, ny, pw, ph = 4, 2, 192, 256
    H, W = ny * ph, nx * pw
    y, x = np.mgrid[0:H, 0:W].astype(np.float32)
    i, j = (x // pw).astype(int), (y // ph).astype(int)
    u, v = (x % pw) + 0.5, (y % ph) + 0.5
    e = np.minimum(np.minimum(u, pw - u), np.minimum(v, ph - v))
    seam = np.clip(1 - (e - 2) / 5, 0, 1)
    tone = rng.normal(0, 0.07, (ny, nx))[j, i]
    dust = np.clip(0.5 + 0.5 * noise(H, W, 120, 18), 0, 1) * 0.6 + np.clip(0.5 + 0.5 * noise(H, W, 70), 0, 1) * 0.4
    pool = np.clip((v / ph - 0.6) / 0.4, 0, 1) ** 2
    sky = 0.06 * (1 - v / ph)
    c = 0.4 * (1 + tone + sky + (dust - 0.5) * 0.4 + pool * 0.18) * (1 - 0.4 * seam)
    col = np.dstack([c, c, c * 1.01])
    r = 0.45 + dust * 0.2 + pool * 0.1 + seam * 0.2
    save('canopy', col, np.clip(r, 0, 1), 0.5 - seam * 0.4 + noise(H, W, 90) * 0.05, 1 - 0.4 * seam, k=1.5, size=[5.2, 4.0])


def soffit():
    """Fine, soft ribs of the aluminium soffit."""
    H = W = 512
    y, x = np.mgrid[0:H, 0:W].astype(np.float32)
    p = 16
    ph_ = (x % p) / p
    wave = np.cos(ph_ * 2 * np.pi)
    groove = np.clip(wave - 0.55, 0, 1) / 0.45
    c = 0.47 * (1 - 0.22 * groove) * (1 + 0.03 * noise(H, W, 128))
    save('soffit', np.dstack([c, c, c]), 0.6 + 0.1 * groove, 0.5 - 0.5 * groove, 1 - 0.3 * groove, k=0.8, size=[4.8, 4.8])


def parasol():
    """Two gores of parasol cloth above their valance, one with lettering."""
    W, H = 768, 512
    bg = (0, 96, 86)
    im = Image.new('RGB', (W, H), bg); d = ImageDraw.Draw(im)
    d.text((W * 0.75, H * 0.91), 'STARBUCKS COFFEE', font=font(36), fill=(245, 248, 246), anchor='mm')
    a = lin(np.asarray(im))
    y, x = np.mgrid[0:H, 0:W].astype(np.float32)
    u = (x % (W / 2)) / (W / 2)
    fold = 0.92 + 0.12 * np.sin(u * np.pi) + 0.03 * noise(H, W, 60, 12)
    edge = np.clip(1 - np.minimum(u, 1 - u) * 60, 0, 1)
    a = a * (fold * (1 - 0.25 * edge))[..., None]
    save('parasol', a, 0.9, 0.5 + fold * 0.3, np.ones((H, W)), k=4, size=[2.4, 1.6], mode='color')


def emblem():
    """Round cafe emblem: a white ring and a simple crowned figure on green."""
    N = 512
    g, w = (0, 112, 74), (246, 248, 244)
    im = Image.new('RGB', (N, N), g); d = ImageDraw.Draw(im)
    c = N / 2
    disc_ = lambda r, col, dx=0, dy=0: d.ellipse((c + dx - r, c + dy - r, c + dx + r, c + dy + r), fill=col)
    disc_(236, w); disc_(214, g)
    for s in (-1, 1):
        for k in range(4):
            pts = [(c + s * (70 + k * 30 + 12 * np.sin(t * 9)), c - 60 + t * 230) for t in np.linspace(0, 1, 30)]
            d.line(pts, fill=w, width=14, joint='curve')
    d.ellipse((c - 52, c - 90, c + 52, c + 40), fill=w)
    d.polygon([(c - 60, c - 70), (c - 70, c - 150), (c - 30, c - 110), (c, c - 170), (c + 30, c - 110), (c + 70, c - 150), (c + 60, c - 70)], fill=w)
    d.polygon([(c - 30, c + 30), (c + 30, c + 30), (c + 45, c + 190), (c - 45, c + 190)], fill=w)
    for s in (-1, 1): d.ellipse((c + s * 22 - 10, c - 40, c + s * 22 + 10, c - 28), fill=g)
    d.arc((c - 18, c - 10, c + 18, c + 12), 20, 160, fill=g, width=6)
    a = lin(np.asarray(im.resize((256, 256), Image.LANCZOS)))
    save('emblem', a, 0.6 + 0.4 * a[..., 0], np.full((256, 256), 0.5), np.ones((256, 256)), size=[0.9, 0.9], mode='color', glowMask=True, rough=0.4)


def frost():
    """Four panes of frosted, point-fixed glass with faint shapes behind and a soft sheen."""
    n, pw, H = 4, 128, 256
    W = n * pw
    y, x = np.mgrid[0:H, 0:W].astype(np.float32)
    i = (x // pw).astype(int); u, v = (x % pw) / pw, y / H
    tone = rng.normal(0, 0.06, n)[i]
    shapes = noise(H, W, 90, 50) * 0.12 + noise(H, W, 200, 120) * 0.1
    sheen = 0.25 * np.exp(-((v - 0.25) / 0.25) ** 2)
    e = np.minimum(u, 1 - u) * pw
    c = 0.4 * (1 + tone + shapes + sheen - 0.15 * v) * (1 - 0.5 * np.clip(1.5 - e, 0, 1))
    save('frost', np.dstack([c * 0.92, c, c * 1.02]), 0.35 + 0.1 * noise(H, W, 80), np.full((H, W), 0.5), np.ones((H, W)), size=[5.6, 2.6])


panels("clad", 8, 6, 128, 192)
panels("stain", 8, 2, 128, 144, stain=0.22, rough=0.75, size=(6.4, 1.8))
big_banner()
tall_banner('tall0', (110, 50, 100))
tall_banner('tall1', (60, 72, 115))
tall_banner('tall2', (185, 45, 55))
canopy_glass()
soffit()
parasol()
emblem()
frost()
json.dump(META, open(f'{TMP}/tiles.json', 'w'))
pack.main(TMP, sys.argv[1], 2048)
shutil.rmtree(TMP)
# The baker resolves maps from the site's data folder, one level above this round's.
man = json.load(open(f'{sys.argv[1]}/sculpt.json'))
for k in ('albedo', 'normal', 'orm'):
    man[k] = f'{os.path.basename(os.path.abspath(sys.argv[1]))}/{man[k]}'
json.dump(man, open(f'{sys.argv[1]}/sculpt.json', 'w'), indent=1)
