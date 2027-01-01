"""Shared detail atlas for grown coat geometry: 4 x 4 cells of 256 px.

R shade (0.5 neutral), G side slope (0.5 flat), B tip / wear mask, A coverage.
In every cell u runs across and v runs from root (0) to tip (1).
"""
import numpy as np
from scipy import ndimage
from asset import ss, webp

C = 256
# cell ids
FUR, FUR2, FUR3, WISP = 0, 1, 2, 3
CONTOUR, CONTOUR2, SHAG, SHAG2 = 4, 5, 6, 7
HACKLE, HACKLE2, FLIGHT, DOWN = 8, 9, 10, 11
SCALE, SCALE2, SCALE3, SHELL = 12, 13, 14, 15
LANCE, LANCE2, LANCE3, PLUSH, PLUSH2 = 16, 17, 18, 19, 20

yy, xx = (np.mgrid[0:C, 0:C] + 0.5) / C
U, V = xx * 2 - 1, yy


def noise(rng, sx, sy=None):
    n = ndimage.gaussian_filter(rng.standard_normal((C, C)), (sy or sx, sx), mode='wrap')
    return n / (n.std() + 1e-9)


def cell(r, g, b, a):
    return np.dstack([np.clip(x, 0, 1) for x in (r, g, b, a)])


def fur(seed, n=26, clump=0.7, spread=1.0, width=0.07):
    rng = np.random.default_rng(seed)
    r = np.full((C, C), 0.5); g = np.full((C, C), 0.5); b = np.zeros((C, C)); a = np.zeros((C, C))
    # a few sub-clumps that converge to points
    k = 3
    cen = np.linspace(-0.55, 0.55, k) * spread + rng.normal(0, 0.06, k)
    clen = rng.uniform(0.78, 0.98, k); clen[1] = 0.98
    for i in range(n):
        c = i % k
        x0 = cen[c] + rng.uniform(-0.36, 0.36)
        x0 = np.clip(x0, -0.92, 0.92)
        L = clen[c] * rng.uniform(0.72, 1.0)
        t = np.clip(V / L, 0, 1)
        x = x0 + (cen[c] * 0.9 - x0) * clump * t ** 1.3 + 0.03 * np.sin(t * 5 + i)
        w = width * (1 - t ** 1.6) * 1.4 + 0.012
        d = (U - x) / w
        m = (np.abs(d) < 1) & (V < L)
        tone = rng.uniform(0.36, 0.64)
        r[m] = (tone + 0.12 * (1 - d ** 2) - 0.06)[m]
        g[m] = (0.5 + 0.4 * d)[m]
        b[m] = (t * rng.uniform(0.6, 1.0))[m]
        a[m] = 1
    # solid root
    root = (V < 0.3) & (np.abs(U) < 0.85 * (1 - V))
    fill = root & (a == 0)
    r[fill] = 0.42; a[fill] = 1
    return cell(r, g, b, a)


def feather(seed, point=0.4, fray=0.1, barbs=22, width=0.92, splits=2, down=0.0, square=0.0, root=0.5):
    rng = np.random.default_rng(seed)
    t = V
    sh = 0.55 - 0.25 * point
    up = np.clip(t / sh, 0, 1); dn = np.clip((t - sh) / (1 - sh), 0, 1)
    w = np.where(t < sh, root + (1 - root) * np.sin(up * np.pi / 2), (1 - dn ** (2.6 - 1.4 * point)) ** (0.55 + 0.5 * point))
    w = w * (1 - square) + square * np.where(t < sh, w, 1 - 0.25 * dn ** 3)
    w = w * width
    au = np.abs(U)
    # barb coordinate
    bc = (t - au * 0.32) * barbs + (U > 0) * 0.37
    bi = np.floor(bc).astype(int) + 100
    tab = rng.random(400); tab2 = rng.random(400)
    rb = tab[bi]
    edge = w * (1 - fray * (rb ** 2) * 1.6 * ss(0.1, 0.4, t))
    m = au < edge
    # splits between barbs
    for _ in range(splits):
        s = rng.integers(int(barbs * 0.3), int(barbs * 0.85)) + 100
        side = rng.choice([-1, 1])
        gap = (bi == s) & (np.sign(U) == side) & (au > w * rng.uniform(0.35, 0.7))
        m &= ~gap
    if down:
        loose = ss(down, down * 0.4, t)
        ph = (bc * 1.0) % 1
        m &= ~((loose > 0.3) & (np.abs(ph - 0.5) > 0.5 - 0.3 * loose * au / np.maximum(w, 0.1)) & (au > 0.15))
    if square:
        m &= t < 0.985 - 0.03 * (au / width) ** 4
    ph = bc % 1
    fine = 0.5 + 0.5 * np.sin(bc * 2 * np.pi * 2)
    shaft = np.exp(-(au / (0.035 * (1 - 0.6 * t))) ** 2) * (1 - ss(0.8, 0.98, t))
    rel = np.clip(au / np.maximum(w, 0.05), 0, 1)
    r = 0.5 + 0.10 * (tab2[bi] - 0.5) + 0.05 * (fine - 0.5) + 0.04 * noise(rng, 12) + 0.14 * shaft
    g = 0.5 + 0.22 * np.sign(U) * rel ** 1.5 + 0.06 * (ph - 0.5)
    b = np.clip(ss(0.55, 1.0, rel) * ss(0.2, 0.6, t) * 0.8 + ss(0.6, 1.0, t) * 0.5, 0, 1)
    return cell(r, g, b, m.astype(float))


