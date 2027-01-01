"""Second detail atlas for the palm stands on the east path, at the grove and around the south carousel.
python3 atlas2.py <outdir>

grove.webp uses the channels of stands.webp. Cell rectangles must match grow.ts.
"""
import sys, os, math
import numpy as np
from PIL import Image
import atlas as A
from atlas import Cell, jit, half, SS

r = np.random.default_rng(900)
A.r = r


def paddle(tears, w=256, h=512):
    """Paddle leaf of a traveller's palm, drawn per pixel and split along its veins by the wind."""
    S = SS
    y, x = (np.mgrid[0:h * S, 0:w * S].astype(np.float32) + .5) / S
    L = h - 16
    u = (h - 8 - y) / L
    dx = (x - w / 2) / (w / 2 - 10)
    out = np.zeros((h * S, w * S, 3), np.float32); a = np.zeros((h * S, w * S), bool)
    for side in (-1, 1):
        d = dx * side
        # Veins leave the midrib at a slant, so each strip is a band in slanted coordinates.
        v = u - d * .16
        n = 34
        f = v / .86 * n
        i = np.clip(np.floor(f), 0, n + 4).astype(int) + 0
        i = np.clip(i, 0, n + 4)
        m = n + 5
        cut = np.zeros(m, bool); cut[r.choice(np.arange(3, n - 2), tears, replace=False)] = True
        grp = np.cumsum(cut)
        G = grp.max() + 1
        tone = r.normal(1, .1, G); tilt = r.normal(0, .35, G)
        depth = r.uniform(.03, .4, m); wide = r.uniform(.5, 1.0, m)
        reach = np.where(r.random(G) < .3, r.uniform(.82, .95, G), 1.0)
        env = np.clip(np.sin(np.pi * np.clip(v / .86, 0, 1)), 0, 1) ** .45 * np.interp(v, [0, .2, .7, .86], [.75, 1, .95, .7])
        env = env * reach[grp[i]]
        c = f - np.floor(f)
        gap = np.where(cut[i], np.clip((d - depth[i]) / (1 - depth[i] + 1e-3), 0, 1) * wide[i], 0)
        on = (d >= 0) & (d < env) & (v > 0) & (v < .86) & (c >= gap)
        fine = np.sin(f * np.pi * 4) * .05
        T = tone[grp[i]] * (.8 + .25 * np.clip(d * 2, 0, 1)) * (1 + fine) * (1.05 if side > 0 else .95)
        Gt = tilt[grp[i]] + .25 * side + .1 * np.sin(f * np.pi * 2)
        B = np.where((gap > 0) & (c - gap < .25), .45, 0) + np.clip((d / (env + 1e-3) - .93) * 6, 0, .5)
        out[on] = np.dstack([T, Gt, B])[on]; a |= on
    rib = (np.abs(dx) < .035 * (1.2 - u)) & (u > 0) & (u < .86)
    out[rib] = (1.3, 0, .35); a |= rib
    c3 = np.dstack([np.clip(out[..., 0] * 127.5, 0, 255), np.clip(127.5 + out[..., 1] * 127, 0, 255), np.clip(127.5 + out[..., 2] * 127, 0, 255)]).astype(np.uint8)
    cell = Cell(w, h); cell.c = Image.fromarray(c3); cell.a = Image.fromarray((a * 255).astype(np.uint8))
    return cell.out()


def spray(c, x, y, a, L, n, leaf, tone=1.0, edge=.0, start=.25):
    """A stem clothed in narrow leaves, as on song of India."""
    pts = [(x, y)]
    for i in range(10):
        a += r.normal(0, .05)
        px, py = pts[-1]; pts.append((px + math.sin(a) * L / 10, py - math.cos(a) * L / 10))
    c.blade(lambda v: pts[min(10, int(v * 10))], 5, .6 * tone, 0, .5, 'stem', 0)
    for i in range(n):
        u = start + (1 - start) * i / n
        f = u * 10; k = min(9, int(f)); px = pts[k][0] + (pts[k + 1][0] - pts[k][0]) * (f - k); py = pts[k][1] + (pts[k + 1][1] - pts[k][1]) * (f - k)
        side = 1 if i % 2 else -1
        b = a + side * (1.35 - 1.0 * u) * r.uniform(.5, 1.2)
        l = leaf * r.uniform(.7, 1.15) * (1 - .3 * u)
        t, g, wm = jit()
        curl = side * r.uniform(.2, .7)
        path = lambda v, b=b, l=l, px=px, py=py, curl=curl: (px + math.sin(b + curl * v) * l * v, py - math.cos(b + curl * v) * l * v)
        c.blade(path, l * .22, t * tone * (.75 + .4 * u), g, wm + edge * r.uniform(0, 1), 'lance', fold=.4, n=8, rib=.25, shade=.3)


