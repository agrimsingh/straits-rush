"""Authored texture recipes for the `traced` method. Colours come from measurements (solve.calibrate)."""
import math
import numpy as np
import cv2
from kit import Tex, noise, fbm, blur, rgb
from solve import to_lin, delight

R = np.random.default_rng(5)
C = lambda c: rgb(c) if isinstance(c, (str, tuple)) else np.asarray(c, np.float32)


def sm(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)


def plaster(w, h, ppm, col, x0=0., y0=0., wrap=False, rough=.88):
    t = Tex(w, h, ppm, C(col), rough, x0, y0, wrap)
    t.vary(.05, 1.6); n = fbm(t.H, t.W, max(3, .08 * ppm), 3, wrap)
    t.hgt += (n - .5) * .004; t.rough += (n - .5) * .1; return t


def swatch(col, rough=.6, amp=.06, size=32):
    t = Tex(.5, .5, size * 2, C(col), rough, wrap=True); t.vary(amp, .2); return t


def streaks(t, x0, x1, y, length=1., k=.12, col=(.55, .52, .48)):
    """Rain staining hanging from a ledge."""
    n = fbm(t.H, t.W, 1.2 * t.ppm, 3, cellx=.07 * t.ppm)
    d = (y - t.Y) / length
    m = np.clip(1 - d / (.3 + n * 1.2), 0, 1) * (d > 0) * sm(x0 - .1, x0 + .1, t.X) * sm(x1 + .1, x1 - .1, t.X)
    t.alb *= 1 - (m * k)[..., None] * (1 - np.array(col, np.float32)) * 2


def grime(t, y0=0., h=.8, k=.25):
    n = fbm(t.H, t.W, .6 * t.ppm, 4); m = np.clip(1 - (t.Y - y0) / (h * (.4 + n * 1.2)), 0, 1) ** 1.5
    t.alb *= 1 - (m * k)[..., None] * np.array([1, 1.05, 1.15], np.float32)


def photo_detail(t, photo, valid, k=.6, lo=.04, hi=.5):
    """Lay band-passed luminance detail of a de-lit, rectified photo (same size as t, BGR) over the albedo."""
    lin = to_lin(photo[..., ::-1] / 255.); v = (valid > .5).astype(np.float32)
    lin = delight(lin, v, hi * t.ppm); L = lin @ np.array([.2126, .7152, .0722], np.float32)
    s = hi * t.ppm * .5; base = blur(L * v, s) / np.maximum(blur(v, s), 1e-3)
    d = np.clip(L / np.maximum(base, 1e-3), .6, 1.3) - 1
    w = blur(cv2.erode(v, np.ones((5, 5))), 2)
    t.alb *= (1 + d * k * w)[..., None]; t.hgt += d * .006 * w; return w


def timber(col, w=1., h=1., ppm=128, plank=None, rough=.55):
    t = Tex(w, h, ppm, C(col), rough, wrap=True)
    g = fbm(t.H, t.W, .02 * ppm, 3, True, cellx=.6 * ppm); g2 = fbm(t.H, t.W, .3 * ppm, 2, True)
    t.alb *= (.82 + .3 * g + .1 * (g2 - .5))[..., None]; t.hgt += (g - .5) * .0015; t.rough += (g - .5) * .2
    if plank:
        n = max(1, round(h / plank)); q = t.Y / h * n; i = np.floor(q).astype(int) % n; f = q % 1
        t.alb *= R.uniform(.85, 1.12, n).astype(np.float32)[i][..., None]
        gap = 1 - sm(0, .06, np.minimum(f, 1 - f)); t.alb *= (1 - .6 * gap)[..., None]; t.hgt -= gap * .004
    return t


