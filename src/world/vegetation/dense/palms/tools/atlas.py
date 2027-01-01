"""Procedural detail atlas for the palm kit. python3 atlas.py <outdir>

palms.webp: rgb is a multiplier on the vertex colour (0.5 = 1.0), alpha is coverage.
The bottom right holds four tileable bark columns with wrapped gutters.
Cell rectangles must match grow.ts.
"""
import sys, os, math
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage

SS = 2
r = np.random.default_rng(7)


class Cell:
    def __init__(s, w, h):
        s.w, s.h = w, h
        s.c = Image.new('RGB', (w * SS, h * SS), (128, 128, 128))
        s.a = Image.new('L', (w * SS, h * SS), 0)
        s.dc, s.da = ImageDraw.Draw(s.c), ImageDraw.Draw(s.a)

    def poly(s, pts, col):
        p = [(x * SS, y * SS) for x, y in pts]
        s.dc.polygon(p, fill=tuple(int(max(0, min(255, v * 127.5))) for v in col))
        s.da.polygon(p, fill=255)

    def blade(s, path, width, tone=1.0, warm=0.0, prof='lance', fold=0.16, dry=0.0, rib=True):
        """path(t) -> (x, y). Two halves of slightly different tone read as a fold."""
        n = 14
        t = np.linspace(0, 1, n)
        P = np.array([path(v) for v in t])
        T = np.gradient(P, axis=0); T /= np.linalg.norm(T, axis=1, keepdims=True) + 1e-9
        N = np.stack([-T[:, 1], T[:, 0]], 1)
        if prof == 'lance': w = np.interp(t, [0, .15, .4, .7, .9, 1], [.45, .9, 1, .8, .45, .05])
        elif prof == 'blunt': w = np.interp(t, [0, .2, .6, .9, .97, 1], [.3, .85, 1, .95, .8, .45])
        elif prof == 'leaf': w = np.sin(np.pi * np.clip(t * .95 + .03, 0, 1)) ** .8
        elif prof == 'seg': w = np.interp(t, [0, .3, .5, .75, 1], [.45, .85, .8, .55, .06])
        else: w = np.interp(t, [0, 1], [1, .4])
        w = w * width / 2
        L, R = P + N * w[:, None], P - N * w[:, None]
        base = np.array([1 + warm, 1, 1 - warm]) * tone
        k = 10 if dry else n - 1
        for side, f in ((L, 1 + fold), (R, 1 - fold)):
            s.poly([*map(tuple, P[:k + 1]), *map(tuple, side[k::-1])], base * f)
            if dry: s.poly([*map(tuple, P[k:]), *map(tuple, side[:k - 1:-1])], base * f * [1 + .5 * dry, 1 - .05 * dry, 1 - .2 * dry])
        if rib and width > 7:
            q = w[:, None] * .12
            s.poly([*map(tuple, (P + N * q)[:11]), *map(tuple, (P - N * q)[10::-1])], base * [1.25, 1.18, 1.0])

    def out(s):
        c = np.asarray(s.c.resize((s.w, s.h), Image.LANCZOS)).astype(np.float32)
        a = np.asarray(s.a.resize((s.w, s.h), Image.LANCZOS)).astype(np.float32)
        m = a > 200
        if m.any() and not m.all():
            idx = ndimage.distance_transform_edt(~m, return_distances=False, return_indices=True)
            c = c[idx[0], idx[1]]
        a[:3] = a[-3:] = 0; a[:, :3] = a[:, -3:] = 0
        return np.dstack([c, a]).astype(np.uint8)


def tone(): return r.normal(1, .09), r.normal(0, .05)


def group(n, prof='lance', fill=.8, spread=.12, gaps=0.0, w=256, h=512):
    c = Cell(w, h)
    span = w * .78; pitch = span / n
    for i in r.permutation(n):
        if gaps and r.random() < gaps and i: continue
        x0 = w / 2 + (i + .5 - n / 2) * pitch * (1 - spread * 2) + r.normal(0, pitch * .12)
        x1 = w / 2 + (i + .5 - n / 2) * pitch * 1.05 + r.normal(0, pitch * .35)
        x1 = np.clip(x1, pitch * .5 + 8, w - pitch * .5 - 8)
        L = (h - 16) * r.uniform(.78, 1.0); bow = r.normal(0, pitch * .4)
        t, wm = tone()
        c.blade(lambda u: (x0 + (x1 - x0) * u + bow * math.sin(u * 3.1), h - 6 - L * u), pitch * fill * r.uniform(.85, 1.1), t, wm, prof, dry=.8 if r.random() < .12 else 0)
    return c.out()