def shag(seed, n=9):
    """Loose, hair-like nape feathers."""
    rng = np.random.default_rng(seed)
    r = np.full((C, C), 0.5); g = np.full((C, C), 0.5); b = np.zeros((C, C)); a = np.zeros((C, C))
    for i in range(n):
        f = (i + 0.5) / n * 2 - 1
        L = rng.uniform(0.7, 0.98) * (1 - 0.25 * f * f)
        t = np.clip(V / L, 0, 1)
        x = f * (0.55 + 0.3 * np.sin(t * 2.2)) + rng.normal(0, 0.08) * t
        w = 0.2 * (1 - t ** 1.8) + 0.015
        d = (U - x) / w
        m = (np.abs(d) < 1) & (V < L)
        r[m] = (rng.uniform(0.4, 0.6) + 0.1 * (1 - d ** 2))[m]
        g[m] = (0.5 + 0.35 * d)[m]
        b[m] = t[m]
        a[m] = 1
    return cell(r, g, b, a)


def scale(seed):
    rng = np.random.default_rng(seed)
    au = np.abs(U)
    # radial growth striae fanning from the root
    ang = np.arctan2(U * 0.8, V + 0.35)
    rad = np.hypot(U * 0.8, V + 0.35)
    stri = np.sin(ang * 46 + noise(rng, 10) * 1.2) * 0.5 + np.sin(ang * 97) * 0.25
    rings = np.sin(rad * 60 + noise(rng, 14)) * 0.5
    mot = noise(rng, 16); fine = noise(rng, 2.5)
    r = 0.5 + 0.07 * stri * ss(0.9, 0.3, V) + 0.03 * rings + 0.08 * mot + 0.03 * fine
    g = 0.5 + 0.12 * np.cos(ang * 46) * ss(0.9, 0.3, V) + 0.05 * fine
    e = np.maximum(ss(0.6, 0.98, au) * ss(0.25, 0.6, V), ss(0.72, 0.98, V))
    b = np.clip(e * (0.75 + 0.35 * noise(rng, 8)) + 0.25 * ss(1.0, 2.2, noise(rng, 6)) * ss(0.3, 0.7, V), 0, 1)
    return cell(r, g, b, np.ones((C, C)))


def shell(seed):
    """Tileable strand heights for fur shells."""
    rng = np.random.default_rng(seed)
    n = 32
    pts = (np.stack(np.meshgrid(np.arange(n), np.arange(n)), -1).reshape(-1, 2) + rng.uniform(0.1, 0.9, (n * n, 2))) / n
    h = rng.uniform(0.55, 1.0, len(pts)); tone = rng.uniform(0.35, 0.65, len(pts))
    from scipy.spatial import cKDTree
    d, i = cKDTree(pts, boxsize=1).query(np.c_[xx.ravel(), yy.ravel()] % 1)
    d = d.reshape(C, C) * n; i = i.reshape(C, C)
    clump = 0.5 + 0.5 * np.tanh(noise(rng, 10))
    a = h[i] * np.clip(1.15 - d * 1.1, 0, 1) * (0.7 + 0.3 * clump)
    return cell(tone[i], np.full((C, C), 0.5), clump, a)


