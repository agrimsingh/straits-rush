"""Pack the surfaces of the `fixtures` trial.
usage: pack.py SCANS GEN OUT
SCANS holds Poly Haven maps <id>_<diff|nor|arm>_<res>.jpg; GEN holds the generated sheets fx_boards_a.jpg and fx_boards_b.jpg.
Needs numpy, pillow and scipy."""
import json, os, sys
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, median_filter

SCANS, GEN, OUT = sys.argv[1:4]
os.makedirs(OUT, exist_ok=True)
lum = lambda a: a @ np.array([0.2126, 0.7152, 0.0722], np.float32)

def load(p, size=None, box=None):
    im = Image.open(p).convert('RGB')
    if box:
        W, H = im.size; im = im.crop((round(box[0] * W), round(box[1] * H), round(box[2] * W), round(box[3] * H)))
    if size: im = im.resize(size, Image.LANCZOS)
    return np.asarray(im, np.float32) / 255

def save(a, n, q=90):
    Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)).save(f'{OUT}/{n}.webp', quality=q, method=4)

def scan(n, m, size):
    for res in ('2k', '1k'):
        p = f'{SCANS}/{n}_{m}_{res}.jpg'
        if os.path.exists(p): return load(p, (size, size))
    raise FileNotFoundError(n)

def neutral(a, chroma, contrast):
    """Tintable scan around a mean of 0.6."""
    l = lum(a)[..., None]
    c = (a / a.mean((0, 1))) * chroma + (l / l.mean()) * (1 - chroma)
    return np.clip(0.6 * (1 + (c - 1) * contrast), 0, 1)

def periodic(n, sx, sy, seed):
    """Seamless band-limited noise in 0..1."""
    r = np.random.default_rng(seed).standard_normal((n, n)).astype(np.float32)
    v = gaussian_filter(r, (sy, sx), mode='wrap')
    return np.clip(0.5 + v / v.std() * 0.2, 0, 1)

def highpass(a, sigma):
    """Drop broad stains and keep the fine grain."""
    return a - gaussian_filter(a, (sigma, sigma, 0), mode='wrap')

T = 1024
# Order must match T in src/world/lookdev/trials/fixtures/light.ts.
tiles = [('asphalt_04', 0.0, 1.0), ('concrete_wall_006', 0.1, 0.6), ('leafy_grass', 0.5, 1.2), ('concrete_floor_worn_001', 0.2, 1.2)]
A, B = [], []
for n, ch, k in tiles:
    a = neutral(scan(n, 'diff', T), ch, k)
    if n == 'asphalt_04':
        g = highpass(a, 12)[..., 0]
        a = np.repeat(np.clip(0.6 + g / g.std() * 0.09, 0, 1)[..., None], 3, 2)
    A.append(a)
    nor, arm = scan(n, 'nor', T), scan(n, 'arm', T)
    B.append(np.dstack([nor[..., 0], nor[..., 1], arm[..., 1] - arm[..., 1].mean() + 0.5]))
# Layer 4: r broad tone, g aggregate, b faint streaks along the road.
A.append(np.dstack([periodic(T, 50, 70, 1), periodic(T, 2.2, 2.2, 2), periodic(T, 6, 120, 3)]))
B.append(np.full((T, T, 3), 0.5, np.float32))
save(np.vstack(A), 'tiles'); save(np.vstack(B), 'tiles-n')

# Boards at 5:1, the shape of a barrier panel. Each logo keeps its proportions and its ground is extended sideways.
S, H8, BW, BH = 2048, 1024, 1000, 200
atlas = np.zeros((H8, S, 3), np.float32); atlas[...] = 0.1
rects = {}
for i in range(8):
    r = i % 4
    src = load(f'{GEN}/fx_boards_{"ab"[i // 4]}.jpg', (BW, 240), (0.008, r / 4 + 0.008, 0.992, (r + 1) / 4 - 0.008))[14:-14, 14:-14]
    w = round(src.shape[1] * BH / src.shape[0])
    a = np.asarray(Image.fromarray((src * 255).astype(np.uint8)).resize((w, BH), Image.LANCZOS), np.float32) / 255
    l = (BW - w) // 2
    edge = lambda c: median_filter(np.median(c, 1), (15, 1), mode='nearest')[:, None]
    left, right = edge(a[:, :8]), edge(a[:, -8:])
    fade = np.clip(np.arange(24) / 24, 0, 1)[None, :, None]
    a = a.copy(); a[:, :24] = left + (a[:, :24] - left) * fade; a[:, -24:] = right + (a[:, -24:] - right) * fade[:, ::-1]
    a = np.concatenate([np.repeat(left, l, 1), a, np.repeat(right, BW - w - l, 1)], 1)
    x, y, p = 8 + (i // 4) * 1016, 8 + r * 252, 4
    atlas[y - p:y + BH + p, x - p:x + BW + p] = np.pad(a, ((p, p), (p, p), (0, 0)), mode='edge')
    rects.setdefault('board', []).append([round((x + 1) / S, 5), round(1 - (y + BH - 1) / H8, 5), round((x + BW - 1) / S, 5), round(1 - (y + 1) / H8, 5)])
save(atlas, 'atlas', 92)
json.dump(rects, open(f'{OUT}/atlas.json', 'w'))
