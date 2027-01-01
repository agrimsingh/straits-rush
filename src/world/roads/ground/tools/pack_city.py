"""Pack CC0 scans into the citywide ground detail array (detail.ktx2).

Layers follow DL in ../detail.ts. Each texel: r brightness (0.5 neutral), g/b normal xy, a micro height.
Layer 0 holds four weathering masks and layer 11 rain streaks.

usage: pack_city.py <cacheDir> <outDir> [basisu]
"""
import io, json, os, subprocess, sys, zipfile
from concurrent.futures import ThreadPoolExecutor
from urllib import request
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

CACHE, OUT = sys.argv[1], sys.argv[2]
BASISU = sys.argv[3] if len(sys.argv) > 3 else 'basisu'
N = 512
rng = np.random.default_rng(11)


def fetch(u):
    return request.urlopen(request.Request(u, headers={'User-Agent': 'roads-ground/1.0'}), timeout=120).read()


def download(i):
    d = f'{CACHE}/{i}'
    if os.path.exists(d + '/ok'):
        return d
    os.makedirs(d, exist_ok=True)
    if i[0].isupper():
        z = zipfile.ZipFile(io.BytesIO(fetch(f'https://ambientcg.com/get?file={i}_1K-JPG.zip')))
        for k, v in {'Color': 'diff', 'NormalGL': 'nor', 'Roughness': 'rough', 'AmbientOcclusion': 'ao', 'Displacement': 'disp', 'Opacity': 'op'}.items():
            for n in z.namelist():
                if n.endswith(f'_{k}.jpg'):
                    open(f'{d}/{v}.jpg', 'wb').write(z.read(n))
    else:
        f = json.loads(fetch(f'https://api.polyhaven.com/files/{i}'))
        for k, v in {'Diffuse': 'diff', 'nor_gl': 'nor', 'arm': 'arm', 'Displacement': 'disp'}.items():
            if k in f:
                e = f[k]['1k']
                open(f'{d}/{v}.jpg', 'wb').write(fetch((e.get('jpg') or e['png'])['url']))
    open(d + '/ok', 'w').write('1')
    return d


def img(p, mode='RGB', n=N):
    return np.asarray(Image.open(p).convert(mode).resize((n, n), Image.LANCZOS), np.float32) / 255


def blur(a, s):
    return gaussian_filter(a, s if isinstance(s, tuple) else (s, s), mode='wrap')


def std(a):
    return (a - a.mean()) / (a.std() + 1e-6)


def fbm(s, o=4):
    a = sum(std(blur(rng.standard_normal((N, N)).astype(np.float32), s / 2 ** i)) * 0.55 ** i for i in range(o))
    return std(a)


def lum(i, n=N):
    c = img(download(i) + '/diff.jpg', 'RGB', n)
    c = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
    return c @ np.array([0.2126, 0.7152, 0.0722], np.float32)


def scan(i, reps=1, rot=False, keep=0.35):
    d, n = download(i), N // reps
    l = lum(i, n)
    nr = img(d + '/nor.jpg', 'RGB', n)[..., :2] * 2 - 1
    h = img(d + '/disp.jpg', 'L', n) if os.path.exists(d + '/disp.jpg') else l.copy()
    if rot:
        l, h = np.rot90(l), np.rot90(h)
        nr = np.rot90(nr)[..., ::-1] * np.array([-1, 1], np.float32)
    if reps > 1:
        l, h, nr = np.tile(l, (reps, reps)), np.tile(h, (reps, reps)), np.tile(nr, (reps, reps, 1))
    lo = blur(l, N / 10)
    l = l - lo * (1 - keep)
    return [l, nr[..., 0].copy(), nr[..., 1].copy(), h]


yy, xx = (np.mgrid[0:N, 0:N].astype(np.float32) + 0.5) / N


