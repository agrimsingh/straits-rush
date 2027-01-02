#!/usr/bin/env python3
"""Paints the phone city's shared atlases from the desktop material scans and procedural facades.

usage: python3 tools/phone/city/textures.py <outdir> [assets=public/__cursor/assets]
Writes facade-atlas.png, facade-atlas-mask.png, trees-atlas.png, ground-detail_data.png and
src/phone/city/atlas.json (tile table read by the baker and the runtime).
Needs Pillow and numpy.
"""
import json, math, os, random, sys, glob
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

OUT = sys.argv[1]
A = sys.argv[2] if len(sys.argv) > 2 else 'public/__cursor/assets'
os.makedirs(OUT, exist_ok=True)
rng = random.Random(7)
nrng = np.random.default_rng(7)

_cache = {}
def img(p, mode='RGB'):
    k = (p, mode)
    if k not in _cache:
        f = glob.glob(os.path.join(A, p))[0]
        _cache[k] = Image.open(f).convert(mode)
    return _cache[k]

def arr(im): return np.asarray(im, dtype=np.float32) / 255.0
def toimg(a): return Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8))

MATS = [m['name'] for m in json.load(open(os.path.join(A, 'buildings/hero/mats-interim/mats.json')))['materials']]
GROUND = [m['name'] for m in json.load(open(os.path.join(A, 'lookdev/nature/ground.json')))]

