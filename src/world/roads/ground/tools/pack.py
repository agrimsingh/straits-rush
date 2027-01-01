"""Pack CC0 scans for the Fullerton stretch ground into two KTX2 texture arrays.

albedo.ktx2  sRGB colour
data.ktx2    r,g = tangent normal xy, b = roughness, a = occlusion
The last layer holds weathering masks instead: albedo r = broad drift, g = stains, b = rain streaks;
data r,g = fine breakup, b = gum spots, a = 1.

usage: pack.py <cacheDir> <outDir> [basisu]
"""
import io, json, os, subprocess, sys, zipfile
from concurrent.futures import ThreadPoolExecutor
from urllib import request
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

CACHE, OUT = sys.argv[1], sys.argv[2]
BASISU = sys.argv[3] if len(sys.argv) > 3 else 'basisu'
HERE = os.path.dirname(os.path.abspath(__file__))
N, D = 1024, 512
rng = np.random.default_rng(7)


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


def img(p, mode='RGB'):
    im = Image.open(p).convert(mode)
    if im.size != (N, N):
        im = im.resize((N, N), Image.LANCZOS)
    return np.asarray(im, np.float32) / 255


lin = lambda c: np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
srgb = lambda c: np.where(c <= 0.0031308, c * 12.92, 1.055 * np.maximum(c, 1e-6) ** (1 / 2.4) - 0.055)
lum = lambda c: c[..., 0] * 0.2126 + c[..., 1] * 0.7152 + c[..., 2] * 0.0722


def blur(a, s):
    s = s if isinstance(s, tuple) else (s, s)
    return gaussian_filter(a, s + ((0,) if a.ndim == 3 else ()), mode='wrap')


def noise(s):
    a = blur(rng.standard_normal((N, N)).astype(np.float32), s)
    return (a - a.mean()) / (a.std() + 1e-9)


def fbm(s=96, o=4):
    a = sum(noise(s / 2 ** i) * 0.55 ** i for i in range(o))
    return a / a.std()


unit = lambda a: np.clip(a * 0.2 + 0.5, 0, 1)


def scan(i):
    d = download(i)
    a = lin(img(d + '/diff.jpg')).astype(np.float32)
    h = img(d + '/disp.jpg', 'L') if os.path.exists(d + '/disp.jpg') else lum(a)
    lo, hi = np.percentile(h, [1, 99])
    h = np.clip((h - lo) / (hi - lo + 1e-6), 0, 1)
    if os.path.exists(d + '/arm.jpg'):
        arm = img(d + '/arm.jpg'); ao, r = arm[..., 0], arm[..., 1]
    else:
        r = img(d + '/rough.jpg', 'L')
        ao = img(d + '/ao.jpg', 'L') if os.path.exists(d + '/ao.jpg') else np.clip(1 + np.minimum(h - blur(h, 10), 0) * 1.5, 0.3, 1)
    return dict(a=a, n=img(d + '/nor.jpg')[..., :2] * 2 - 1, ao=ao, r=r)


def down(a, n):
    f = N // n
    return a if f == 1 else a.reshape((n, f, n, f) + a.shape[2:]).mean((1, 3))


