"""Tileable surface detail for the baked hall. Each layer: R tone (0.5 neutral), G roughness offset, B height/mask."""
import os
import sys

import numpy as np
from PIL import Image, ImageDraw

N = 1024
rng = np.random.default_rng(11)


def noise(n, f, aniso=1.0):
    """Periodic band-limited noise around frequency f (cycles per tile)."""
    w = rng.normal(size=(n, n))
    fy, fx = np.fft.fftfreq(n)[:, None] * n, np.fft.fftfreq(n)[None, :] * n
    r = np.sqrt((fx * aniso) ** 2 + fy ** 2)
    g = np.exp(-((r - f) / (f * 0.6)) ** 2)
    o = np.real(np.fft.ifft2(np.fft.fft2(w) * g))
    return (o - o.mean()) / (o.std() + 1e-9)


def chips(count, rmin, rmax, tones, ss=2, base=0.5):
    im = Image.new('F', (N * ss, N * ss), base)
    d = ImageDraw.Draw(im)
    for _ in range(count):
        x, y = rng.uniform(0, N * ss, 2)
        r = rng.uniform(rmin, rmax) * ss
        t = float(rng.choice(tones) + rng.normal(0, 0.04))
        k = rng.integers(5, 9)
        a = np.sort(rng.uniform(0, 2 * np.pi, k))
        rr = r * rng.uniform(0.6, 1.2, k)
        e = rng.uniform(0.6, 1.0)
        pts = np.stack([np.cos(a) * rr, np.sin(a) * rr * e], 1)
        for ox in (-N * ss, 0, N * ss):
            for oy in (-N * ss, 0, N * ss):
                cx, cy = x + ox, y + oy
                if -3 * r < cx < N * ss + 3 * r and -3 * r < cy < N * ss + 3 * r:
                    d.polygon([tuple(p) for p in pts + (cx, cy)], fill=t)
    return np.asarray(im.resize((N, N), Image.LANCZOS))


def save(out, i, r, g, b):
    a = np.stack([np.broadcast_to(c, (N, N)) for c in (r, g, b)], -1)
    Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)).save(os.path.join(out, f'l{i}.png'))


def main(out):
    os.makedirs(out, exist_ok=True)
    yy, xx = np.mgrid[0:N, 0:N] / N
    # 0 floor stone, 1.2 m: sparse pale and dark chips in a plain grey matrix
    t = chips(5000, 1.5, 3.5, [0.40, 0.44, 0.56, 0.62], base=0.48)
    c = chips(1300, 4, 9, [0.66, 0.76, 0.86, 0.6, 0.3, 0.36], base=0.0)
    c2 = chips(260, 9, 16, [0.74, 0.84, 0.92, 0.68], base=0.0)
    t = np.where(c > 0.05, c, t)
    t = np.where(c2 > 0.05, c2, t)
    mask = np.clip((c + c2) * 4, 0, 1)
    t = t - t.mean() + 0.5 + noise(N, 4) * 0.008 + noise(N, 60) * 0.008
    save(out, 0, t, 0.5 - mask * 0.08 + noise(N, 6) * 0.05, mask)
    # 1 granite, 0.8 m
    g = chips(24000, 2, 5, [0.3, 0.4, 0.48, 0.56, 0.68])
    c = chips(2600, 5, 12, [0.66, 0.76, 0.86, 0.3], base=0.0)
    g = np.where(c > 0.05, c, g)
    g = (g - g.mean()) + 0.5 + noise(N, 5) * 0.012
    save(out, 1, g, 0.5 + noise(N, 8) * 0.08, g)
    # 2 brushed metal, streaks along x
    s = noise(N, 160, 30) * 0.05 + noise(N, 40, 12) * 0.04
    save(out, 2, 0.5 + s * 0.5, 0.5 + s * 1.6, 0.5 + s * 2)
    # 3 frit stripes, 3 m across: B stripe coverage
    col = np.zeros(N)
    x = 0
    while x < N - 20:
        w = int(rng.choice([3, 4, 5, 6, 8, 10]))
        col[x:x + w] = rng.uniform(0.75, 1.0)
        x += w + int(rng.choice([4, 5, 6, 8, 10, 14]))
    col[N - 10:] = 0
    col = np.convolve(np.r_[col[-2:], col, col[:2]], np.ones(3) / 3, 'same')[2:-2]
    save(out, 3, 0.5 + noise(N, 3) * 0.05, 0.5, np.tile(col, (N, 1)))
    # 4 tread plate, 0.5 m: fine grooves along y
    gr = 0.5 + 0.5 * np.cos(xx * 2 * np.pi * 64)
    save(out, 4, 0.35 + 0.3 * gr + noise(N, 6) * 0.03, 0.6 - 0.2 * gr, gr)
    # 5 studs, 0.25 m: 5 x 5 domes
    fx, fy = (xx * 5) % 1 - 0.5, (yy * 5) % 1 - 0.5
    h = np.clip(1 - (np.hypot(fx, fy) - 0.15) / 0.1, 0, 1)
    save(out, 5, 0.4 + 0.25 * h, 0.55 - 0.15 * h, h)
    # 6 broad variation
    save(out, 6, 0.5 + noise(N, 4) * 0.15, 0.5 + noise(N, 12) * 0.15, 0.5 + noise(N, 30) * 0.15)


if __name__ == '__main__':
    main(sys.argv[1])