def mat(name):
    i = MATS.index(name); im = img('buildings/hero/mats-interim/albedo.webp')
    x, y = (i % 6) * 768, (i // 6) * 768
    return im.crop((x, y, x + 768, y + 768))
def gmat(name):
    i = GROUND.index(name); im = img('lookdev/nature/ground-albedo.jpg')
    return im.crop((0, i * 1024, 1024, i * 1024 + 1024))
def room(i):
    im = img('buildings/hero/mats-interim/rooms.webp'); x, y = (i % 8) * 384, (i // 8) * 384
    return im.crop((x + 70, y + 80, x + 314, y + 300))
def sroom(i):
    im = img('buildings/shophouse/rooms.jpg'); x, y = (i % 8) * 512, (i // 8) * 512
    return im.crop((x + 90, y + 110, x + 422, y + 400))
def cross(i):
    im = img('roads/iterate/cross-photo.webp'); x, y = (i % 4) * 512, (i // 4) * 512
    return im.crop((x, y, x + 512, y + 512))
def river(b): return img('tracks/it-riverbank/atlas.webp').crop(b)
def hok(b): return img('lookdev/hokien/fronts.jpg').crop(b)
def smith(b): return img('buildings/hero/sites/sw-smith-st-north/*.albedo.*.webp').crop(b)

def noise(n, scale, seed=0, aniso=1.0):
    """Tileable value noise in 0..1."""
    r = np.random.default_rng(seed)
    out = np.zeros((n, n), np.float32); amp = 1; tot = 0
    for o in range(4):
        gx = max(2, int(scale * 2 ** o)); gy = max(2, int(scale * 2 ** o * aniso))
        g = r.random((gy, gx)).astype(np.float32)
        ys = np.arange(n) / n * gy; xs = np.arange(n) / n * gx
        y0 = ys.astype(int); x0 = xs.astype(int); fy = (ys - y0)[:, None]; fx = (xs - x0)[None, :]
        fy = fy * fy * (3 - 2 * fy); fx = fx * fx * (3 - 2 * fx)
        a = g[y0 % gy][:, x0 % gx]; b = g[y0 % gy][:, (x0 + 1) % gx]; c = g[(y0 + 1) % gy][:, x0 % gx]; d = g[(y0 + 1) % gy][:, (x0 + 1) % gx]
        out += amp * ((a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy); tot += amp; amp *= 0.5
    return out / tot

S = 480  # authoring size

def tex(im, reps=1, size=S):
    n = max(8, size // reps)
    t = arr(im.resize((n, n), Image.LANCZOS))
    return np.tile(t, (reps + 1, reps + 1, 1))[:size, :size].copy()

def neutral(t, level=0.86, contrast=1.0):
    l = t.mean(axis=2, keepdims=True); m = l.mean()
    return np.repeat(np.clip(level + (l - m) / max(m, 0.05) * contrast * 0.5, 0, 1), 3, axis=2)

class Tile:
    def __init__(s, base=None, tint=1.0):
        s.c = np.full((S, S, 3), 0.8, np.float32) if base is None else base.copy()
        s.m = np.zeros((S, S, 3), np.float32); s.m[..., 1] = tint
    def sl(s, x0, y0, x1, y1):
        x0, y0, x1, y1 = [int(round(v)) for v in (x0, y0, x1, y1)]
        return slice(max(0, y0), min(S, max(0, y1))), slice(max(0, x0), min(S, max(0, x1)))
    def rect(s, x0, y0, x1, y1, col, tint=0.0, glass=0.0, emit=0.0, grain=0.0):
        a, b = s.sl(x0, y0, x1, y1)
        h, w = s.c[a, b].shape[:2]
        if h == 0 or w == 0: return
        col = np.array(col if not isinstance(col, (int, float)) else (col, col, col), np.float32)
        s.c[a, b] = col
        if grain: s.c[a, b] += (nrng.random((h, w, 1)) - 0.5) * grain
        s.m[a, b] = (glass, tint, emit)
    def shade(s, x0, y0, x1, y1, k):
        a, b = s.sl(x0, y0, x1, y1); s.c[a, b] *= k
    def vgrad(s, x0, y0, x1, y1, k0, k1):
        a, b = s.sl(x0, y0, x1, y1); h = s.c[a, b].shape[0]
        if h: s.c[a, b] *= np.linspace(k0, k1, h, dtype=np.float32)[:, None, None]
    def hgrad(s, x0, y0, x1, y1, k0, k1):
        a, b = s.sl(x0, y0, x1, y1); w = s.c[a, b].shape[1]
        if w: s.c[a, b] *= np.linspace(k0, k1, w, dtype=np.float32)[None, :, None]
    def pic(s, x0, y0, x1, y1, im, k=1.0, tint=0.0, glass=0.0, emit=0.0, col=(1, 1, 1)):
        a, b = s.sl(x0, y0, x1, y1); h, w = s.c[a, b].shape[:2]
        if h == 0 or w == 0: return
        s.c[a, b] = arr(im.resize((w, h), Image.LANCZOS)) * k * np.array(col, np.float32)
        s.m[a, b] = (glass, tint, emit)
    def grime(s, amt=0.12, seed=1, streak=0.0):
        n = noise(S, 3, seed)
        s.c *= (1 - amt + amt * 2 * n)[..., None]
        if streak:
            st = noise(S, 10, seed + 50, aniso=0.3)
            s.c *= (1 - streak * 0.45 * np.clip(st - 0.5, 0, 1) * 2)[..., None]
    def window(s, x0, y0, x1, y1, interior=None, depth=6, frame=(0.2, 0.2, 0.21), fw=3, bars=(1, 0), glass=0.8, dark=0.5, blind=None, emit=1.0, sill=True):
        # reveal
        if depth:
            s.shade(x0, y0, x1, y1, 0.62)
            s.vgrad(x0, y0, x1, y0 + depth, 0.55, 0.8)
            s.shade(x0, y0, x0 + depth * 0.7, y1, 0.75)
            x0 += depth * 0.7; x1 -= depth * 0.5; y0 += depth; y1 -= depth * 0.3
        s.rect(x0, y0, x1, y1, frame)
        ix0, iy0, ix1, iy1 = x0 + fw, y0 + fw, x1 - fw, y1 - fw
        if interior is None: interior = room(rng.randrange(0, 12))
        s.pic(ix0, iy0, ix1, iy1, interior, k=dark, glass=glass, emit=emit * rng.uniform(0.75, 1.0))
        s.vgrad(ix0, iy0, ix1, iy0 + (iy1 - iy0) * 0.35, 0.55, 1.0)
        if blind is None: blind = rng.choice([0, 0, 0.2, 0.35, 0.6])
        if blind:
            by = iy0 + (iy1 - iy0) * blind
            bc = rng.choice([(0.72, 0.7, 0.64), (0.62, 0.62, 0.6), (0.78, 0.74, 0.66)])
            s.rect(ix0, iy0, ix1, by, bc, glass=0.35, emit=0.55)
            for yy in range(int(iy0), int(by), 5): s.shade(ix0, yy, ix1, yy + 2, 0.9)
            s.vgrad(ix0, iy0, ix1, by, 0.7, 1.0)
        for i in range(1, bars[0] + 1):
            x = ix0 + (ix1 - ix0) * i / (bars[0] + 1); s.rect(x - fw * 0.7, iy0, x + fw * 0.7, iy1, frame)
        for i in range(1, bars[1] + 1):
            y = iy0 + (iy1 - iy0) * (i / (bars[1] + 1) if bars[1] > 1 else 0.3); s.rect(ix0, y - fw * 0.7, ix1, y + fw * 0.7, frame)
        if sill:
            s.rect(x0 - depth, y1, x1 + depth, y1 + 5, 0.95, tint=0.6)
            s.vgrad(x0 - depth, y1 + 5, x1 + depth, y1 + 14, 0.6, 1.0)
    def stain(s, x0, x1, y, length=40, k=0.8):
        a, b = s.sl(x0, y, x1, y + length); h, w = s.c[a, b].shape[:2]
        if h == 0 or w == 0: return
        cols = np.convolve(nrng.random(w + 8), np.ones(6) / 6, 'same')[4:4 + w]
        f = 1 - (1 - k) * np.linspace(1, 0, h)[:, None] * (cols[None, :] * 1.6)
        s.c[a, b] *= f[..., None]
    def louvre(s, x0, y0, x1, y1, col, step=7, emit=0.0, tint=0.0):
        s.rect(x0, y0, x1, y1, col, tint=tint, emit=emit)
        for y in range(int(y0) + 4, int(y1) - 4, step):
            s.shade(x0 + 4, y, x1 - 4, y + step * 0.4, 0.6)
            s.shade(x0 + 4, y + step * 0.4, x1 - 4, y + step * 0.6, 1.12)
        s.shade(x0, y0, x1, y0 + 3, 0.75); s.shade(x0, y1 - 3, x1, y1, 0.7); s.shade(x0, y0, x0 + 3, y1, 0.8); s.shade(x1 - 3, y0, x1, y1, 0.8)
    def arch(s, x0, y0, x1, y1, fn_inside):
        pass

tiles = []  # (name, tile, meta)
def add(name, t, cx=1, cy=1, kind='wall', wrap=True):
    tiles.append((name, t, dict(name=name, cx=cx, cy=cy, kind=kind), wrap))

PLASTER = neutral(tex(mat('plaster'), 2), 0.88, 0.6)
PLASTER = PLASTER - (PLASTER.mean(0, keepdims=True) - PLASTER.mean()) * 0.8
CONC = neutral(tex(mat('concrete'), 2), 0.84, 1.2)
STONE = neutral(tex(mat('limestone'), 2), 0.86, 1.0)
GRAN = neutral(tex(mat('granite'), 2), 0.82, 1.2)
METAL = neutral(tex(mat('aluminium'), 2), 0.84, 0.8)

def curtain(name, cx, cy, spandrel, mull, sp_col=0.55, mull_col=0.8, dark=0.62, glass=1.0, horiz=0):
    t = Tile(METAL, 1.0); cw, ch = S / cx, S / cy
    for j in range(cy):
        for i in range(cx):
            x, y = i * cw, j * ch
            r = room(rng.randrange(0, 12))
            v = dark * rng.uniform(0.85, 1.15)
            gy1 = y + ch * (1 - spandrel)
            t.pic(x, y, x + cw, gy1, r, k=v, glass=glass, emit=rng.uniform(0.8, 1.0), tint=0.35)
            t.vgrad(x, y, x + cw, gy1, 0.8, 1.1)
            if rng.random() < 0.3:
                t.rect(x, y, x + cw, y + (gy1 - y) * rng.uniform(0.15, 0.6), (0.66, 0.66, 0.64), glass=0.6, emit=0.6, tint=0.2)
            t.rect(x, gy1, x + cw, y + ch, sp_col * rng.uniform(0.95, 1.05), tint=0.8, glass=0.5 if sp_col < 0.6 else 0.15)
            t.vgrad(x, gy1, x + cw, gy1 + 6, 0.7, 1)
            t.rect(x, gy1 - 2, x + cw, gy1 + 2, mull_col, tint=0.5)
            if horiz:
                t.rect(x, gy1, x + cw, gy1 + horiz, 0.95, tint=1)
                t.vgrad(x, gy1 + horiz, x + cw, gy1 + horiz + 8, 0.5, 1)
    for i in range(cx + 1):
        x = i * cw
        t.rect(x - mull / 2, 0, x + mull / 2, S, mull_col, tint=0.6)
        t.hgrad(x + mull / 2, 0, x + mull / 2 + 6, S, 0.6, 1)
        t.shade(x - mull / 2, 0, x - mull / 2 + 2, S, 1.15)
    for j in range(cy + 1):
        t.rect(0, j * ch - 2, S, j * ch + 2, mull_col * 0.9, tint=0.5)
    add(name, t, cx, cy, 'glass')

curtain('curtain', 4, 4, 0.22, 4, 0.5, 0.75)
curtain('curtain2', 6, 4, 0.3, 5, 0.7, 0.85, dark=0.55)
curtain('bands', 6, 4, 0.4, 3, 0.85, 0.6, dark=0.5, horiz=14)
curtain('mullion', 8, 4, 0.15, 9, 0.55, 0.9, dark=0.55)

def grid(name, base, cx, cy, ww, wh, sill, depth=8, bars=(1, 0), frame=(0.22, 0.22, 0.23), rooms=(0, 12), ledge=0, pier=0, dark=0.55, kind='wall', blind=None, extra=None):
    t = Tile(base, 1.0); t.grime(0.06, len(tiles), 0.15); cw, ch = S / cx, S / cy
    for j in range(cy):
        for i in range(cx):
            x, y = i * cw, j * ch
            x0 = x + cw * (1 - ww) / 2; x1 = x0 + cw * ww; y1 = y + ch * (1 - sill); y0 = y1 - ch * wh
            r = room(rng.randrange(*rooms)) if rooms else sroom(rng.randrange(32))
            t.window(x0, y0, x1, y1, r, depth=depth, bars=bars, frame=frame, dark=dark, blind=blind)
            if rng.random() < 0.5: t.stain(x0, x1, y1 + 10, ch * 0.25, 0.82)
            if extra: extra(t, x, y, cw, ch, (x0, y0, x1, y1))
    if ledge:
        for j in range(cy):
            y = j * ch
            t.rect(0, y, S, y + ledge, 0.95, tint=0.7); t.vgrad(0, y + ledge, S, y + ledge + ledge * 1.6, 0.5, 1)
    if pier:
        for i in range(cx + 1):
            x = i * cw
            t.rect(x - pier / 2, 0, x + pier / 2, S, 0.95, tint=0.8)
            t.shade(x - pier / 2, 0, x - pier / 2 + 3, S, 1.1)
            t.hgrad(x + pier / 2, 0, x + pier / 2 + pier * 0.8, S, 0.55, 1)
    add(name, t, cx, cy, kind)
    return t

grid('grid', CONC, 4, 4, 0.72, 0.62, 0.2, depth=10)
grid('ribbon', CONC, 4, 4, 1.0, 0.55, 0.25, depth=0, bars=(1, 0), ledge=10)
grid('vertical', STONE, 6, 4, 0.6, 0.9, 0.05, depth=8, bars=(0, 1), pier=14)
grid('punched', PLASTER, 3, 3, 0.5, 0.55, 0.25, depth=10, bars=(1, 1), rooms=(28, 32))
grid('punched2', GRAN, 4, 4, 0.62, 0.6, 0.22, depth=12, bars=(1, 0), frame=(0.5, 0.5, 0.5))
grid('eggcrate', CONC, 4, 4, 0.8, 0.78, 0.1, depth=16, bars=(1, 0), pier=12, ledge=12, dark=0.45)

def ac(t, x, y, cw, ch, w):
    if rng.random() < 0.35:
        ax, ay = w[0] + 6, w[3] + 12
        t.rect(ax, ay, ax + 34, ay + 22, (0.78, 0.77, 0.73)); t.rect(ax + 4, ay + 4, ax + 20, ay + 18, (0.3, 0.3, 0.3))
        t.vgrad(ax, ay + 22, ax + 34, ay + 30, 0.6, 1)
grid('home', PLASTER, 3, 3, 0.6, 0.5, 0.36, depth=8, bars=(2, 0), frame=(0.55, 0.55, 0.55), rooms=(28, 32), extra=ac)

def balcony(name, cx, cy, rail='glass', wide=0.8):
    t = Tile(PLASTER, 1.0); t.grime(0.05, 3); cw, ch = S / cx, S / cy
    for j in range(cy):
        for i in range(cx):
            x, y = i * cw, j * ch
            x0, x1 = x + cw * (1 - wide) / 2, x + cw * (1 + wide) / 2
            y0, y1 = y + 12, y + ch - 6
            t.rect(x0, y0, x1, y1, 0.55, tint=1)
            t.window(x0 + 10, y0 + 14, x1 - 10, y1 - 4, room(rng.randrange(28, 32)), depth=0, bars=(2, 0), dark=0.6, sill=False, blind=rng.choice([0, 0, 0.3]))
            t.vgrad(x0, y0, x1, y0 + ch * 0.5, 0.35, 1.0)
            t.hgrad(x0, y0, x0 + 18, y1, 0.5, 1)
            ry = y1 - ch * 0.3
            if rail == 'glass':
                a, b = t.sl(x0, ry, x1, y1); t.c[a, b] = t.c[a, b] * 0.6 + np.array([0.2, 0.25, 0.27]); t.m[a, b] = (0.6, 0, 0.4)
                t.rect(x0, ry, x1, ry + 4, 0.75)
            elif rail == 'bars':
                for xx in range(int(x0), int(x1), 9): t.rect(xx, ry, xx + 3, y1, 0.25)
                t.rect(x0, ry, x1, ry + 5, 0.3)
            else:
                t.rect(x0, ry, x1, y1, 0.92, tint=1); t.rect(x0, ry - 4, x1, ry, 0.98, tint=0.3); t.vgrad(x0, ry, x1, ry + 8, 0.75, 1)
            if rng.random() < 0.3:
                t.pic(x0 + 8, ry - 14, x0 + 40, ry + 6, mat('foliage'), k=0.9)
            t.rect(x0 - 4, y1, x1 + 4, y + ch + 4, 0.97, tint=0.5)
    add(name, t, cx, cy)
balcony('balcony', 3, 3, 'glass')
balcony('balcony2', 3, 3, 'solid', 0.7)
balcony('corridor', 3, 3, 'bars', 0.96)

def hdb():
    t = Tile(PLASTER, 1.0); t.grime(0.06, 9, 0.2); cx, cy = 3, 3; cw, ch = S / cx, S / cy
    for j in range(cy):
        for i in range(cx):
            x, y = i * cw, j * ch
            t.rect(x, y + ch * 0.78, x + cw, y + ch, (0.75, 0.62, 0.5), tint=0.5)
            if i == 1:
                t.window(x + 40, y + 30, x + 120, y + 110, room(30), depth=8, bars=(1, 0), frame=(0.7, 0.7, 0.7), blind=0.4)
            else:
                t.window(x + 18, y + 28, x + cw - 18, y + 112, room(rng.randrange(28, 32)), depth=8, bars=(3, 1), frame=(0.75, 0.75, 0.72), dark=0.6)
                t.rect(x + 10, y + 18, x + cw - 10, y + 26, 0.97, tint=0.4); t.vgrad(x + 10, y + 26, x + cw - 10, y + 44, 0.5, 1)
                if rng.random() < 0.4:
                    for k in range(5):
                        c = rng.choice([(0.8, 0.3, 0.3), (0.3, 0.45, 0.7), (0.9, 0.9, 0.85), (0.85, 0.7, 0.3)])
                        t.rect(x + 30 + k * 18, y + 100, x + 44 + k * 18, y + 100 + rng.uniform(14, 26), c)
    add('hdb', t, cx, cy)
hdb()

def shophouse(name, n, shutter, mode):
    t = Tile(PLASTER, 1.0); t.grime(0.08, 20 + n, 0.25)
    trim = (0.93, 0.91, 0.85)
    # pilasters and cornice
    for x in (0, S - 26):
        t.rect(x, 0, x + 26, S, trim, tint=0.3); t.shade(x, 0, x + 4, S, 1.05); t.shade(x + 21, 0, x + 26, S, 0.75)
        t.rect(x + 8, 80, x + 18, S - 70, trim, tint=0.3); t.shade(x + 8, 80, x + 18, S - 70, 0.85)
    t.hgrad(26, 0, 40, S, 0.7, 1)
    t.rect(0, 0, S, 34, trim, tint=0.3); t.shade(0, 12, S, 16, 0.7); t.vgrad(0, 34, S, 70, 0.5, 1)
    for x in range(30, S - 30, 16): t.shade(x, 20, x + 8, 32, 0.72)
    t.rect(0, S - 22, S, S, trim, tint=0.3); t.shade(0, S - 22, S, S - 18, 1.05)
    span = S - 80; w = span / n
    for i in range(n):
        x0 = 40 + i * w + w * 0.14; x1 = 40 + (i + 1) * w - w * 0.14; y0, y1 = 120, 390
        # surround
        t.rect(x0 - 14, y0 - 14, x1 + 14, y1 + 8, trim, tint=0.2)
        t.hgrad(x1 + 14, y0 - 10, x1 + 24, y1 + 10, 0.7, 1)
        if mode == 'arch':
            cxm, r = (x0 + x1) / 2, (x1 - x0) / 2
            yy, xx = np.mgrid[0:S, 0:S]
            d = np.hypot(xx - cxm, yy - y0)
            ring = (d < r + 14) & (yy < y0); t.c[ring] = trim; t.m[ring] = (0, 0.2, 0)
            inner = (d < r) & (yy < y0); t.c[inner] = (0.16, 0.14, 0.12); t.m[inner] = (0.5, 0, 0.8)
            ang = np.arctan2(yy - y0, xx - cxm); spoke = inner & (np.abs(((ang / math.pi * 6) % 1) - 0.5) > 0.42)
            t.c[spoke] = shutter; t.m[spoke] = (0, 0, 0)
        else:
            t.rect(x0 - 22, y0 - 34, x1 + 22, y0 - 18, trim, tint=0.2); t.vgrad(x0 - 20, y0 - 18, x1 + 20, y0 - 4, 0.55, 1)
            t.rect(x0 + 10, y0 - 60, x1 - 10, y0 - 44, (0.3, 0.3, 0.28))
            for xx in range(int(x0 + 14), int(x1 - 12), 12): t.rect(xx, y0 - 58, xx + 5, y0 - 46, trim)
        state = rng.random()
        if state < 0.4:
            mid = (x0 + x1) / 2
            t.louvre(x0, y0, mid, y1, shutter, 10, emit=0.12); t.louvre(mid, y0, x1, y1, shutter, 10, emit=0.12)
            t.rect(x0, (y0 + y1) / 2 - 5, x1, (y0 + y1) / 2 + 5, shutter)
        else:
            t.window(x0, y0, x1, y1, sroom(rng.randrange(32)), depth=10, frame=shutter, fw=6, bars=(1, 2), dark=0.7, blind=0, sill=False, glass=0.5)
            sw = (x1 - x0) * 0.22
            t.louvre(x0, y0, x0 + sw, y1, shutter, 10); t.louvre(x1 - sw, y0, x1, y1, shutter, 10)
        t.vgrad(x0, y0, x1, y0 + 30, 0.5, 1)
        t.rect(x0 - 20, y1, x1 + 20, y1 + 12, trim, tint=0.2); t.vgrad(x0 - 18, y1 + 12, x1 + 18, y1 + 30, 0.55, 1)
        t.stain(x0, x1, y1 + 20, 50, 0.8)
        # vent tiles under sill
        for k in range(4):
            vx = x0 + (x1 - x0) * (k + 0.5) / 4
            t.rect(vx - 6, y1 + 30, vx + 6, y1 + 44, (0.25, 0.45, 0.4))
    add(name, t, 1, 1, 'shop')
shophouse('shophouse', 3, (0.25, 0.4, 0.32), 'flat')
shophouse('shophouse2', 2, (0.45, 0.3, 0.2), 'arch')
shophouse('shophouse3', 3, (0.3, 0.38, 0.5), 'arch')
shophouse('shophouse4', 2, (0.55, 0.22, 0.18), 'flat')

def colonial(name, arched):
    t = Tile(PLASTER, 1.0); t.grime(0.07, 31, 0.2); cx, cy = 3, 2; cw, ch = S / cx, S / cy
    yy, xx = np.mgrid[0:S, 0:S]
    for y in range(0, S, 24): t.shade(0, y, S, y + 2, 0.9)
    for j in range(cy):
        y = j * ch
        t.rect(0, y, S, y + 14, 0.97, tint=0.5); t.vgrad(0, y + 14, S, y + 34, 0.55, 1)
        for i in range(cx):
            x = i * cw; x0, x1, y0, y1 = x + 44, x + cw - 44, y + 80, y + ch - 40
            t.rect(x0 - 10, y0 - 10, x1 + 10, y1 + 6, 0.97, tint=0.4)
            if arched:
                cxm, r = (x0 + x1) / 2, (x1 - x0) / 2; d = np.hypot(xx - cxm, yy - y0)
                o = (d < r + 10) & (yy < y0); t.c[o] = 0.97; t.m[o] = (0, 0.4, 0)
                n_ = (d < r) & (yy < y0); t.c[n_] = (0.15, 0.16, 0.16); t.m[n_] = (0.6, 0, 0.8)
                t.rect(cxm - 7, y0 - r - 14, cxm + 7, y0 - r + 4, 0.9, tint=0.4)
            else:
                t.rect(x0 - 16, y0 - 24, x1 + 16, y0 - 12, 0.97, tint=0.4); t.vgrad(x0 - 14, y0 - 12, x1 + 14, y0, 0.55, 1)
            t.window(x0, y0, x1, y1, room(rng.randrange(8, 12)), depth=10, frame=(0.3, 0.32, 0.3), fw=5, bars=(1, 2), dark=0.55, blind=rng.choice([0, 0.3]))
            t.stain(x0, x1, y1 + 14, 26, 0.85)
    add(name, t, cx, cy)
colonial('arched', True)
colonial('colonial', False)

def mall():
    t = Tile(STONE, 1.0); t.grime(0.05, 4)
    for x in range(0, S, 120): t.shade(x, 0, x + 3, S, 0.6)
    for y in range(0, S, 60): t.shade(0, y, S, y + 3, 0.65)
    t.window(0, 150, S, 300, room(17), depth=0, bars=(7, 0), dark=0.75, blind=0, frame=(0.3, 0.3, 0.3))
    t.vgrad(0, 150, S, 200, 0.5, 1)
    t.rect(0, 130, S, 150, 0.95, tint=0.6)
    add('mall', t, 4, 1)
mall()
def carpark():
    t = Tile(CONC, 1.0); t.grime(0.1, 5, 0.3)
    for j in range(3):
        y = j * 160
        t.pic(0, y + 20, S, y + 100, hok((448, 672, 1024, 960)), k=0.8, emit=0.5)
        t.vgrad(0, y + 20, S, y + 60, 0.4, 1)
        for x in range(0, S, 160): t.rect(x, y, x + 22, y + 160, 0.85, tint=1); t.hgrad(x + 22, y + 20, x + 36, y + 100, 0.6, 1)
    add('carpark', t, 3, 3)
carpark()

def plain(name, t, kind='plain'): add(name, t, 1, 1, kind)
t = Tile(PLASTER); t.grime(0.07, 11, 0.1); plain('plaster', t)
t = Tile(CONC); t.grime(0.1, 12, 0.3)
for x in range(0, S, 240): t.shade(x, 0, x + 3, S, 0.7)
for y in range(0, S, 160): t.shade(0, y, S, y + 3, 0.7)
plain('concrete', t)
t = Tile(STONE); t.grime(0.06, 13)
for j, y in enumerate(range(0, S, 80)):
    t.shade(0, y, S, y + 3, 0.65)
    for x in range((j % 2) * 80, S, 160): t.shade(x, y, x + 3, y + 80, 0.65)
plain('stone', t)
t = Tile(tex(mat('louvre'), 2), 0.6); plain('louvre', t)
t = Tile(METAL, 1)
for x in range(0, S, 20): t.hgrad(x, 0, x + 10, S, 0.75, 1.1); t.hgrad(x + 10, 0, x + 20, S, 1.1, 0.75)
t.grime(0.08, 14, 0.3); plain('cladding', t)
# brick
t = Tile(None, 0.7)
for j, y in enumerate(range(0, S, 20)):
    for x in range(-30 * (j % 2), S, 60):
        v = rng.uniform(0.7, 1.0); t.rect(x, y, x + 60, y + 20, (v, v * 0.8, v * 0.72), tint=0.8, grain=0.08)
        t.rect(x, y, x + 60, y + 3, 0.85, tint=0.2); t.rect(x, y, x + 3, y + 20, 0.85, tint=0.2)
t.grime(0.1, 15); plain('brick', t)
# clay roof
t = Tile(None, 0.8)
for j, y in enumerate(range(0, S, 40)):
    for x in range(0, S, 30):
        v = rng.uniform(0.72, 1.0); t.rect(x, y, x + 30, y + 40, (v, v * 0.92, v * 0.88), tint=0.9, grain=0.06)
        t.hgrad(x, y, x + 15, y + 40, 0.6, 1.1); t.hgrad(x + 15, y, x + 30, y + 40, 1.1, 0.6)
    t.vgrad(0, y, S, y + 12, 0.5, 1)
t.grime(0.18, 16); plain('clay', t, 'roof')
t = Tile(neutral(tex(mat('roof'), 2), 0.82, 1.3)); t.grime(0.15, 17)
for x in range(0, S, 160): t.shade(x, 0, x + 3, S, 0.8)
plain('roof', t, 'roof')
t = Tile(tex(mat('foliage'), 3), 0.2); t.grime(0.2, 18); plain('foliage', t, 'roof')
t = Tile(tex(gmat('pavers'), 2), 0.3); plain('paving', t, 'roof')
t = Tile(tex(mat('timber'), 2), 0.2); plain('timber', t)
t = Tile(None, 0); t.pic(0, 0, S, S, river((0, 640, 640, 1000)).resize((S, S))); plain('quay', t)
t = Tile(None, 0); t.pic(0, 0, S, S, river((0, 0, 500, 500))); plain('rubble', t)
t = Tile(None, 0); t.rect(0, 0, S, S, (0.2, 0.5, 0.6), glass=0.8, emit=0.25); t.grime(0.15, 19); plain('pool', t, 'roof')
t = Tile(None, 0); t.rect(0, 0, S, S, (0.12, 0.16, 0.24), glass=0.7)
for x in range(0, S, 60): t.rect(x, 0, x + 3, S, 0.6)
for y in range(0, S, 80): t.rect(0, y, S, y + 3, 0.6)
plain('solar', t, 'roof')
t = Tile(None, 1); t.rect(0, 0, S, S, 0.9, tint=1, emit=1); plain('glow', t, 'glow')
t = Tile(None, 1); t.rect(0, 0, S, S, 0.9, tint=1); t.grime(0.04, 2); plain('flat', t)
t = Tile(None, 1)
for i in range(8):
    t.rect(i * 60, 0, i * 60 + 60, S, 0.85, tint=1, grain=0.05); t.shade(i * 60, 0, i * 60 + 4, S, 0.7)
t.grime(0.1, 77); t.vgrad(0, 0, S, S, 0.7, 1.05); plain('awning', t)
t = Tile(None, 0); t.pic(0, 0, S, S, cross(13)); plain('hedge', t)
t = Tile(tex(cross(1), 1), 0.2); plain('asphalt', t, 'roof')

# ground floor fronts: one unit per tile
def front(name, im, frame=(0.15, 0.15, 0.16), bars=3, dark=0.85, top=0.16, side=0.05, door=True, emit=1.0):
    t = Tile(STONE, 1.0)
    x0, x1, y0, y1 = S * side, S * (1 - side), S * top, S - 8
    t.window(x0, y0, x1, y1, im, depth=10, frame=frame, fw=6, bars=(bars, 1), dark=dark, blind=0, sill=False, glass=0.45, emit=emit)
    t.vgrad(x0, y0, x1, y0 + 60, 0.5, 1)
    if door:
        c = S / 2; t.rect(c - 50, y0 + 130, c - 44, y1, frame); t.rect(c + 44, y0 + 130, c + 50, y1, frame); t.rect(c - 50, y0 + 130, c + 50, y0 + 138, frame)
        t.rect(c - 12, y0 + 220, c - 8, y0 + 280, 0.8); t.rect(c + 8, y0 + 220, c + 12, y0 + 280, 0.8)
    t.rect(0, S - 10, S, S, 0.35)
    t.vgrad(0, S - 80, S, S, 1, 0.8)
    add(name, t, 1, 1, 'front')
front('shop', room(16)); front('shop2', room(18), bars=2)
front('food', room(21), frame=(0.3, 0.2, 0.12), bars=2); front('food2', room(25), frame=(0.2, 0.25, 0.2), bars=3)
front('lobby', hok((0, 960, 512, 1248)), frame=(0.6, 0.6, 0.6), bars=3, top=0.06, side=0.02)
front('lobby2', hok((512, 960, 1024, 1248)), frame=(0.35, 0.3, 0.25), bars=3, top=0.06, side=0.02)
front('oldshop', smith((0, 1140, 440, 1400)), frame=(0.35, 0.22, 0.14), bars=1, door=False, top=0.08)
front('oldshop2', smith((0, 890, 440, 1130)), frame=(0.2, 0.3, 0.25), bars=1, door=False, top=0.08)
front('oldfood', river((0, 1360, 256, 1670)), frame=(0.4, 0.25, 0.15), bars=0, door=False, top=0.08, dark=1.0)
front('oldfood2', river((768, 1360, 1024, 1670)), frame=(0.25, 0.2, 0.15), bars=0, door=False, top=0.08, dark=1.0)
front('oldfood3', smith((450, 1820, 880, 2030)), frame=(0.3, 0.15, 0.1), bars=1, door=False, top=0.08)
t = Tile(CONC, 1); t.grime(0.12, 40, 0.4)
t.pic(60, 110, 420, 480, hok((0, 384, 256, 672)), k=0.9); t.vgrad(60, 110, 420, 170, 0.5, 1); t.rect(50, 90, 430, 110, 0.4)
add('service', t, 1, 1, 'front')
t = Tile(PLASTER, 1); t.grime(0.1, 41, 0.3)
t.rect(0, 380, S, S, 0.6, tint=0.6); t.vgrad(0, 380, S, S, 1, 0.75)
t.window(180, 120, 300, 470, room(13), depth=12, bars=(1, 1), dark=0.6, blind=0, sill=False)
t.window(40, 160, 140, 330, room(29), depth=10, bars=(1, 1), blind=0.4); t.window(340, 160, 440, 330, room(31), depth=10, bars=(1, 1), blind=0)
add('door', t, 1, 1, 'front')
t = Tile(PLASTER * 0.8, 1); t.grime(0.1, 55)
t.window(150, 130, 330, 470, room(14), depth=10, bars=(1, 0), dark=0.8, blind=0, sill=False)
t.rect(40, 200, 120, 330, (0.35, 0.4, 0.42)); t.rect(360, 180, 440, 300, (0.3, 0.42, 0.35))
t.vgrad(0, 0, S, 260, 0.5, 1); add('void', t, 1, 1, 'front')

# signs: 4 per tile
def font(names, size):
    for n in names:
        for d in ('/System/Library/Fonts/Supplemental/', '/System/Library/Fonts/', '/usr/share/fonts/truetype/dejavu/'):
            if os.path.exists(d + n): return ImageFont.truetype(d + n, size)
    return ImageFont.load_default(size)
SANS = ['Arial Bold.ttf', 'DejaVuSans-Bold.ttf']; SERIF = ['Georgia Bold.ttf', 'DejaVuSerif-Bold.ttf']; CJK = ['STHeiti Medium.ttc', 'Arial Unicode.ttf']
SIGNS = [
    [('金龍茶室', (0.55, 0.08, 0.06), (0.98, 0.82, 0.4)), ('KOPI & KAYA', (0.1, 0.25, 0.2), (0.95, 0.92, 0.8)), ('同安藥行', (0.12, 0.1, 0.08), (0.9, 0.7, 0.3)), ('HOCK LEE & CO', (0.92, 0.88, 0.78), (0.6, 0.1, 0.08))],
    [('南洋咖啡', (0.1, 0.2, 0.4), (0.98, 0.95, 0.85)), ('MAJU TEXTILES', (0.85, 0.6, 0.1), (0.3, 0.05, 0.05)), ('永興金莊', (0.6, 0.1, 0.1), (1, 0.9, 0.6)), ('BAK KUT TEH', (0.95, 0.95, 0.92), (0.1, 0.1, 0.1))],
    [('HARBOUR CAFE', (0.12, 0.12, 0.13), (0.95, 0.9, 0.8)), ('PHARMACY', (0.95, 0.95, 0.95), (0.05, 0.5, 0.3)), ('MERIDIAN BANK', (0.08, 0.2, 0.42), (1, 1, 1)), ('FRESH MART', (0.8, 0.25, 0.1), (1, 1, 1))],
    [('CORNER BAKERY', (0.93, 0.9, 0.84), (0.25, 0.2, 0.15)), ('NOODLE HOUSE', (0.7, 0.12, 0.1), (1, 0.95, 0.9)), ('OPTICAL', (0.2, 0.22, 0.25), (0.8, 0.9, 1)), ('BOOKS & GIFTS', (0.2, 0.35, 0.3), (1, 0.95, 0.85))],
    [('福滿樓', (0.5, 0.05, 0.05), (1, 0.85, 0.4)), ('CHOP WAH HIN', (0.15, 0.3, 0.45), (1, 1, 1)), ('新記肉骨茶', (0.95, 0.9, 0.75), (0.7, 0.1, 0.1)), ('SELERA KITCHEN', (0.1, 0.4, 0.25), (1, 0.9, 0.5))],
]
for si, group in enumerate(SIGNS):
    # drawn wide then squeezed: signs are about 6:1 in the world
    big = Image.new('RGB', (720, 480)); d = ImageDraw.Draw(big)
    for k, (txt, bg, fg) in enumerate(group):
        y = k * 120; B = tuple(int(v * 255) for v in bg); F = tuple(int(v * 255) for v in fg)
        d.rectangle([0, y, 720, y + 120], fill=B); d.rectangle([8, y + 8, 712, y + 112], outline=F, width=3)
        cjk = ord(txt[0]) > 255
        size = 80 if cjk else 64
        while True:
            f = font(CJK if cjk else (SERIF if k % 2 else SANS), size)
            w = d.textlength(txt, font=f)
            if w < 600 or size < 20: break
            size -= 4
        d.text((360, y + 60), txt, font=f, fill=F, anchor='mm')
    t = Tile(arr(big.resize((S, S), Image.LANCZOS)), 0); t.m[..., 2] = 0.7
    for k in range(4): t.vgrad(0, k * 120, S, k * 120 + 20, 0.7, 1)
    add(f'signs{si}', t, 1, 4, 'sign')

# kerb and bark-free extras
t = Tile(CONC, 1); t.grime(0.12, 91)
for x in range(0, S, 160): t.shade(x, 0, x + 5, S, 0.55)
plain('kerb', t)
t = Tile(None, 0); t.pic(0, 0, S, S, hok((0, 1536, 512, 1792)), k=0.9, glass=0.3, emit=0.8); t.vgrad(0, 0, S, 220, 0.45, 1)
for x in range(0, S, 160): t.rect(x, 0, x + 6, S, 0.2)
add('arcade', t, 1, 1, 'front')
assert len(tiles) <= 64, len(tiles)
G, C, P = 8, 256, 8
atlas = np.zeros((G * C, G * C, 3), np.float32); mask = np.zeros((G * C, G * C, 3), np.float32)
inner = C - 2 * P
for i, (n, t, meta, wrap) in enumerate(tiles):
    x, y = (i % G) * C, (i // G) * C
    c = arr(toimg(t.c).resize((inner, inner), Image.LANCZOS)); m = arr(toimg(t.m).resize((inner, inner), Image.BOX))
    atlas[y:y + C, x:x + C] = np.pad(c, ((P, P), (P, P), (0, 0)), mode='wrap')
    mask[y:y + C, x:x + C] = np.pad(m, ((P, P), (P, P), (0, 0)), mode='wrap')
    meta['avg'] = [round(float(v), 3) for v in c.reshape(-1, 3).mean(0)]
toimg(atlas).save(f'{OUT}/facade-atlas.png')
toimg(mask).resize((1024, 1024), Image.BOX).save(f'{OUT}/facade-atlas_mask.png')

# ---------------- trees ----------------
def cell(atlas_, name):
    j = json.load(open(os.path.join(A, f'vegetation/atlas/{atlas_}.json')))['cells'][name]
    im = img(f'vegetation/atlas/{atlas_}.albedo.webp', 'RGBA'); W, H = im.size
    u0, v0, u1, v1 = j['rect']
    c = im.crop((int(u0 * W), int((1 - v1) * H), int(u1 * W), int((1 - v0) * H)))
    bb = c.getchannel('A').point(lambda v: 255 if v > 40 else 0).getbbox()
    return c.crop(bb) if bb else c

def tinted(im, k, hue=(1, 1, 1)):
    a = arr(im); a[..., :3] *= np.array(hue, np.float32) * k
    return toimg(a)

def paste(dst, im, cx, cy, w, h=None, rot=0, flip=False):
    h = h or w * im.height / im.width
    s = im.resize((max(2, int(w)), max(2, int(h))), Image.LANCZOS)
    if flip: s = s.transpose(Image.FLIP_LEFT_RIGHT)
    if rot: s = s.rotate(rot, expand=True, resample=Image.BICUBIC)
    dst.alpha_composite(s, (int(cx - s.width / 2), int(cy - s.height / 2))) if cx - s.width / 2 >= 0 and cy - s.height / 2 >= 0 else dst.paste(s, (int(cx - s.width / 2), int(cy - s.height / 2)), s)

BARK = arr(gmat('bark').resize((256, 256)))
def limb(dst, pts, w0, w1, col=(1, 1, 1)):
    W, H = dst.size; m = Image.new('L', (W, H), 0); d = ImageDraw.Draw(m)
    n = 40
    def at(t):
        (ax, ay), (bx, by), (cx, cy) = pts
        return ((1 - t) ** 2 * ax + 2 * (1 - t) * t * bx + t * t * cx, (1 - t) ** 2 * ay + 2 * (1 - t) * t * by + t * t * cy)
    L, R = [], []
    for i in range(n + 1):
        t = i / n; x, y = at(t); x2, y2 = at(min(1, t + 0.02)) if t < 1 else (x + (x - at(0.98)[0]), y + (y - at(0.98)[1]))
        dx, dy = x2 - x, y2 - y; l = math.hypot(dx, dy) or 1; w = (w0 + (w1 - w0) * t) / 2
        L.append((x - dy / l * w, y + dx / l * w)); R.append((x + dy / l * w, y - dx / l * w))
    d.polygon(L + R[::-1], fill=255)
    bb = m.getbbox()
    if not bb: return
    b = np.tile(BARK, (H // 256 + 1, W // 256 + 1, 1))[:H, :W] * np.array(col, np.float32)
    # cylindrical shading from the blurred mask
    sh = arr(m.filter(ImageFilter.GaussianBlur(max(2, w0 / 4))))
    b = b * (0.45 + 0.75 * sh[..., None])
    layer = np.dstack([b, arr(m)])
    dst.alpha_composite(toimg(layer))

TS = 768

def contrast(im, k=1.35, sat=1.0):
    a = arr(im); al = a[..., 3] > 0.5
    if not al.any(): return im
    m = a[..., :3][al].mean(0)
    c = (a[..., :3] - m) * k + m
    l = c.mean(2, keepdims=True); a[..., :3] = l + (c - l) * sat
    return toimg(a)

def grade(im, top=1.15, bot=0.6):
    a = arr(im); g = np.linspace(top, bot, a.shape[0], dtype=np.float32)[:, None, None]
    a[..., :3] *= g; return toimg(a)

def clump(seed, clusters, n=16, spread=0.27, size=0.4, hue=(1, 1, 1), res=TS, squash=1.0):
    """A rounded mass of foliage lit from above."""
    r = random.Random(seed); im = Image.new('RGBA', (res, res), (0, 0, 0, 0))
    pts = []
    for i in range(n):
        a = r.uniform(0, 6.283); d = math.sqrt(r.random()) * spread
        pts.append((math.cos(a) * d, math.sin(a) * d * squash, r.random()))
    pts.sort(key=lambda p: p[2] - p[1])
    for x, y, z in pts:
        up = 0.5 - y / (2 * spread * squash)
        k = 0.55 + 0.6 * max(0, min(1, up)) + 0.15 * z + r.uniform(-0.06, 0.06)
        c = r.choice(clusters); w = res * size * r.uniform(0.8, 1.15)
        cx = min(max(res * (0.5 + x), w * 0.55), res - w * 0.55); cy = min(max(res * (0.5 + y), w * 0.55), res - w * 0.55)
        paste(im, tinted(c, k, hue), cx, cy, w, rot=r.uniform(-50, 50), flip=r.random() < 0.5)
    return im

BARKC = (0.78, 0.72, 0.66)
def tree(seed, clusters, lobes, trunk=0.4, hue=(1, 1, 1), tw=0.05, per=14, size=0.2, droop=0.0):
    """lobes: (x, y, r) in fractions of the card."""
    r = random.Random(seed); im = Image.new('RGBA', (TS, TS), (0, 0, 0, 0))
    base = (TS * 0.5, TS * 1.0); fork = (TS * (0.5 + r.uniform(-0.015, 0.015)), TS * (1 - trunk))
    for (bx, by, br) in lobes:
        e = (bx * TS, (by + br * 0.2) * TS); mid = (fork[0] + (e[0] - fork[0]) * 0.35, fork[1] + (e[1] - fork[1]) * 0.7)
        limb(im, [fork, mid, e], TS * tw * 0.6, TS * tw * 0.18, BARKC)
        for sg in (-1, 1):
            e2 = (e[0] + sg * br * TS * 0.6, e[1] - br * TS * r.uniform(0.1, 0.5))
            limb(im, [((mid[0] + e[0]) / 2, (mid[1] + e[1]) / 2), e, e2], TS * tw * 0.22, 3, BARKC)
    limb(im, [base, (TS * 0.5 + r.uniform(-6, 6), (base[1] + fork[1]) / 2), (fork[0], fork[1] - 24)], TS * tw * 1.2, TS * tw * 0.75, BARKC)
    pts = []
    for (bx, by, br) in lobes:
        for i in range(per):
            a = r.uniform(0, 6.283); d = math.sqrt(r.random()) * br
            x = bx + math.cos(a) * d; y = by + math.sin(a) * d * 0.7 + droop * d * abs(math.cos(a))
            pts.append((r.random() - (y - by) / br * 0.8, x, y, (by - y) / br))
    pts.sort()
    ys = [l[1] for l in lobes]; y0, y1 = min(ys) - 0.1, max(ys) + 0.1
    for z, x, y, loc in pts:
        up = 1 - max(0, min(1, (y - y0) / (y1 - y0)))
        k = 0.5 + 0.35 * up + 0.25 * (loc * 0.5 + 0.5) + 0.2 * max(0, min(1, z)) + r.uniform(-0.07, 0.07)
        s = TS * size * r.uniform(0.75, 1.2)
        X = min(max(x * TS, s * 0.55), TS - s * 0.55); Y = max(y * TS, s * 0.55)
        paste(im, tinted(r.choice(clusters), k, hue), X, Y, s, rot=r.uniform(-45, 45), flip=r.random() < 0.5)
    return im

def draw_fronds(im, top, L, r, n=24, flat=0.2):
    d = ImageDraw.Draw(im); fr = []
    for i in range(n):
        az = i / n * 6.283 * 3 + r.uniform(-0.2, 0.2); el = r.uniform(-0.35, 1.15); fr.append((math.sin(az), az, el))
    fr.sort()
    for z, az, el in fr:
        l = L * r.uniform(0.8, 1.05); k = 0.6 + 0.35 * (z * 0.5 + 0.5) + 0.25 * el
        def P(t):
            h = l * t * math.cos(el * 0.75); v = l * (math.sin(el) * t * 0.85 - 0.7 * t * t)
            return (top[0] + math.cos(az) * h, top[1] - v + math.sin(az) * h * flat)
        prev = P(0)
        for s in range(1, 44):
            t = s / 43; p = P(t)
            ll = l * 0.3 * math.sin(math.pi * min(1, t * 1.05 + 0.06)) + 3
            for side in (-1, 1):
                dx = p[0] - prev[0]
                q = (p[0] + dx * 3 + side * ll * 0.45 * (0.4 + abs(math.sin(az))), p[1] + ll * (0.85 if side > 0 else 0.15))
                g = k * r.uniform(0.85, 1.12) * (1.12 if side < 0 else 0.88)
                d.line([p, q], fill=(int(min(255, 78 * g)), int(min(255, 108 * g)), int(min(255, 40 * g)), 255), width=max(3, int(l / 60)))
            d.line([prev, p], fill=(int(125 * k), int(128 * k), int(62 * k), 255), width=4)
            prev = p

def palm(seed, lean=0.03):
    r = random.Random(seed); im = Image.new('RGBA', (TS, TS), (0, 0, 0, 0))
    top = (TS * (0.5 + lean), TS * 0.25)
    limb(im, [(TS * 0.5, TS), (TS * 0.495, TS * 0.6), top], TS * 0.045, TS * 0.03, (1.0, 0.97, 0.92))
    limb(im, [(top[0], top[1] + 80), (top[0], top[1] + 40), top], TS * 0.04, TS * 0.036, (0.7, 0.95, 0.5))
    draw_fronds(im, top, TS * 0.36, r)
    return im

def palm_crown(seed):
    r = random.Random(seed); im = Image.new('RGBA', (TS, TS), (0, 0, 0, 0))
    limb(im, [(TS / 2, TS * 0.62), (TS / 2, TS * 0.52), (TS / 2, TS * 0.42)], TS * 0.05, TS * 0.045, (0.7, 0.95, 0.5))
    draw_fronds(im, (TS / 2, TS * 0.42), TS * 0.44, r, n=30, flat=0.3)
    return im

def bush(seed, clusters, w=0.9, h=0.62, n=70):
    r = random.Random(seed); im = Image.new('RGBA', (TS, TS), (0, 0, 0, 0))
    pts = sorted((r.uniform(0, 1), r.uniform(-1, 1)) for _ in range(n))
    for v, u in pts:
        s = TS * 0.24 * r.uniform(0.8, 1.2)
        x = TS * (0.5 + u * w * 0.38 * (1 - v * 0.45)); y = TS * (0.9 - v * h * (1 - abs(u) * 0.5))
        paste(im, tinted(r.choice(clusters), 0.5 + 0.7 * v), min(max(x, s / 2 + 20), TS - s / 2 - 20), min(y, TS - s * 0.42), s, rot=r.uniform(-30, 30))
    return im

def spiky(seed, leaves, n=16, hue=(1, 1, 1), spread=70, scale=1.0):
    """Fan of upright leaves: heliconia, traveller's palm, grasses."""
    r = random.Random(seed); im = Image.new('RGBA', (TS, TS), (0, 0, 0, 0))
    order = sorted(range(n), key=lambda i: -abs(i / (n - 1) - 0.5))
    for i in order:
        c = r.choice(leaves); ang = (i / (n - 1) - 0.5) * 2 * spread + r.uniform(-8, 8)
        L = TS * r.uniform(0.6, 0.92) * (1 - abs(ang) / 220)
        w = max(8, L * c.width / c.height * scale)
        leaf = tinted(c, r.uniform(0.65, 1.15), hue).resize((int(w), int(L)), Image.LANCZOS)
        pad = Image.new('RGBA', (int(L * 2), int(L * 2)), (0, 0, 0, 0)); pad.paste(leaf, (int(L - w / 2), 0))
        pad = pad.rotate(-ang, resample=Image.BICUBIC)
        layer = Image.new('RGBA', (TS, TS), (0, 0, 0, 0)); layer.paste(pad, (int(TS / 2 - L), int(TS * 0.99 - L)))
        im.alpha_composite(layer)
    return grade(im, 1.15, 0.55)

def topview(seed, clusters):
    return clump(seed, clusters, n=50, spread=0.32, size=0.28)

def barkcell():
    b = arr(gmat('bark').resize((TS, TS))) * np.array(BARKC, np.float32) * 1.1
    x = np.linspace(-1, 1, TS)[None, :, None]; b = b * (0.6 + 0.5 * np.sqrt(np.clip(1 - x * x, 0, 1)))
    return toimg(np.dstack([b, np.ones((TS, TS, 1), np.float32)]))

C_ = lambda a, n: contrast(cell(a, n))
rain = [C_('canopy/leaves', 'rain-tree.cluster0'), C_('canopy/leaves', 'rain-tree.cluster1'), C_('hero-a/leaves', 'lod-cluster0')]
broad = [C_('hero-a/leaves', f'lod-cluster{i}') for i in range(6)]
ficus = [C_('hero-a/grove', 'lod-ficus2'), C_('hero-a/grove', 'lod-ficus3'), C_('hero-a/grove', 'lod-bucida2')]
angs = [C_('canopy/leaves', 'angsana.lod-cluster0'), C_('hero-b/far', 'aa0_0'), C_('hero-b/far', 'ka0_0'), C_('canopy/leaves', 'tembusu.lod-cluster0')]
shrubs = [C_('hero-c/leaves', f'lod-cluster.{n}0') for n in ('murraya', 'duranta', 'phyl')]
bloom = shrubs + [C_('hero-c/leaves', 'lod-cluster.boug0'), C_('hero-c/leaves', 'lod-cluster.ixora0')]
blades = [cell('hero-c/city', n) for n in ('paddle0', 'paddle1', 'fern', 'fern1')]
reds = [cell('hero-c/shrubs', n) for n in ('ti0a', 'ti1a', 'ti2a', 'frondA')]
grasses = [cell('hero-c/shrubs', n) for n in ('grass0', 'grass1', 'frondB')]

def umbrella(cx=0.5, cy=0.33, rx=0.34, n=7, r=0.13, seed=0):
    q = random.Random(seed)
    L = [(cx + rx * (i / (n - 1) * 2 - 1), cy + 0.07 * abs(i / (n - 1) * 2 - 1) ** 1.7 + q.uniform(-0.03, 0.03), r * q.uniform(0.85, 1.15)) for i in range(n)]
    return L + [(cx - 0.12, cy + 0.09, r), (cx + 0.13, cy + 0.08, r)]
def oval(cx=0.5, cy=0.38, rx=0.24, ry=0.2, n=7, r=0.14, seed=0):
    q = random.Random(seed)
    return [(cx, cy - ry * 0.6, r)] + [(cx + math.cos(a) * rx, cy + math.sin(a) * ry, r * q.uniform(0.8, 1.15)) for a in [i / (n - 1) * 6.283 + q.uniform(0, 0.5) for i in range(n - 1)]]

TREES = [
    ('rain', tree(1, rain, umbrella(seed=1), trunk=0.38, tw=0.065, per=16, size=0.19)),
    ('broad', tree(2, broad, oval(seed=2), trunk=0.33, per=16, size=0.2)),
    ('angsana', tree(3, angs, oval(rx=0.28, ry=0.2, seed=3), trunk=0.3, per=16, size=0.19, hue=(1.06, 1.05, 0.88), droop=0.5)),
    ('ficus', tree(4, ficus, oval(rx=0.22, ry=0.22, seed=4), trunk=0.28, per=16, size=0.21, hue=(0.9, 1.0, 0.9))),
    ('palm', palm(5)),
    ('bush', bush(6, shrubs)),
    ('bloom', bush(7, bloom)),
    ('top', topview(8, broad + rain)),
    ('tall', tree(9, [C_('hero-b/far', n) for n in ('ta0_0', 'ta1_0', 'ha0_0')], oval(rx=0.14, ry=0.26, cy=0.4, seed=9, r=0.13), trunk=0.25, per=14, size=0.19)),
    ('rain2', tree(10, rain + broad[:2], umbrella(cy=0.36, rx=0.32, n=6, r=0.14, seed=10), trunk=0.36, tw=0.06, per=16, size=0.2, hue=(1.05, 1.0, 0.85))),
    ('clump', clump(11, broad, n=30, size=0.34)),
    ('clump2', clump(12, rain + angs[:1], n=30, size=0.34, squash=0.8)),
    ('palmtop', palm_crown(13)),
    ('tropic', spiky(14, blades + [cell('hero-c/city', 'split0')], n=26, spread=65, scale=0.6)),
    ('tropic2', spiky(15, reds + grasses, n=22, spread=55)),
    ('bark', barkcell()),
]

TC = 512
ta = np.zeros((4 * TC, 4 * TC, 4), np.float32)
for i, (n, im) in enumerate(TREES):
    a = arr(im.resize((TC - 16, TC - 16), Image.LANCZOS))
    # bleed colour into transparent texels
    al = a[..., 3:4]; mean = (a[..., :3] * al).sum((0, 1)) / max(al.sum(), 1)
    small = toimg(np.dstack([a[..., :3] * al, al])).resize((32, 32), Image.BOX)
    sm = arr(small.resize((TC - 16, TC - 16), Image.BILINEAR))
    fill = np.where(sm[..., 3:4] > 0.02, sm[..., :3] / np.maximum(sm[..., 3:4], 0.02), mean)
    rgb = np.where(al > 0.5, a[..., :3], a[..., :3] * al + fill * (1 - al))
    x, y = (i % 4) * TC, (i // 4) * TC
    ta[y:y + TC, x:x + TC, :3] = mean
    if n == 'bark': ta[y:y + TC, x:x + TC, 3] = 1
    ta[y + 8:y + TC - 8, x + 8:x + TC - 8] = np.dstack([rgb, al])
toimg(ta).save(f'{OUT}/trees-atlas.png')

# ground detail: R grass, G paving, B asphalt (linear, 0.5 = neutral)
def det(im, reps, gain):
    l = tex(im, reps, 512).mean(2); l = (l - l.mean()) / max(l.std(), 1e-3)
    return np.clip(0.5 + l * gain, 0, 1)
g = np.clip(0.5 + (det(cross(7), 2, 0.17) - 0.5) * 0.8 + (noise(512, 4, 3) - 0.5) * 0.5, 0, 1)
pv = det(gmat('pavers'), 2, 0.07)
yy, xx = np.mgrid[0:512, 0:512]
row = yy // 64; col = ((xx + (row % 2) * 64) // 128) % 4
ey = np.minimum(yy % 64, 63 - yy % 64); ex = np.minimum((xx + (row % 2) * 64) % 128, 127 - (xx + (row % 2) * 64) % 128)
edge = np.minimum(ex, ey)
slab = np.random.default_rng(1).random((8, 4))[row, col]
pv = np.clip(pv + (slab - 0.5) * 0.16 - np.where(edge < 2, 0.28, 0) - np.where(edge < 5, 0.05, 0), 0, 1)
asp = np.clip(0.5 + (det(cross(1), 2, 0.1) - 0.5) + (noise(512, 3, 8) - 0.5) * 0.35, 0, 1)
toimg(np.dstack([g, pv, asp])).save(f'{OUT}/ground-detail_data.png')

here = os.path.dirname(os.path.abspath(__file__))
json.dump({'grid': G, 'pad': P / C, 'tiles': [m for _, _, m, _ in tiles], 'trees': [n for n, _ in TREES], 'treeGrid': [4, 4]},
          open(os.path.join(here, '../../../src/phone/city/atlas.json'), 'w'), separators=(',', ':'))
print(len(tiles), 'tiles')