def tile2(m):
    return {k: np.tile(down(v, N // 2), (2, 2) + (1,) * (v.ndim - 2)) for k, v in m.items()}


def grade(m, target, rough, chroma=0.5, contrast=1.0, rvar=1.0, nrm=1.0, keep=0.3):
    low = blur(m['a'], 90); mean = m['a'].reshape(-1, 3).mean(0)
    a = m['a'] / np.maximum(low, 1e-4) * (low * keep + mean * (1 - keep))
    rel = a / mean; l = (lum(a) / lum(mean))[..., None]
    rel = np.maximum(1 + ((l + (rel - l) * chroma) - 1) * contrast, 0.05)
    m['a'] = np.clip(rel * np.array(target, np.float32), 0.004, 0.95)
    m['r'] = np.clip(rough + (m['r'] - m['r'].mean()) * rvar, 0.12, 1)
    m['n'] = m['n'] * nrm
    return m


IDS = ['Granite001A', 'Granite002A', 'Granite007A', 'grey_plaster', 'Grass004', 'wood_chips', 'gravel_floor_02', 'Leaking001', 'dirty_concrete']
with ThreadPoolExecutor(8) as ex:
    list(ex.map(download, IDS))

layers = [
    ('buff', 1.2, grade(tile2(scan('Granite001A')), (0.27, 0.215, 0.155), 0.6, chroma=0.5, contrast=1.0, nrm=1.2)),
    ('grey', 1.2, grade(tile2(scan('Granite002A')), (0.22, 0.218, 0.212), 0.58, chroma=0.3, contrast=0.8, nrm=1.2)),
    ('ashlar', 1.6, grade(tile2(scan('Granite007A')), (0.24, 0.228, 0.205), 0.78, chroma=0.25, contrast=0.6, nrm=1.6, keep=0.5)),
    ('render', 1.5, grade(scan('grey_plaster'), (0.36, 0.35, 0.325), 0.82, chroma=0.2, contrast=0.45, nrm=0.6, keep=0.4)),
    ('lawn', 1.6, grade(scan('Grass004'), (0.07, 0.12, 0.03), 0.92, chroma=0.8, contrast=1.25, rvar=0.5, nrm=1.3)),
    ('mulch', 2.0, grade(scan('wood_chips'), (0.085, 0.055, 0.035), 0.95, chroma=0.8, contrast=1.3, rvar=0.5, nrm=1.4)),
    ('gravel', 2.0, grade(scan('gravel_floor_02'), (0.2, 0.185, 0.16), 0.95, chroma=0.6, contrast=1.3, nrm=1.4)),
]

# weathering masks
leak = img(download('Leaking001') + '/op.jpg', 'L')
# make the streak scan tile vertically by cross-fading a shifted copy
w = np.abs(np.linspace(-1, 1, N, dtype=np.float32))[:, None]
streak = leak * (1 - w) + np.roll(leak, N // 2, 0) * w
streak = streak / (streak.mean(1, keepdims=True) + 0.05)
streak = np.clip(0.5 + (streak - 1) * 0.6, 0, 1)
dc = lum(scan('dirty_concrete')['a']); dc = (dc - blur(dc, 120)) / (dc.std() + 1e-6)
stain = np.clip(0.5 - dc * 0.18 + fbm(60) * 0.12, 0, 1)
yy, xx = np.mgrid[0:N, 0:N].astype(np.float32)
gum = np.zeros((N, N), np.float32)
for _ in range(70):
    cx, cy, r = rng.uniform(0, N), rng.uniform(0, N), rng.uniform(2.5, 5)
    dx = (xx - cx + N / 2) % N - N / 2; dy = (yy - cy + N / 2) % N - N / 2
    gum = np.maximum(gum, np.clip((r - np.hypot(dx, dy)) / 1.5, 0, 1) * rng.uniform(0.5, 1))
masks = np.stack([unit(fbm(110)), stain, streak], -1)
masks2 = np.stack([unit(fbm(24)), unit(fbm(40)), gum, np.ones((N, N), np.float32)], -1)

work = CACHE + '/_ground'; os.makedirs(work, exist_ok=True); os.makedirs(OUT, exist_ok=True)


def save(a, p):
    Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)).save(p, compress_level=1)
    return p


A, B, meta = [], [], []
for i, (name, metres, m) in enumerate(layers):
    A.append(save(srgb(m['a']), f'{work}/{i}_{name}_a.png'))
    n = down(m['n'], D)
    B.append(save(np.stack([n[..., 0] * 0.5 + 0.5, n[..., 1] * 0.5 + 0.5, down(m['r'], D), down(np.clip(m['ao'], 0, 1), D)], -1), f'{work}/{i}_{name}_d.png'))
    meta.append((name, metres, m['a'].reshape(-1, 3).mean(0), float(m['r'].mean())))
A.append(save(srgb(masks), f'{work}/9_masks_a.png'))
B.append(save(down(masks2, D), f'{work}/9_masks_d.png'))

common = [BASISU, '-ktx2', '-tex_array', '-mipmap', '-y_flip']


def enc(args, files, out):
    r = subprocess.run(common + args + ['-output_file', f'{OUT}/{out}'] + files, capture_output=True, text=True)
    if r.returncode:
        print(r.stdout[-3000:], r.stderr); sys.exit(1)
    print(out, os.path.getsize(f'{OUT}/{out}'))


enc(['-no_alpha', '-mip_srgb', '-q', os.environ.get('QA', '160')], A, 'albedo.ktx2')
enc(['-linear', '-mip_linear', '-q', os.environ.get('QD', '200')], B, 'data.ktx2')

with open(os.path.join(HERE, '..', 'scans.ts'), 'w') as f:
    f.write('// Generated by tools/pack.py. Order matches the layers of the Fullerton texture arrays.\n')
    f.write('export interface Scan { metres: number; albedo: [number, number, number]; rough: number }\nexport const SCANS = {\n')
    for name, me, a, r in meta:
        f.write(f'  {name}: {{ metres: {me}, albedo: [{a[0]:.4f}, {a[1]:.4f}, {a[2]:.4f}], rough: {r:.3f} }},\n')
    f.write('} satisfies Record<string, Scan>;\n')
    f.write('/** CC0 scans used by the packed arrays. */\nexport const SCAN_SOURCES = ' + json.dumps(IDS) + ';\n')