def tiles(col, grout, n=4, size=1.2, ppm=160, rough=.5, var=.08, diag=False):
    t = Tex(size, size, ppm, C(col), rough, wrap=True)
    u, v = (t.X + t.Y, t.X - t.Y) if diag else (t.X, t.Y); u, v = u / size * n, v / size * n
    i, j = np.floor(u).astype(int) % n, np.floor(v).astype(int) % n
    e = np.minimum.reduce([u % 1, 1 - u % 1, v % 1, 1 - v % 1]) * size / n
    t.alb *= R.uniform(1 - var, 1 + var, (n, n)).astype(np.float32)[i, j][..., None]
    t.rough += R.uniform(-.08, .08, (n, n)).astype(np.float32)[i, j]
    g = 1 - sm(.004, .012, e); t.paint(g, C(grout), rough=.9); t.hgt -= g * .004; t.vary(.06, .4); return t


def clay_roof(col, ppm=96, nx=8, ny=8):
    """Interlocking clay tiles; y runs up the slope."""
    w, h = nx * .25, ny * .33; t = Tex(w, h, ppm, C(col), .7, wrap=True)
    u, v = t.X / .25, t.Y / .33; i, j = np.floor(u).astype(int) % nx, np.floor(v).astype(int) % ny; fu, fv = u % 1, v % 1
    prof = np.sin(fu * 2 * np.pi) * .5 + .5
    t.hgt = (prof * .035 + (1 - fv) * .02).astype(np.float32)
    t.alb *= R.uniform(.82, 1.15, (ny, nx)).astype(np.float32)[j, i][..., None]
    t.ao = (.6 + .4 * prof) * (1 - .45 * sm(.75, 1, fv)); t.alb *= (.75 + .25 * prof)[..., None]
    t.vary(.12, .8); return t


def louvres(t, x0, y0, x1, y1, pitch=.045):
    m = t.rmask(x0, y0, x1, y1); f = ((t.Y - y0) / pitch) % 1
    t.hgt = t.hgt * (1 - m) + m * (f * .012 - .012); t.ao *= 1 - m * .55 * sm(.55, 1, f); t.alb *= (1 - m * .35 * sm(.6, 1, f))[..., None]


def panel(t, x0, y0, x1, y1, d=.008, e=.02):
    m = t.rmask(x0, y0, x1, y1); t.hgt -= blur(m, e * t.ppm * .5) * d; t.ao *= 1 - .15 * m


def shutter(col, w=.6, h=2.1, ppm=128, split=.5, cells=True):
    """Timber shutter: louvred upper half, panelled lower half."""
    t = Tex(w, h, ppm, C(col), .5); t.vary(.06, .3); s = .07
    ym = h * split; panel(t, s, s * 1.4, w - s, ym - s * .6)
    if cells:
        for i in range(2):
            for j in range(2):
                a = s + (w - 2 * s) * i / 2; b = ym + s * .6 + (h - ym - s * 1.6) * j / 2
                louvres(t, a + .015, b + .015, a + (w - 2 * s) / 2 - .015, b + (h - ym - s * 1.6) / 2 - .015)
    else: louvres(t, s, ym + s * .6, w - s, h - s)
    t.cavity(.015); return t


def railing(col, w=1.2, h=.85, ppm=128, n=8, bar=.035, rail=.06, bottom=.08):
    t = Tex(w, h, ppm, C(col), .45)
    def d(p):
        p.rect(0, h - rail, w, h); p.rect(0, bottom, w, bottom + rail * .7)
        for i in range(n + 1): x = bar / 2 + (w - bar) * i / n; p.rect(x - bar / 2, 0, x + bar / 2, h)
    t.b = t.mask(d).copy(); t.vary(.1, .2); return t