def paddle(w=256, h=512):
    """One broad banana-like blade torn into strips."""
    c = Cell(w, h)
    span = h - 80
    env = lambda v: (w / 2 - 16) * np.interp(v, [0, .04, .12, .25, .7, .88, .97, 1], [.15, .55, .85, 1, .95, .75, .4, .1])
    for s in (-1, 1):
        cuts = [0.0]
        while cuts[-1] < .93: cuts.append(min(1.0, cuts[-1] + r.uniform(.05, .16)))
        cuts[-1] = 1.0
        for a, b in zip(cuts, cuts[1:]):
            t, wm = tone(); t = 1 + (t - 1) * .5; keep = r.uniform(.92, 1.0); tear = r.uniform(.004, .02)
            base = np.array([1 + wm * .5, 1, 1 - wm * .5]) * t * (1.06 if s > 0 else .94)
            at = lambda v, q: (w / 2 + s * env(v) * keep * q, h - 10 - v * span - 55 * q * env(v) / (w / 2))
            vs = np.linspace(a, b, 6)
            outer = [at(a + tear + (b - a - tear) * (v - a) / (b - a), 1) for v in vs]
            c.poly([at(a, 0), at(a, .35), *outer, at(b, 0)], base)
            c.poly([at(a, .7), *outer, at(b, .7)], base * .93)
    c.blade(lambda q: (w / 2, h - 8 - q * (h - 40)), 10, 1.3, .1, 'stem', 0, rib=False)
    return c.out()


def half(n, prof='lance', fill=.95, sweep=.5, jit=.05, w=1024, h=256):
    """One side of a frond: rachis on the bottom edge, base at the left."""
    c = Cell(w, h)
    for i in range(n):
        u = (i + r.uniform(0, .6)) / n
        x0 = 8 + u * (w - 150)
        env = np.interp(u, [0, .12, .35, .7, 1], [.35, .8, 1, .8, .3])
        L = (h - 20) * env * r.uniform(.88, 1.02)
        a = sweep + .5 * u * u + r.normal(0, jit)
        dx, dy = math.sin(a), -math.cos(a)
        t, wm = tone()
        c.blade(lambda v: (x0 + dx * L * v * 1.15, h - 8 + dy * L * v), (w - 150) / n * fill * math.cos(a) * r.uniform(.8, 1.15), t, wm, prof, dry=.7 if r.random() < .08 else 0)
    c.blade(lambda v: (6 + v * (w - 140), h - 9), 9, 1.25, .15, 'stem', 0, rib=False)
    return c.out()


def fan(n, split, droop, w=512):
    c = Cell(w, w)
    cx, cy, R = w / 2, w * .6, w * .47
    for i in r.permutation(n):
        f = (i + .5) / n * 2 - 1
        a = f * 2.25 + r.normal(0, .01)
        L = R * (1 - .3 * abs(f) ** 2) * r.uniform(.86, 1.0)
        if abs(math.sin(a)) * L > w * .47: L = w * .47 / abs(math.sin(a))
        if -math.cos(a) * L > w * .38: L = w * .38 / -math.cos(a)
        t, wm = tone()
        wid = L * 4.5 / n * 1.45
        bend = droop * r.uniform(.5, 1.5) * np.sign(f) * abs(f)
        def path(v):
            b = a + bend * max(0, v - split) ** 2
            return cx + math.sin(b) * L * v, cy - math.cos(b) * L * v
        c.blade(path, wid, t * (.8 + .3 * (i % 2)), wm, 'seg', .25)
    return c.out()