def lance(seed, streak=0.0):
    """A long, narrow hackle with a silky fringe and an optional dark streak."""
    rng = np.random.default_rng(seed)
    t = V
    au = np.abs(U + 0.04 * np.sin(t * 4 + seed))
    w = (0.55 + 0.4 * ss(0, 0.3, t)) * np.clip(1 - np.clip((t - 0.35) / 0.65, 0, 1) ** 1.7, 0, 1) ** 0.8
    bc = (t - au * 0.12) * 30 + (U > 0) * 0.5
    bi = np.floor(bc).astype(int) + 100
    tab = rng.random(400)
    m = au < w * (1 - 0.12 * tab[bi] ** 2)
    rel = np.clip(au / np.maximum(w, 0.05), 0, 1)
    st = ss(0.5, 0.15, rel + 0.1 * noise(rng, 6)) * ss(0.85, 0.4, t) * streak
    r = 0.52 + 0.06 * (tab[bi] - 0.5) - 0.2 * st + 0.04 * (1 - rel)
    g = 0.5 + 0.3 * np.sign(U) * rel
    b = np.clip(ss(0.3, 1.0, t) * 0.7 + ss(0.5, 1, rel) * 0.4, 0, 1)
    return cell(r, g, b, m.astype(float))


def plush(seed, n=40):
    """Short, dense, soft pile."""
    rng = np.random.default_rng(seed)
    r = np.full((C, C), 0.5); g = np.full((C, C), 0.5); b = np.zeros((C, C)); a = np.zeros((C, C))
    for i in range(n):
        x0 = rng.uniform(-0.85, 0.85)
        L = rng.uniform(0.6, 0.98) * (1 - 0.35 * x0 * x0)
        t = np.clip(V / L, 0, 1)
        x = x0 * (1 - 0.3 * t) + rng.normal(0, 0.1) * t * t
        w = 0.13 * (1 - t ** 2) + 0.02
        d = (U - x) / w
        m = (np.abs(d) < 1) & (V < L)
        r[m] = (rng.uniform(0.44, 0.56) + 0.05 * (1 - d ** 2))[m]
        g[m] = (0.5 + 0.2 * d)[m]
        b[m] = t[m]
        a[m] = 1
    return cell(r, g, b, a)


def build():
    cells = [
        fur(1), fur(2, n=30, clump=0.85), fur(3, n=22, clump=0.5, width=0.08), fur(4, n=14, clump=0.4, width=0.06),
        feather(5, point=0.3, fray=0.08), feather(6, point=0.5, fray=0.14, splits=3), shag(7), shag(8, 11),
        feather(9, point=1.0, fray=0.12, barbs=26, width=0.9, splits=1), feather(10, point=0.85, fray=0.2, barbs=24, splits=2),
        feather(11, point=0.2, fray=0.04, barbs=40, splits=3, square=0.8, root=0.6), feather(12, point=0.2, fray=0.35, barbs=16, splits=4, down=0.6),
        scale(13), scale(14), scale(15), shell(16),
        lance(17), lance(18, 0.6), lance(19, 1.0), plush(20), plush(21, 50),
    ]
    A = np.zeros((C * ((len(cells) + 3) // 4), C * 4, 4))
    for i, c in enumerate(cells):
        if i < 12 or i > 15:
            c = c.copy(); c[:2, :, 3] = 0; c[-2:, :, 3] = 0; c[:, :2, 3] = 0; c[:, -2:, 3] = 0
            # bleed shade into empty texels so mips stay clean
            idx = ndimage.distance_transform_edt(c[..., 3] < 0.5, return_distances=False, return_indices=True)
            c[..., :3] = c[idx[0], idx[1], :3]
        A[i // 4 * C:(i // 4 + 1) * C, i % 4 * C:(i % 4 + 1) * C] = c
    return A


if __name__ == '__main__':
    import os, sys
    from PIL import Image
    from asset import ROOT
    A = build()
    out = os.path.join(ROOT, 'public/__cursor/assets/vehicles/coat/atlas.webp')
    os.makedirs(os.path.dirname(out), exist_ok=True)
    open(out, 'wb').write(webp(A, 90))
    if len(sys.argv) > 1:
        Image.fromarray(((A[..., :3] * A[..., 3:] * 0.9 + 0.1) * 255).astype(np.uint8)).save(sys.argv[1])


def strip(used, size=128):
    """The cells one creature uses, side by side. Returns (image, {cell: slot})."""
    from PIL import Image
    A = build()
    used = sorted(used)
    n = max(len(used), 1)
    out = np.zeros((size, size * 8, 4)); out[..., :2] = 0.5
    slots = {}
    for s, i in enumerate(used):
        c = A[i // 4 * C:(i // 4 + 1) * C, i % 4 * C:(i % 4 + 1) * C]
        c = c.reshape(size, C // size, size, C // size, 4).mean((1, 3))
        out[:, s * size:(s + 1) * size] = c
        slots[i] = s
    assert n <= 8
    return out, slots