def sign(w, h, ppm, bg, lines, fg='#e8e0c8', border=None, rough=.4, glow=0.):
    """lines: [(text, y 0..1, cap height m, font, colour|None)]"""
    t = Tex(w, h, ppm, C(bg), rough)
    def d(p, sel):
        for s, y, c, f, *o in lines:
            if (o[0] if o else None) == sel: p.text(w / 2, h * y, s, c, f, maxw=w * .88, track=o[1] if len(o) > 1 else 0)
    cols = []
    for l in lines:
        c = l[4] if len(l) > 4 else None
        if c not in cols: cols.append(c)
    for c in cols: t.paint(t.mask(lambda p: d(p, c), 3), C(c or fg), b=glow)
    if border:
        e = min(w, h) * .06; t.paint(t.rmask(e, e, w - e, h - e) - t.rmask(e * 1.3, e * 1.3, w - e * 1.3, h - e * 1.3), C(border), b=glow * .6)
    t.vary(.04, .5); return t


def poster(w, h, ppm, bg, accent, title='', seed=0):
    """Framed menu or promotion: header band, title, lines of type and a row of small pictures."""
    r = np.random.default_rng(seed); t = Tex(w, h, ppm, C(bg), .35)
    ink = '#2a2826' if C(bg).mean() > .3 else '#d8d4cc'
    t.paint(t.rmask(0, h * .8, w, h), C(accent))
    t.paint(t.mask(lambda p: p.text(w / 2, h * .89, title, min(h * .07, w * .13), 'sans', maxw=w * .8), 3), '#f0ece4')
    def d(p):
        for i in range(7):
            y = h * (.72 - i * .062); l = r.uniform(.4, .68); p.rect(w * (.5 - l / 2), y, w * (.5 + l / 2), y + h * .018)
    t.paint(t.mask(d), ink, k=.75)
    for i in range(3):
        x = w * (.14 + i * .26); m = t.rmask(x, h * .1, x + w * .2, h * .26)
        t.paint(m, C(['#7a4a2c', '#a8743a', '#5c6a3a', '#8a3a2c'][r.integers(4)])); t.vary(.5, w * .06, m)
    t.paint(t.rmask(0, 0, w, h) - t.rmask(.025, .025, w - .025, h - .025), '#1c1c1c'); return t


def backbar(w=4., h=2.6, ppm=80, wall='#3a2c24', seed=1):
    """Shelves of bottles behind a bar; b carries the glow."""
    r = np.random.default_rng(seed); t = Tex(w, h, ppm, C(wall), .5)
    t.b[:] = .2 + .35 * sm(.6, 1.2, t.Y) * (.4 + .6 * (((t.Y - 1.0) / .4) % 1))
    for row in range(3):
        y = 1.1 + row * .4; t.paint(t.rmask(0, y - .04, w, y), '#5a3c28', b=.45)
        x = .08
        while x < w - .1:
            bw, bh = r.uniform(.06, .09), r.uniform(.2, .3); c = ['#8a5424', '#a89c84', '#3e5230', '#5e2a22', '#8c7038', '#4a5258'][r.integers(6)]
            m = np.maximum(t.rmask(x, y, x + bw, y + bh * .65), t.rmask(x + bw * .35, y + bh * .6, x + bw * .65, y + bh)); t.paint(m, c, b=r.uniform(.3, .75), rough=.2)
            x += bw + r.uniform(.03, .16)
    for x in np.arange(1.2, w - .5, 1.25): t.paint(t.rmask(x - .05, .9, x + .05, 2.4), '#2a1e18', b=.1)
    t.b *= (1 - .6 * sm(2.2, 2.6, t.Y)).astype(np.float32)
    t.paint(t.rmask(0, 0, w, .95), '#2a1e18', b=.08); return t


def foliage(ppm=96, size=1.):
    t = Tex(size, size, ppm, '#3f5a2c', .6)
    r = np.random.default_rng(3)
    for k in range(3):
        m = t.mask(lambda p: [p.ell(r.uniform(.15, .85) * size, r.uniform(.15, .85) * size, .07 * size, .04 * size) for _ in range(60)])
        t.paint(m, ['#2f4522', '#46632f', '#5a7a3a'][k]); t.b = np.maximum(t.b, m)
    return t
