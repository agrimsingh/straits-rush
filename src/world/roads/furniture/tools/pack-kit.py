"""Pack CC0 Poly Haven scans for the Fullerton prop kit into two 2x2 atlases.

usage: pack-kit.py <dir with <id>_{Diffuse,nor_gl,Rough}.jpg> <outDir>
Writes kit-detail.raw (RGBA: luminance detail in R, wear in G, macro in B, centred on 0.5)
and kit-normal.raw (RGBA: normal xy, roughness variation in B). Each 512 cell holds 448 px
of tileable content inside a 32 px wrapped gutter. Encode both with encode-kit.mjs.
"""
import sys
import numpy as np
from PIL import Image

SRC, OUT = sys.argv[1], sys.argv[2]
IDS = ['green_metal_rust', 'metal_plate_02', 'concrete_floor_worn_001', 'rusty_metal_02']
GAIN = [2.2, 1.6, 1.8, 1.0]
N, G = 512, 32
T = N - 2 * G

def load(n, k):
    return np.asarray(Image.open(f'{SRC}/{n}_{k}.jpg').convert('RGB').resize((T, T), Image.LANCZOS)).astype(float) / 255

def blur(a, r):
    f = np.fft.fftfreq(T)
    k = np.exp(-2 * (np.pi * r) ** 2 * (f[:, None] ** 2 + f[None, :] ** 2))
    return np.real(np.fft.ifft2(np.fft.fft2(a) * k))

def norm(a, s=0.16):
    return np.clip(0.5 + (a - a.mean()) / (a.std() + 1e-6) * s, 0, 1)

A = np.full((2 * N, 2 * N, 4), 255, np.uint8); B = A.copy()
for i, (n, g) in enumerate(zip(IDS, GAIN)):
    d, nm, r = load(n, 'Diffuse'), load(n, 'nor_gl'), load(n, 'Rough')
    lum = d.mean(2)
    det = np.clip(0.5 * (1 + (lum / lum.mean() - 1) * g), 0, 1)
    # rust and grime show as warm departures from the base colour
    warm = d[..., 0] - d[..., 2]
    wear = norm(warm + (lum.mean() - lum) * 0.5, 0.2)
    macro = norm(blur(lum, 18), 0.2)
    y, x = (i // 2) * N, (i % 2) * N
    pad = lambda a: (np.pad(a, ((G, G), (G, G), (0, 0)), mode='wrap') * 255).astype(np.uint8)
    A[y:y + N, x:x + N, :3] = pad(np.dstack([det, wear, macro]))
    B[y:y + N, x:x + N, :3] = pad(np.dstack([nm[..., 0], nm[..., 1], norm(r[..., 0], 0.15)]))
A.tofile(f'{OUT}/kit-detail.raw'); B.tofile(f'{OUT}/kit-normal.raw')