def dracaena(w=256, h=256, stems=3):
    c = Cell(w, h)
    for i in range(stems):
        f = (i + .5) / stems * 2 - 1
        spray(c, w / 2 + f * 30, h - 6, f * .45 + r.normal(0, .08), h * r.uniform(.62, .74), 50, 58, .85 + .2 * i / stems, .5, .15)
    return c.out()


def dracaena_mass(w=512, h=512):
    c = Cell(w, h)
    for k in range(60):
        u = k / 60
        ang, d = r.uniform(-1.8, 1.8), math.sqrt(r.uniform(0, 1))
        x = w / 2 + math.sin(ang) * d * (w / 2 - 110)
        y = h * .62 - math.cos(ang) * d * (h / 2 - 100) + 50
        spray(c, x, min(h - 10, y), ang * .6 + r.normal(0, .4), r.uniform(80, 120), 28, 46, .5 + .65 * u, .5, .1)
    return c.out()


def rosette(w=256, h=256, n=26, width=16, warm=0.):
    """A bromeliad or cordyline seen from the side."""
    c = Cell(w, h)
    for i in range(n):
        u = i / n
        f = (1 - u * .95) * (1 if i % 2 else -1) * r.uniform(.75, 1)
        a0 = f * .95
        L = (h - 24) * r.uniform(.85, 1.0) * (1 - .42 * abs(f))
        k = (1 if a0 > 0 else -1) * (.3 + .9 * abs(f)) * r.uniform(.7, 1.2)
        pts = [(w / 2 + f * 12, h - 6)]; a = a0
        for j in range(10):
            a += k * .1
            x, y = pts[-1]
            pts.append((x + math.sin(a) * L / 10, y - math.cos(a) * L / 10))
        pts = np.array(pts)
        over = max(abs(pts[:, 0] - w / 2).max() / (w / 2 - 12), 1)
        pts[:, 0] = w / 2 + (pts[:, 0] - w / 2) / over
        path = lambda v: (np.interp(v, np.linspace(0, 1, 11), pts[:, 0]), np.interp(v, np.linspace(0, 1, 11), pts[:, 1]))
        t, g, wm = jit()
        c.blade(path, width * r.uniform(.85, 1.15), t * (.65 + .5 * u), g, wm + warm * u, 'lance', fold=.5, rib=.3, shade=.5)
    return c.out()


def main(out):
    os.makedirs(out, exist_ok=True)
    T = np.zeros((1024, 1024, 4), np.uint8); T[..., :3] = 128
    def put(x, y, im): T[y:y + im.shape[0], x:x + im.shape[1]] = im
    put(0, 0, paddle(14)); put(256, 0, paddle(22))
    put(512, 256, half(60, fill=1.3, sweep=.7, jit_=.12, w=512, h=128, prof='strap', stiff=True))
    put(512, 384, half(46, fill=1.25, sweep=.45, jit_=.03, w=512, h=128, prof='lance'))
    put(0, 512, dracaena_mass())
    put(512, 512, dracaena()); put(768, 512, dracaena(stems=4))
    put(512, 768, rosette(n=26, width=20, warm=.5)); put(768, 768, rosette(n=32, width=13, warm=.2))
    Image.fromarray(T).save(f'{out}/grove.webp', quality=90, exact=True, method=5)
    if len(sys.argv) > 2:
        f = T.astype(np.float32) / 255
        v = (f[..., 0] * 2) * (1 + (f[..., 1] - .5) * 1.2)
        rgb = np.dstack([v * .5, v * .62, v * .45]) * f[..., 3:] + np.array([.25, .1, .12]) * (1 - f[..., 3:])
        Image.fromarray((np.clip(rgb, 0, 1) * 255).astype(np.uint8)).save(sys.argv[2])


if __name__ == '__main__': main(sys.argv[1])