def coursed(m, rows, cols, joint, vary, shift=0.5, jit=0.0):
    """Lay a scan into separate blocks with recessed joints."""
    l, nx, ny, h = m
    r = np.floor(yy * rows).astype(int)
    off = (np.arange(rows) * shift + (rng.random(rows) - 0.5) * jit) / cols
    fx = ((xx + off[r]) % 1) * cols
    c = np.floor(fx).astype(int) % cols
    u, v = fx % 1, (yy * rows) % 1
    e = np.minimum(np.minimum(u, 1 - u) / cols, np.minimum(v, 1 - v) / rows)
    face = np.clip((e - joint * 0.5) / (joint * 1.5), 0, 1)
    ids = rng.random((rows, cols)).astype(np.float32)[r, c]
    # shift the scan per block
    sx = ((rng.random((rows, cols)) * N).astype(int))[r, c]; sy = ((rng.random((rows, cols)) * N).astype(int))[r, c]
    I = ((yy * N).astype(int) + sy) % N; J = ((xx * N).astype(int) + sx) % N
    L = (1 + std(l)[I, J] * 0.12) * (1 + (ids - 0.5) * vary) * (0.5 + 0.5 * face)
    H = face * (0.75 + ids * 0.15) + std(h)[I, J] * 0.06
    gy, gx = np.gradient(blur(face, 1.2))
    return [L, std(nx)[I, J] * 0.05 - gx * 1.2, std(ny)[I, J] * 0.05 + gy * 1.2, H]


def layer(m, sd, nsd, hm, hsd):
    l, nx, ny, h = m
    a = 0.5 + std(l) * sd
    k = nsd / (np.sqrt((nx.var() + ny.var()) / 2) + 1e-6)
    return np.stack([a, 0.5 + nx * k, 0.5 + ny * k, hm + std(h) * hsd], -1)


IDS = ['Grass004', 'Granite002A', 'Granite005A', 'concrete_floor_worn_001', 'Granite007A', 'gray_rocks', 'rough_wood', 'granular_concrete', 'forest_ground_06', 'concrete_wall_006', 'Leaking001', 'dirty_concrete', 'wood_chips']
with ThreadPoolExecutor(8) as ex:
    list(ex.map(download, IDS))

dc = std(lum('dirty_concrete'))
noise = np.stack([0.52 + fbm(60) * 0.22, 0.5 + std(fbm(32) + dc * 0.5) * 0.26, 0.5 + fbm(16, 3) * 0.26, 0.47 + std(fbm(44) - dc * 0.6) * 0.24], -1)

leak = img(download('Leaking001') + '/op.jpg', 'L')
w = np.abs(np.linspace(-1, 1, N, dtype=np.float32))[:, None]
st = leak * (1 - w) + np.roll(leak, N // 2, 0) * w
st = std(st - st.mean(1, keepdims=True))
streak = np.stack([0.5 - std(st + std(blur(rng.standard_normal((N, N)).astype(np.float32), (60, 8)))) * 0.09, np.full((N, N), 0.5), np.full((N, N), 0.5), 0.5 + fbm(50) * 0.26], -1)

L = [
    noise,
    layer(scan('Grass004'), 0.12, 0.16, 0.45, 0.18),
    layer(scan('Granite007A', keep=0.5), 0.09, 0.12, 0.6, 0.12),  # rough-dressed block face
    layer(scan('Granite005A', 2), 0.08, 0.08, 0.6, 0.1),  # small paver face
    layer(scan('concrete_floor_worn_001', keep=0.6), 0.06, 0.06, 0.7, 0.08),
    layer(coursed(scan('Granite007A', 2), 8, 4, 0.005, 0.4, jit=0.3), 0.11, 0.15, 0.67, 0.16),
    layer(scan('gray_rocks', 2), 0.14, 0.2, 0.53, 0.18),
    layer(scan('rough_wood', rot=True), 0.06, 0.1, 0.5, 0.12),
    layer(scan('granular_concrete', 2), 0.1, 0.11, 0.5, 0.15),
    layer(scan('forest_ground_06'), 0.13, 0.13, 0.5, 0.14),
    layer(coursed(scan('concrete_wall_006', 2, keep=0.6), 4, 2, 0.003, 0.1, shift=0), 0.07, 0.06, 0.75, 0.09),
    streak,
    layer(scan('Granite002A'), 0.075, 0.07, 0.55, 0.1),
    layer(scan('wood_chips'), 0.14, 0.18, 0.6, 0.2),
]

work = CACHE + '/_city'; os.makedirs(work, exist_ok=True); os.makedirs(OUT, exist_ok=True)
files = []
for i, a in enumerate(L):
    p = f'{work}/{i:02d}.png'
    Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8), 'RGBA').save(p, compress_level=1)
    files.append(p)
out = f'{OUT}/detail.ktx2'
r = subprocess.run([BASISU, '-ktx2', '-tex_array', '-mipmap', '-y_flip', '-linear', '-mip_linear', '-q', os.environ.get('Q', '180'), '-output_file', out] + files, capture_output=True, text=True)
if r.returncode:
    print(r.stdout[-3000:], r.stderr); sys.exit(1)
print(out, os.path.getsize(out))
