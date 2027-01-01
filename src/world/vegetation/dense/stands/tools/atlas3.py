"""Paint reeds into the free corner of grove.webp for the stands added later.
python3 atlas3.py <dir with grove.webp> [preview.png]

Cell rectangles must match grow.ts.
"""
import sys, math
import numpy as np
from PIL import Image
import atlas as A
from atlas import Cell, jit

r = np.random.default_rng(1100)
A.r = r


def curve(x, y, a, L, curl=0., n=10, wob=.03):
    pts = [(x, y)]
    for _ in range(n):
        a += curl / n + r.normal(0, wob)
        x, y = x + math.sin(a) * L / n, y - math.cos(a) * L / n
        pts.append((x, y))
    return np.array(pts, float)


def along(P):
    k = np.linspace(0, 1, len(P))
    return lambda v: (np.interp(v, k, P[:, 0]), np.interp(v, k, P[:, 1]))


def oval(w): return lambda t: w * (np.clip(np.sin(np.pi * t ** .85), 0, 1) ** .8 * .95 + .05)


def leaf(c, x, y, a, L, W, tone, tilt, warm, bend=0., rib=0.):
    c.blade(lambda v: (x + math.sin(a + bend * v) * L * v, y - math.cos(a + bend * v) * L * v), oval(W), tone, tilt, warm, fold=.45, n=8, rib=rib, shade=.3)


def reeds(w=256, n=70):
    """Tall waterside reeds with a few seed plumes."""
    c = Cell(w, w)
    for i in range(n):
        x0 = float(np.clip(w / 2 + r.normal(0, 36), 50, w - 50))
        L = (w - 20) * r.uniform(.6, 1.0)
        a = (x0 - w / 2) / w * 1.1 + r.normal(0, .08)
        P = curve(x0, w - 6, a, L, (1 if a > 0 else -1) * r.uniform(0, .6), 12, .02)
        P[:, 0] = np.clip(P[:, 0], 10, w - 10); P[:, 1] = np.maximum(P[:, 1], 10)
        t, g, wm = jit()
        c.blade(along(P), r.uniform(7, 11), t * (.65 + .5 * i / n), g, wm + .1, 'strap', fold=.4, dry=.8 if r.random() < .2 else 0, shade=.5)
        if i % 11 == 5:
            x, y = P[-1]
            for k in range(8): leaf(c, x, y + 40 - k * 3.5, a + r.normal(0, .18), 22 - k * 1.5, 7, 1.35, r.normal(0, .3), .8)
    return c.out()


def main(out):
    T = np.array(Image.open(f'{out}/grove.webp').convert('RGBA'))
    T[0:256, 512:768] = reeds()
    Image.fromarray(T).save(f'{out}/grove.webp', quality=90, exact=True, method=5)
    if len(sys.argv) > 2:
        f = T[:256, 512:].astype(np.float32) / 255
        v = (f[..., 0] * 2) * (1 + (f[..., 1] - .5) * 1.2)
        rgb = np.dstack([v * .5, v * .62, v * .45]) * f[..., 3:] + np.array([.25, .1, .12]) * (1 - f[..., 3:])
        Image.fromarray((np.clip(rgb, 0, 1) * 255).astype(np.uint8)).save(sys.argv[2])


if __name__ == '__main__': main(sys.argv[1])
