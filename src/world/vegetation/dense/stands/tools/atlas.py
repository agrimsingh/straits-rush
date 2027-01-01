"""Detail atlas for the authored palm stands. python3 atlas.py <outdir>

stands.webp channels: R tone (0.5 = 1.0), G tilt of the blade across its width (0.5 flat),
B warmth (0.5 neutral, higher is drier or yellower), A coverage.
Cell rectangles must match grow.ts.
"""
import sys, os, math
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

SS = 2
r = np.random.default_rng(1480)


def enc(t, g, b):
    return (int(np.clip(t * 127.5, 0, 255)), int(np.clip(127.5 + g * 127, 0, 255)), int(np.clip(127.5 + b * 127, 0, 255)))


class Cell:
    def __init__(s, w, h):
        s.w, s.h = w, h
        s.c = Image.new('RGB', (w * SS, h * SS), (128, 128, 128))
        s.a = Image.new('L', (w * SS, h * SS), 0)
        s.dc, s.da = ImageDraw.Draw(s.c), ImageDraw.Draw(s.a)

    def poly(s, pts, col):
        p = [(float(x) * SS, float(y) * SS) for x, y in pts]
        s.dc.polygon(p, fill=enc(*col))
        s.da.polygon(p, fill=255)

    def blade(s, path, width, tone=1.0, tilt=0.0, warm=0.0, prof='lance', fold=0.5, dry=0.0, rib=0.0, n=12, shade=0.0):
        """A keeled blade along path(t). `shade` darkens the base."""
        t = np.linspace(0, 1, n)
        P = np.array([path(v) for v in t], float)
        T = np.gradient(P, axis=0); T /= np.linalg.norm(T, axis=1, keepdims=True) + 1e-9
        N = np.stack([-T[:, 1], T[:, 0]], 1)
        W = {'lance': ([0, .12, .35, .65, .88, 1], [.5, .92, 1, .82, .45, .06]),
             'blunt': ([0, .15, .5, .85, .95, 1], [.3, .8, 1, .9, .72, .35]),
             'strap': ([0, .1, .5, .8, 1], [.7, 1, 1, .7, .08]),
             'stem': ([0, 1], [1, .45])}[prof]
        w = (np.interp(t, *W) if not callable(width) else width(t)) * (1 if callable(width) else width) / 2
        L, R = P + N * w[:, None], P - N * w[:, None]
        cuts = sorted(set([0, n // 6, n // 3, n // 2, 2 * n // 3, int(n * .85), n - 1]))
        for a, b in zip(cuts, cuts[1:]):
            u = (t[a] + t[b]) / 2
            k = tone * (1 - shade * (1 - u) ** 2)
            wm = warm + (dry if u > .8 else dry * .3 if u > .6 else 0)
            for side, f in ((L, 1), (R, -1)):
                s.poly([*P[a:b + 1], *side[a:b + 1][::-1]], (k * (1 + .1 * f), tilt + fold * f, wm))
        if rib and w.max() > 3:
            q = w[:, None] * rib
            m = int(n * .85)
            s.poly([*(P + N * q)[:m], *(P - N * q)[m - 1::-1]], (tone * 1.3, tilt, warm + .25))

    def out(s):
        c = np.asarray(s.c.resize((s.w, s.h), Image.LANCZOS)).astype(np.float32)
        a = np.asarray(s.a.resize((s.w, s.h), Image.LANCZOS)).astype(np.float32)
        m = a > 200
        if m.any() and not m.all():
            idx = ndimage.distance_transform_edt(~m, return_distances=False, return_indices=True)
            c = c[idx[0], idx[1]]
        a[:3] = a[-3:] = 0; a[:, :3] = a[:, -3:] = 0
        return np.dstack([c, a]).astype(np.uint8)


def jit(): return r.normal(1, .08), r.normal(0, .25), r.normal(0, .12)


def fan(w, n, split, droop, spread=2.5, costa=.12, fill=1.0, taper=.18, bifid=.16, jitter=.05, clump=0.):
    """Costapalmate fan, drawn per pixel so every segment keeps a crisp pleat.
    Hub at (0.5, 0.56) of the cell, radius 0.49 of the cell."""
    S = w * SS
    y, x = (np.mgrid[0:S, 0:S].astype(np.float32) + .5) / S
    R = .49
    px, py = (x - .5) / R, (.56 - y) / R
    # Segments leave along a short midrib: shift the origin forward near the centre.
    oy = costa * np.clip(py, 0, 1) * .4
    qy = py - oy
    rad = np.hypot(px, qy)
    ang = np.arctan2(px, qy)
    # Tips curl away from the midrib.
    curl = droop * np.sign(ang) * np.clip((rad - split) / (1 - split), 0, 1.2) ** 2 * np.clip(np.abs(ang) / spread, 0, 1.2) * np.clip(np.abs(ang) * 3, 0, 1)
    ang = ang - curl
    f = (ang / spread + 1) / 2 * n
    i = np.clip(np.floor(f), 0, n - 1).astype(int)
    c = f - i - .5
    k = (np.arange(n) + .5) / n * 2 - 1
    wave = np.sin(np.arange(n) * .55 + r.uniform(0, 6))
    L = (1 - taper * np.abs(k) ** 2.4) * r.uniform(.92, 1.0, n) * (1 - .04 * np.abs(np.sin(k * spread)))
    sp = split + r.normal(0, jitter, n) - .12 * np.abs(k) ** 2
    # Deeper tears every few segments.
    tear = (np.arange(n) + r.integers(0, 5)) % 6 == 0
    sp = sp - clump * tear
    tone = 1 + r.normal(0, .07, n) + .07 * wave
    tilt = r.normal(0, .22, n) + .2 * wave
    warm = r.normal(0, .08, n)
    dry = (r.random(n) < .18) * r.uniform(.3, .8, n)
    lean = r.normal(0, .12, n) + clump * .8 * np.cos((np.arange(n) % 6) / 6 * 6.283)
    u = rad / L[i]
    free = np.clip((u - sp[i]) / (1 - sp[i]), 0, 1.2)
    c2 = c - lean[i] * free
    half = np.where(u < sp[i], .6, .5 * fill * np.clip(1 - .7 * free ** 1.6, 0, 1) * (.92 - .12 * free))
    half = half * np.clip((1 - u) * 9, 0, 1) ** .5
    gap = np.clip((free - (1 - bifid / .4)) / (bifid / .4), 0, 1) * .22 if bifid else 0
    a = (np.abs(c2) < half) & (np.abs(c2) >= gap) & (u < 1) & (f >= 0) & (f < n)
    a |= (rad < .07) & (py > -.05)
    side = np.clip(c2 / np.clip(half, .05, .5), -1, 1)
    fold = np.sign(side) * (.3 + .5 * np.abs(side))
    # Dark crease between segments, pale keel along each.
    crease = np.clip((np.abs(side) - .7) / .3, 0, 1) * (u < sp[i])
    keel = np.exp(-(side / .12) ** 2)
    T = tone[i] * (.55 + .5 * np.clip(u * 1.6, 0, 1)) * (1 + .1 * np.sign(side)) * (1 - .4 * crease) + .08 * keel
    G = np.clip(tilt[i] + .7 * fold, -1, 1)
    B = warm[i] + dry[i] * np.clip((u - .75) * 4, 0, 1) + .15 * keel
    rib = (np.abs(px) < .012 * (1 - py / (costa * 2.4))) & (py > -.06) & (py < costa * 2.4)
    T = np.where(rib, 1.05, T); G = np.where(rib, 0, G); B = np.where(rib, .2, B); a |= rib
    c3 = np.dstack([np.clip(T * 127.5, 0, 255), np.clip(127.5 + G * 127, 0, 255), np.clip(127.5 + B * 127, 0, 255)]).astype(np.uint8)
    cell = Cell(w, w)
    cell.c = Image.fromarray(c3); cell.a = Image.fromarray((a * 255).astype(np.uint8))
    return cell.out()


def group(n, fill=.8, w=256, h=512, prof='lance', spread=.08):
    c = Cell(w, h)
    span = w * .8; pitch = span / n
    for i in r.permutation(n):
        x0 = w / 2 + (i + .5 - n / 2) * pitch * (1 - spread * 2) + r.normal(0, pitch * .1)
        x1 = np.clip(w / 2 + (i + .5 - n / 2) * pitch * 1.05 + r.normal(0, pitch * .25), pitch * .5 + 8, w - pitch * .5 - 8)
        L = (h - 14) * r.uniform(.88, 1.0); bow = r.normal(0, pitch * .2)
        t, g, wm = jit()
        c.blade(lambda u: (x0 + (x1 - x0) * u + bow * math.sin(u * 3.1), h - 6 - L * u), pitch * fill * r.uniform(.85, 1.1), t, g, wm, prof,
                dry=.6 if r.random() < .08 else 0, rib=.12, shade=.25, fold=.35)
    return c.out()


def half(n, fill=.95, sweep=.55, jit_=.05, w=1024, h=256, prof='lance', stiff=False):
    """One side of a frond: rachis on the bottom edge, base at the left."""
    c = Cell(w, h)
    run = w - int(h * .66)
    for i in range(n):
        u = (i + r.uniform(0, .6)) / n
        x0 = 8 + u * run
        env = np.interp(u, [0, .12, .35, .7, 1], [.4, .8, 1, .82, .3])
        L = (h - 18) * env * r.uniform(.9, 1.02)
        a = sweep + .45 * u * u + r.normal(0, jit_)
        curl = 0 if stiff else r.normal(.15, .05)
        t, g, wm = jit()
        def path(v, a=a, L=L, x0=x0, curl=curl):
            b = a + curl * v
            return min(w - 6, x0 + math.sin(b) * L * v * 1.1), h - 8 - math.cos(b) * L * v
        c.blade(path, run / n * fill * math.cos(a) * r.uniform(.9, 1.15), t, g, wm, prof, dry=.7 if r.random() < .1 else 0, rib=.12, n=8, shade=.2)
    c.blade(lambda v: (6 + v * (run + 20), h - 9), 8, 1.15, 0, .35, 'stem', 0)
    return c.out()


def lady_leaf(c, cx, cy, R, a0, n=11, tone=1.0, open_=1.6, squash=1.0):
    """Lady palm leaf: many narrow fingers from one point, drooping at the tips."""
    for i in r.permutation(n):
        f = (i + .5) / n * 2 - 1
        a = a0 + f * open_ + r.normal(0, .04)
        L = R * (1 - .35 * abs(f) ** 2) * r.uniform(.85, 1.05)
        t, g, wm = jit()
        bend = r.normal(0, .1) + .25 * f
        def path(v, a=a, L=L, bend=bend):
            b = a + bend * v * v
            return cx + math.sin(b) * L * v, cy - math.cos(b) * L * v * squash + .18 * L * v * v * abs(math.sin(a))
        c.blade(path, L * 2 * open_ / n * .42, t * tone, g, wm, 'blunt', fold=.5, dry=.6 if r.random() < .08 else 0, rib=.1, n=10, shade=.5)


def lady(w=256):
    c = Cell(w, w)
    lady_leaf(c, w / 2, w * .8, w * .64, 0, n=int(r.integers(9, 12)), open_=1.15)
    return c.out()


def lady_mass(count, size, w=512, h=512, fill=False):
    c = Cell(w, h)
    for k in range(14):
        x = r.uniform(.2, .8) * w
        c.blade(lambda v, x=x: (x + 10 * v, h - 4 - v * h * .6), 5, .5, 0, .4, 'stem', 0)
    if fill:
        for k in range(count // 2):
            x, y = r.uniform(.25, .75) * w, r.uniform(.4, .85) * h
            lady_leaf(c, x, y, size, r.normal(0, .9), 10, .5)
    for k in range(count):
        u = k / count
        ang, d = r.uniform(-1.9, 1.9), math.sqrt(r.uniform(0, 1))
        x = w / 2 + math.sin(ang) * d * (w / 2 - size * .9)
        y = h * .55 - math.cos(ang) * d * (h / 2 - size * .8)
        y = min(h - size * .5, y)
        lady_leaf(c, x, y, size * r.uniform(.8, 1.15), ang * .8 + r.normal(0, .5), int(r.integers(9, 13)), .6 + .55 * u, squash=r.uniform(.6, 1))
    return c.out()


def tuft(n, w=256, h=256, width=9, arch=1.0, stripe=False, tone=1.0):
    """Arching strap leaves from a base at the bottom centre."""
    c = Cell(w, h)
    for i in range(n):
        f = r.uniform(-1, 1)
        x0 = w / 2 + f * w * .16 + r.normal(0, 8)
        L = (h - 20) * r.uniform(.6, 1.05) * (1 - .25 * abs(f))
        a0 = f * .9 + r.normal(0, .2); k = arch * r.uniform(.2, 1.5) * (1 if a0 > 0 else -1)
        pts = [(x0, h - 4)]; a = a0
        for j in range(12):
            a += k * .11
            x, y = pts[-1]
            pts.append((np.clip(x + math.sin(a) * L / 12, 6, w - 6), max(6, y - math.cos(a) * L / 12)))
        pts = np.array(pts)
        path = lambda v: (np.interp(v, np.linspace(0, 1, 13), pts[:, 0]), np.interp(v, np.linspace(0, 1, 13), pts[:, 1]))
        t, g, wm = jit()
        c.blade(path, width * r.uniform(.8, 1.2), t * tone * (.7 + .45 * i / n), g, wm, 'strap', fold=.4, dry=.8 if r.random() < .12 else 0, rib=.5 if stripe else 0, shade=.45)
    return c.out()


def shrub(count, size, w=256, h=256):
    c = Cell(w, h)
    for k in range(count):
        u = k / count
        ang, d = r.uniform(0, 6.283), math.sqrt(r.uniform(0, 1))
        x = w / 2 + math.cos(ang) * d * (w / 2 - size)
        y = h * .55 + math.sin(ang) * d * (h * .42 - size * .6)
        b = r.uniform(-1.6, 1.6); l = size * r.uniform(.7, 1.2)
        t, g, wm = jit()
        c.blade(lambda v: (x + math.sin(b) * l * v, y - math.cos(b) * l * v), l * .45, t * (.6 + .6 * u), g * 2, wm, 'lance', fold=.4, n=8, rib=.1)
    return c.out()


def noise(h, w, sy, sx):
    n = ndimage.gaussian_filter(r.normal(0, 1, (h, w)), (sy, sx), mode='wrap')
    return n / n.std()


def relief(hgt, tone, warm):
    """Encode a height field: tone with cavity shade, tilt from the slope."""
    cav = hgt - ndimage.gaussian_filter(hgt, 6, mode='wrap')
    gx = ndimage.sobel(hgt, 1, mode='wrap'); gy = ndimage.sobel(hgt, 0, mode='wrap')
    sl = gx * .6 + gy
    sl = sl / (sl.std() + 1e-6) * .4
    v = tone * (1 + .35 * cav / (cav.std() + 1e-6) * .6)
    v = v / v.mean()
    return np.dstack([np.clip(v * 127.5, 0, 255), np.clip(127.5 + sl * 127, 0, 255), np.clip(127.5 + warm * 127, 0, 255)]).astype(np.uint8)


def bark(kind, w=240, h=496):
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    fine, mid, big, vert = noise(h, w, 1, 1.5), noise(h, w, 5, 8), noise(h, w, 40, 25), noise(h, w, 25, 1.2)
    def rings(count, width, wob):
        ph = (y / h * count + noise(h, w, 20, 40) * wob + noise(h, w, 4, 12) * .03) % 1
        d = np.minimum(ph, 1 - ph)
        return -np.exp(-(d / width) ** 2) + .5 * np.exp(-((ph - width * 2.2) / (width * 1.5)) ** 2)
    if kind == 0:  # mature fan palm: dense fine rings, cracks, lichen
        rg = rings(44, .22, .35) * np.clip(.6 + .6 * noise(h, w, 5, 16), 0, 1.5)
        streak = noise(h, w, 30, 4)
        hgt = rg + .6 * fine + .6 * np.minimum(vert, .3) + .6 * mid
        lich = np.clip(noise(h, w, 18, 10) - .8, 0, 1.2)
        return relief(hgt, (1 + .14 * rg) * (1 + .2 * big + .12 * mid + .1 * streak + .15 * lich), .12 * big - .15 * lich)
    if kind == 1:  # coconut: pale grey with spaced scars
        rg = rings(18, .09, .3) * np.clip(.8 + .4 * noise(h, w, 8, 20), .2, 1.4)
        hgt = rg * 1.5 + .4 * fine + .5 * mid + .5 * np.minimum(vert, .2)
        return relief(hgt, (1 + .22 * rg) * (1 + .18 * big + .12 * mid), .15 * big)
    if kind == 2:  # mulch and soil
        im = Image.new('L', (w * 3, h * 3), 90); d = ImageDraw.Draw(im)
        for _ in range(2600):
            cx, cy, a, l, q = r.uniform(w, 2 * w), r.uniform(h, 2 * h), r.uniform(0, 3.14), r.uniform(4, 16), r.uniform(1.5, 4)
            ca, sa = math.cos(a), math.sin(a); v = int(r.uniform(60, 230))
            for ox in (-w, 0, w):
                for oy in (-h, 0, h):
                    X, Y = cx + ox, cy + oy
                    if w - 20 < X < 2 * w + 20 and h - 20 < Y < 2 * h + 20:
                        d.polygon([(X + ca * l - sa * q, Y + sa * l + ca * q), (X + ca * l + sa * q, Y + sa * l - ca * q), (X - ca * l + sa * q, Y - sa * l - ca * q), (X - ca * l - sa * q, Y - sa * l + ca * q)], fill=v)
        m = np.asarray(im).astype(np.float32)[h:2 * h, w:2 * w] / 128
        return relief(m * 2 + .5 * fine, (.5 + .6 * m) * (1 + .15 * big), (m - 1) * .6)
    # old leaf bases in a criss-cross
    u, v = x / w * 5 + .12 * mid, y / h * 9 + .1 * mid
    a = np.clip(np.abs(((u + v) % 1) - .5) + np.abs(((u - v) % 1) - .5) + .15 * mid, 0, 1)
    hgt = (1 - a) * 2 + .6 * fine + 1.0 * vert
    return relief(hgt, (.75 + .45 * (1 - a)) * (1 + .15 * mid + .1 * vert), .2 * big)


def main(out):
    os.makedirs(out, exist_ok=True)
    A = np.zeros((2048, 2048, 4), np.uint8); A[..., :3] = 128
    def put(x, y, im): A[y:y + im.shape[0], x:x + im.shape[1]] = im
    put(0, 0, fan(768, 50, .55, .1, fill=.95, clump=.2))
    put(768, 0, fan(768, 44, .5, .16, fill=.92, clump=.22))
    put(1536, 0, fan(512, 44, .45, .25, spread=2.3, costa=.1, fill=.95, bifid=.2, taper=.25, clump=.15))
    put(1536, 512, lady()); put(1792, 512, lady())
    put(0, 768, half(90, fill=1.0, jit_=.025, prof='strap')); put(1024, 768, half(100, fill=1.05, sweep=.6, jit_=.035, prof='strap'))
    put(0, 1024, fan(512, 40, .58, .12, fill=1.05, clump=.15))
    put(512, 1024, group(5, .85, prof='strap')); put(768, 1024, group(5, .9, prof='strap')); put(1024, 1024, group(6, .9, prof='strap')); put(1280, 1024, group(4, .85, prof='strap'))
    put(1536, 1024, tuft(46)); put(1792, 1024, tuft(40, width=11, stripe=True))
    put(1536, 1280, tuft(70, width=8, arch=.7)); put(1792, 1280, shrub(150, 34))
    put(0, 1536, lady_mass(50, 72, fill=True))
    put(512, 1536, half(60, fill=1.1, sweep=.5, jit_=.03, w=512, h=128, stiff=True))
    put(512, 1664, half(50, fill=1.5, sweep=.6, jit_=.06, w=512, h=128))
    put(512, 1792, lady()); put(768, 1792, tuft(90, width=10, arch=.8))
    for k in range(4):
        b = np.pad(bark(k), ((8, 8), (8, 8), (0, 0)), mode='wrap')
        put(1024 + k * 256, 1536, np.dstack([b, np.full(b.shape[:2], 255, np.uint8)]))
    Image.fromarray(A).save(f'{out}/stands.webp', quality=90, exact=True, method=5)
    if len(sys.argv) > 2:
        f = A.astype(np.float32) / 255
        v = (f[..., 0] * 2) * (1 + (f[..., 1] - .5) * 1.2)
        rgb = np.dstack([v * .5, v * .62, v * .45]) * f[..., 3:] + np.array([.25, .1, .12]) * (1 - f[..., 3:])
        Image.fromarray((np.clip(rgb, 0, 1) * 255).astype(np.uint8)).save(sys.argv[2])


if __name__ == '__main__': main(sys.argv[1])