def bamboo(twigs, per, size, w=512):
    """A hanging spray of bamboo leaves, root at the bottom centre."""
    c = Cell(w, w)
    for k in range(twigs):
        a = (k + r.uniform(.2, .8)) / twigs * 2 - 1
        a *= 1.0; L = w * r.uniform(.55, .8) * (1 - .25 * abs(a))
        ox, oy = w / 2 + r.normal(0, 10), w - 12
        stem = lambda v: (ox + math.sin(a * (1 + .3 * v)) * L * v, oy - math.cos(a * (1 + .3 * v)) * L * v)
        c.blade(stem, 4, .9, .1, 'stem', 0, rib=False)
        for j in range(per):
            v = .2 + .8 * (j + r.random()) / per
            x, y = stem(v)
            b = a + (1 if j % 2 else -1) * r.uniform(.3, 1.1)
            l = size * r.uniform(.75, 1.2)
            ex, ey = x + math.sin(b) * l, y - math.cos(b) * l
            if not (10 < ex < w - 10 and 10 < ey < w - 10): continue
            t, wm = tone()
            c.blade(lambda q: (x + math.sin(b) * l * q, y - math.cos(b) * l * q), l * .2, t * 1.05, wm, 'leaf', .14, rib=False)
    return c.out()


def noise(h, w, sy, sx):
    n = ndimage.gaussian_filter(r.normal(0, 1, (h, w)), (sy, sx), mode='wrap')
    return n / n.std()


def bark(kind, w=240, h=496):
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    fine, mid, big = noise(h, w, 1, 2), noise(h, w, 6, 10), noise(h, w, 40, 30)
    vert = noise(h, w, 30, 1.5)
    def rings(count, depth, width, wob):
        ph = (y / h * count + noise(h, w, 20, 40) * wob) % 1
        d = np.minimum(ph, 1 - ph)
        return 1 - depth * np.exp(-(d / width) ** 2) + depth * .4 * np.exp(-((ph - width * 2.5) / width) ** 2)
    if kind == 0:  # coconut: close, uneven scars
        v = rings(12, .38, .09, .25) * (1 + .08 * fine + .1 * mid + .1 * big + .06 * vert)
        col = np.dstack([v, v * (1 + .02 * big), v * (1 - .03 * big)])
    elif kind == 1:  # royal: smooth pale with faint rings
        v = rings(7, .24, .05, .08) * (1 + .06 * fine + .06 * mid + .08 * big + .06 * vert)
        col = np.dstack([v, v, v])
    elif kind == 2:  # fan palm: rough, dark, fibrous
        v = rings(9, .3, .14, .3) * (1 + .14 * fine + .14 * mid + .12 * big + .16 * vert)
        col = np.dstack([v, v, v * .97])
    else:  # cane and bamboo: smooth with sharp nodes
        v = rings(4, .35, .025, .02) * (1 + .02 * fine + .04 * big + .05 * vert)
        col = np.dstack([v * (1 + .06 * big), v, v])
    col = col / col.mean()
    return np.clip(col * 127.5, 0, 255).astype(np.uint8)


def main(out):
    os.makedirs(out, exist_ok=True)
    A = np.zeros((2048, 2048, 4), np.uint8); A[..., :3] = 128
    def put(x, y, im): A[y:y + im.shape[0], x:x + im.shape[1]] = im
    gs = [group(3, fill=.95), group(4, fill=1.0), group(3, fill=.9, spread=.15), paddle(), group(9, fill=.95), group(11, fill=1.0), group(3, 'blunt', .85), group(7, 'blunt', .95)]
    for i, g in enumerate(gs): put(i * 256, 0, g)
    put(0, 512, half(70)); put(1024, 512, half(80, fill=1.05, sweep=.6))
    put(0, 768, half(34, 'blunt', .9, .6)); put(1024, 768, half(110, fill=1.3, sweep=.7, jit=.25))
    put(0, 1024, fan(46, .5, .12)); put(512, 1024, fan(36, .55, .7))
    put(1024, 1024, bamboo(9, 26, 62)); put(1536, 1024, bamboo(10, 24, 66))
    put(0, 1536, bamboo(13, 26, 80)); put(512, 1536, fan(34, .6, .3))
    for k in range(4):
        b = np.pad(bark(k), ((8, 8), (8, 8), (0, 0)), mode='wrap')
        put(1024 + k * 256, 1536, np.dstack([b, np.full(b.shape[:2], 255, np.uint8)]))
    Image.fromarray(A).save(f'{out}/palms.webp', quality=88, exact=True, method=5)


if __name__ == '__main__': main(sys.argv[1])
