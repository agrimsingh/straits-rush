#!/usr/bin/env python3
"""Offline packer for the road decal array.

Composes CC0 scans (ambientCG, Poly Haven) into one KTX2 texture array <out>/decals.ktx2
and writes ../decals.ts with the layer order.

Each layer is RGBA. Layers marked solid hold sRGB albedo and coverage; the others hold a
multiplier of the surface beneath (stored halved, sRGB encoded) and coverage.
Image +x is across the road and image +y runs along it.

usage: decals.py <cacheDir> <outDir> [path/to/basisu]
"""
import io, json, os, subprocess, sys, zipfile
from concurrent.futures import ThreadPoolExecutor
from urllib import request

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd
from scipy.spatial import cKDTree

CACHE, OUT = sys.argv[1], sys.argv[2]
BASISU = sys.argv[3] if len(sys.argv) > 3 else 'basisu'
N = 512
rng = np.random.default_rng(23)
HERE = os.path.dirname(os.path.abspath(__file__))

ACG = ['ManholeCover002', 'ManholeCover003', 'ManholeCover008', 'ManholeCover011', 'AsphaltDamage001', 'AsphaltDamageSet001',
       'TireTracks001', 'Leaking001', 'Leaking005', 'LeafSet011', 'LeafSet015', 'LeafSet022', 'ChewingGum001']
PH = ['asphalt_02', 'asphalt_floor', 'farm_soil', 'concrete_floor_worn_001']


def fetch(u):
    return request.urlopen(request.Request(u, headers={'User-Agent': 'roads-materials/1.0'}), timeout=120).read()


def download(i):
    d = f'{CACHE}/{i}'
    if os.path.exists(d + '/ok'):
        return
    os.makedirs(d, exist_ok=True)
    if i[0].isupper():
        z = zipfile.ZipFile(io.BytesIO(fetch(f'https://ambientcg.com/get?file={i}_1K-JPG.zip')))
        for n in z.namelist():
            if n.endswith('.jpg'):
                open(f"{d}/{n.rsplit('_', 1)[1]}", 'wb').write(z.read(n))
    else:
        f = json.loads(fetch(f'https://api.polyhaven.com/files/{i}'))
        for k, v in {'Diffuse': 'Color', 'Displacement': 'Displacement'}.items():
            e = f[k]['1k']
            open(f'{d}/{v}.jpg', 'wb').write(fetch((e.get('jpg') or e['png'])['url']))
    open(d + '/ok', 'w').write('1')


with ThreadPoolExecutor(8) as ex:
    list(ex.map(download, ACG + PH))

lin = lambda c: np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4).astype(np.float32)
srgb = lambda c: np.where(c <= 0.0031308, c * 12.92, 1.055 * np.maximum(c, 1e-6) ** (1 / 2.4) - 0.055)
lum = lambda c: c[..., 0] * 0.2126 + c[..., 1] * 0.7152 + c[..., 2] * 0.0722
ss = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1)).astype(np.float32)


def rs(a, w=N, h=N):
    if a.ndim == 3:
        return np.stack([rs(a[..., c], w, h) for c in range(a.shape[2])], -1)
    return np.asarray(Image.fromarray(a.astype(np.float32)).resize((w, h), Image.LANCZOS), np.float32)


def load(i, k='Color', n=N):
    im = Image.open(f'{CACHE}/{i}/{k}.jpg').convert('RGB' if k in ('Color', 'NormalGL') else 'L')
    if n and im.size != (n, n):
        im = im.resize((n, n), Image.LANCZOS)
    a = np.asarray(im, np.float32) / 255
    return lin(a) if k == 'Color' else a


def rel(i, n=N):
    l = lum(load(i, n=n)); return l / l.mean()


def blur(a, s):
    return nd.gaussian_filter(a, s, mode='wrap')


def noise(s):
    a = blur(rng.standard_normal((N, N)).astype(np.float32), s)
    return (a - a.mean()) / a.std()


def fbm(s=48, o=5):
    a = sum(noise(s / 2 ** i) * 0.6 ** i for i in range(o))
    return a / a.std()


YY, XX = (np.mgrid[0:N, 0:N].astype(np.float32) + 0.5) / N * 2 - 1
EDGE = ss(0.98, 0.86, np.maximum(abs(XX), abs(YY)))
GRAIN = rel('asphalt_floor')
SOIL = rel('farm_soil')
CONC = rel('concrete_floor_worn_001')
CONC = 1 + (CONC - 1) * 2.5

layers = []


def grey(f, tint=(1, 1, 1)):
    return f[..., None] * np.array(tint, np.float32)


def add(name, rgb, a, solid=False, tile=False):
    a = np.clip(a if tile else a * ss(1.0, 0.97, np.maximum(abs(XX), abs(YY))), 0, 1).astype(np.float32)
    layers.append((name, rgb.astype(np.float32), a, solid))


def mul(name, f, a, tint=(1, 1, 1), tile=False):
    add(name, grey(f, tint) if f.ndim == 2 else f, a, False, tile)


# --- covers -------------------------------------------------------------------------------
def cover(name, i, mean, chroma=0.35, size=0.8, surround=0.065):
    """Scanned cover bedded in the surface, with relief baked in. surround=None leaves out the square reinstatement."""
    c, o, n = load(i, n=0), load(i, 'Opacity', 0), load(i, 'NormalGL', 0) * 2 - 1
    ys, xs = np.where(o > 0.5)
    sl = (slice(ys.min(), ys.max() + 1), slice(xs.min(), xs.max() + 1))
    k = int(N * size)
    c, o, n = rs(c[sl], k, k), np.clip(rs(o[sl], k, k), 0, 1), rs(n[sl], k, k)
    l = lum(c); m = l[o > 0.5].mean()
    c = (l[..., None] + (c - l[..., None]) * chroma) * (mean / m)
    shade = np.clip(1 + (n[..., 0] * 0.6 + n[..., 1] * 0.8) * 1.6, 0.3, 2.2)
    c = c * shade[..., None]
    # reinstatement
    d = np.maximum(abs(XX), abs(YY)) + noise(6) * 0.006
    sur = ss(0.95, 0.935, d)
    base = grey((surround or 0.09) * GRAIN * ((1 - 0.6 * np.exp(-((d - 0.93) / 0.012) ** 2)) if surround else 1))
    p = (N - k) // 2
    C = np.zeros((N, N, 3), np.float32); O = np.zeros((N, N), np.float32)
    C[p:p + k, p:p + k] = c; O[p:p + k, p:p + k] = o
    gap = np.clip(nd.gaussian_filter(O, 2.5) * 1.6, 0, 1)
    base = base * (1 - 0.8 * gap)[..., None]
    if not surround:
        # only a thin joint and a faint, worn collar around the frame
        collar = np.clip(nd.gaussian_filter(O, 14) * 1.8 + (GRAIN - 1) * 0.3, 0, 1) * 0.55
        base = grey(0.075 * GRAIN) * (1 - 0.5 * gap)[..., None]
        sur = np.maximum(np.maximum(O, gap * 0.8), collar)
    add(name, base * (1 - O[..., None]) + C * O[..., None], sur, True)


cover('manhole', 'ManholeCover003', 0.08, size=0.72, surround=None)
cover('manhole2', 'ManholeCover008', 0.078, chroma=0.1, size=0.72, surround=None)
cover('hatch', 'ManholeCover002', 0.085, chroma=0.2, size=0.74, surround=None)
cover('utility', 'ManholeCover011', 0.2, chroma=0.3, size=0.9, surround=0.16)

# --- repairs and damage -------------------------------------------------------------------
c, o = rel('AsphaltDamage001'), load('AsphaltDamage001', 'Opacity')
o = nd.gaussian_filter(o, 1.5)
mul('ravel', np.clip(0.95 + (c - 1) * 1.8, 0.35, 1.7), o * EDGE * 0.9, (1.02, 1.0, 0.97))

c, o = rel('AsphaltDamageSet001', 1024), load('AsphaltDamageSet001', 'Opacity', 1024)
c, o = c[0:256].T, o[0:256].T  # turn the strip to run along the road
c, o = rs(c, N // 2, N), np.clip(rs(o, N // 2, N), 0, 1)
C = np.ones((N, N), np.float32); O = np.zeros((N, N), np.float32)
C[:, N // 4:3 * N // 4] = c; O[:, N // 4:3 * N // 4] = o
mul('strip', np.clip(1.15 + (C - 1) * 1.6, 0.4, 1.8), O * EDGE, (1.03, 1.0, 0.96))

# tileable fill for cut repairs: fresh, even binder
mul('fill', np.clip(1 + (rel('asphalt_floor') - 1) * 0.35 + fbm(60) * 0.06, 0.6, 1.4), np.ones((N, N)), tile=True)


# --- cracks -------------------------------------------------------------------------------
def crack_path(x0, y0, ang, length, wobble, width, draw, S=4):
    x, y, t = x0, y0, 0.0
    while t < length:
        step = 6
        ang += rng.normal(0, wobble)
        nx, ny = x + np.cos(ang) * step, y + np.sin(ang) * step
        taper = 1 - t / length * 0.7
        w = max(1, width * taper * (0.7 + 0.6 * rng.random()))
        draw.line([(x * S, y * S), (nx * S, ny * S)], fill=255, width=int(w * S))
        draw.ellipse([nx * S - w * S / 2, ny * S - w * S / 2, nx * S + w * S / 2, ny * S + w * S / 2], fill=255)
        x, y, t = nx, ny, t + step


def drawn(fn, S=4):
    im = Image.new('L', (N * S, N * S), 0)
    fn(ImageDraw.Draw(im))
    return np.asarray(im.resize((N, N), Image.BOX), np.float32) / 255


def walk(x0, width, wobble, length=470):
    """A crack that wanders but keeps its heading."""
    def fn(draw, S=4):
        x, v = x0, 0.0
        y = (N - length) / 2
        branches = set(rng.integers(10, 60, 3).tolist())
        for i in range(int(length / 6)):
            v = v * 0.8 + rng.normal(0, wobble) - (x - x0) * 0.02
            nx, ny = x + v, y + 6
            taper = min(1, i / 8 + 0.15, (length / 6 - i) / 8 + 0.1)
            w = max(0.8, width * taper * rng.uniform(0.6, 1.4))
            draw.line([(x * S, y * S), (nx * S, ny * S)], fill=255, width=max(1, int(w * S)))
            draw.ellipse([(nx - w / 2) * S, (ny - w / 2) * S, (nx + w / 2) * S, (ny + w / 2) * S], fill=255)
            if i in branches and width < 8:
                crack_path(nx, ny, np.pi / 2 + rng.choice([-1, 1]) * rng.uniform(0.5, 1.1), rng.uniform(40, 100), 0.25, width * 0.7, draw)
            x, y = nx, ny
    return drawn(fn)


def crack_layer(name, m, dark=0.25):
    halo = np.clip(nd.gaussian_filter(m, 5) * 3, 0, 1)
    f = (1 - 0.3 * halo * np.clip(GRAIN, 0.5, 1.5)) * (1 - m) + dark * m
    mul(name, f, np.clip(np.maximum(m, halo * 1.5), 0, 1) * EDGE)


# real crack lifted from a scan
src = lum(load('asphalt_02', n=1024))
band = src[:, 20:236]
bg = nd.median_filter(band, 25)
real = ss(0.6, 0.35, band / bg)
real = real * np.exp(-((np.arange(216) - 106) / 40.0) ** 4)[None, :]
real = nd.gaussian_filter(real, 0.8)
M = np.zeros((N, N), np.float32)
M[:, 148:364] = rs(real, 216, N)
M = np.clip(M * 1.8, 0, 1) * ss(0.95, 0.7, abs(YY))
crack_layer('crack', M)
crack_layer('crack2', walk(256, 6, 1.6))
# sealed crack: a wandering band of bitumen
m = walk(256, 13, 2.2)
mul('sealed', (0.3 + 0.08 * GRAIN) * np.ones((N, N)), m * 0.9 * EDGE)


# fatigue cracking in a wheel path: a net of small cells
wx, wy = XX + noise(12) * 0.02, YY + noise(12) * 0.02
dist2, _ = cKDTree(rng.uniform(-1.2, 1.2, (260, 2))).query(np.stack([wx.ravel() * 1.3, wy.ravel()], -1), k=2)
gapd = (dist2[:, 1] - dist2[:, 0]).reshape(N, N).astype(np.float32)
m = ss(0.016, 0.006, gapd) * ss(0.9, 0.5, np.hypot(XX / 0.6, YY / 0.95) + fbm(30) * 0.2) * ss(-1.2, 0.2, noise(25))
crack_layer('fatigue', m.astype(np.float32), 0.35)

# --- oil ----------------------------------------------------------------------------------
r = np.hypot(XX / 0.75, YY / 0.9) + fbm(50) * 0.22
core = ss(0.75, 0.25, r)
rim = np.exp(-((r - 0.72) / 0.07) ** 2) * 0.5
drops = ss(2.2, 2.8, noise(5)) * ss(1.1, 0.6, r)
a = np.clip(np.maximum(core, np.maximum(rim, drops)), 0, 1) * EDGE
mul('oil', np.clip(0.42 + 0.12 * GRAIN + 0.1 * fbm(20), 0.3, 0.8), a * 0.9, (1.0, 0.98, 0.95))

acc = np.zeros((N, N), np.float32)
for _ in range(70):
    cx, cy = rng.normal(0, 0.22), rng.uniform(-0.8, 0.8)
    rad = 0.02 + rng.random() ** 3 * 0.16
    acc = np.maximum(acc, ss(1.0, 0.5, np.hypot((XX - cx) / rad, (YY - cy) / (rad * 1.4))) * rng.uniform(0.5, 1))
acc = np.maximum(acc, ss(0.5, 0.0, abs(XX) + fbm(40) * 0.12) * 0.45)
mul('drips', 0.45 + 0.1 * GRAIN, acc * ss(0.95, 0.6, abs(YY)) * EDGE)

# --- tyre marks ---------------------------------------------------------------------------
tread = load('TireTracks001', 'Displacement', 1024).T  # tread now runs along y
tread = (tread - tread.min()) / (tread.max() - tread.min())


def tyre(cx, w, bend, phase):
    x = XX - cx - bend * (YY ** 2 - 0.3) - 0.02 * np.sin(YY * 4 + phase)
    u = x / w
    inside = ss(1.0, 0.8, abs(u))
    iu = np.clip(((u * 0.5 + 0.5) * 700 + 160).astype(int), 0, 1023)
    iv = ((YY * 0.5 + 0.5) * 3000).astype(int) % 1024
    t = tread[iv, iu]
    return inside * (0.55 + 0.45 * (1 - t))


streak = noise((60, 1.5))
env = ss(-0.95, -0.5, YY) * ss(0.95, 0.75, YY)
a = np.maximum(tyre(-0.55, 0.1, 0.0, 0), tyre(0.55, 0.1, 0.0, 2) * 0.8)
mul('skid', 0.38 + 0.1 * GRAIN, np.clip(a * env * (0.75 + 0.3 * streak), 0, 1))
a = np.maximum(tyre(-0.6, 0.11, 0.35, 1), tyre(0.3, 0.11, 0.35, 3))
mul('skid2', 0.42 + 0.1 * GRAIN, np.clip(a * env * (0.7 + 0.35 * streak), 0, 1))

# tileable rubber laid in a wheel path
s = noise((90, 8)) * 0.6 + noise((40, 3)) * 0.25 + noise(20) * 0.5
mul('rubber', np.clip(1 + s * 0.22 + (GRAIN - 1) * 0.2, 0.55, 1.45), np.ones((N, N)), tile=True)

# --- grime --------------------------------------------------------------------------------
leak = load('Leaking001', 'Opacity', 1024)
leak2 = load('Leaking005', 'Opacity', 1024)
L = np.maximum(leak, leak2)
L = rs(L.T)  # heavy edge at u = 0, running along v
L = np.clip(L / np.percentile(L, 98), 0, 1)
seamw = ss(0.7, 1.0, abs(YY))
L = L * (1 - seamw) + np.roll(L, N // 2, 0) * seamw
u = XX * 0.5 + 0.5
g = ss(0.75, 0.05, u + fbm(40) * 0.18)
g = np.clip(np.maximum(g, L * 0.9) * ss(0.98, 0.8, u), 0, 1)
mul('gutter', np.clip(0.5 + 0.25 * u + (SOIL - 1) * 0.5, 0.3, 1.1), g, (1.04, 0.98, 0.9), tile=True)

r = np.hypot(XX, YY) + fbm(40) * 0.15
mul('contact', np.clip(0.5 + 0.3 * r + (SOIL - 1) * 0.4, 0.35, 1.0), ss(0.95, 0.35, r) * EDGE, (1.03, 0.98, 0.92))

# tileable edge grime for wall feet and the back of kerbs
g = ss(0.9, 0.0, u + fbm(40) * 0.25 + (L - 0.3) * 0.3) * ss(0.98, 0.8, u)
mul('edge', np.clip(0.55 + 0.3 * u + (CONC - 1) * 0.5, 0.4, 1.1), g, (1.03, 0.98, 0.92), tile=True)

gum = load('ChewingGum001', 'Opacity') * ss(0.2, 1.0, noise(30)) * 0.7
stain = ss(0.3, 1.6, fbm(40)) * ss(1.0, 0.4, np.hypot(XX, YY))
mul('stains', np.clip(0.72 + (CONC - 1) * 0.4 - gum * 0.35, 0.3, 1.2), np.clip(np.maximum(stain * 0.8, gum * EDGE), 0, 1), (1.02, 1.0, 0.96))

# --- leaf litter --------------------------------------------------------------------------
leaves = []
for i in ['LeafSet011', 'LeafSet015', 'LeafSet022']:
    c, o = load(i, n=1024), load(i, 'Opacity', 1024)
    lab, n = nd.label(o > 0.5)
    for k, sl in enumerate(nd.find_objects(lab)):
        if (sl[0].stop - sl[0].start) * (sl[1].stop - sl[1].start) < 8000:
            continue
        cc, oo = c[sl], o[sl] * (lab[sl] == k + 1)
        l = lum(cc); l = l / l[oo > 0.5].mean()
        if i == 'LeafSet022':  # turn fresh leaves to dry ochre
            cc = grey(l * 0.17, (1.2, 0.95, 0.55))
        else:
            cc = (l[..., None] * cc[oo > 0.5].mean(0)) * 0.5 + cc * 0.5
            cc = cc / lum(cc[oo > 0.5]).mean() * 0.15
            g0 = lum(cc)[..., None]; cc = (g0 + (cc - g0) * 0.45) * np.array([1.0, 1.0, 0.85], np.float32)
        leaves.append((cc, oo))


def litter(name, count, place, size=(26, 52)):
    C = np.zeros((N, N, 3), np.float32); A = np.zeros((N, N), np.float32)
    for _ in range(count):
        cc, oo = leaves[rng.integers(len(leaves))]
        s = rng.uniform(*size) / max(oo.shape)
        w, h = max(4, int(oo.shape[1] * s)), max(4, int(oo.shape[0] * s))
        im = np.concatenate([rs(cc, w, h) * rng.uniform(0.6, 1.2), np.clip(rs(oo, w, h), 0, 1)[..., None]], -1)
        im = nd.rotate(im, rng.uniform(0, 360), reshape=True, order=1)
        x, y = place()
        x0, y0 = int(x - im.shape[1] / 2), int(y - im.shape[0] / 2)
        if x0 < 4 or y0 < 4 or x0 + im.shape[1] > N - 4 or y0 + im.shape[0] > N - 4:
            continue
        sl = (slice(y0, y0 + im.shape[0]), slice(x0, x0 + im.shape[1]))
        a = np.clip(im[..., 3:], 0, 1)
        C[sl] = C[sl] * (1 - a) + im[..., :3] * a
        A[sl] = A[sl] * (1 - a[..., 0]) + a[..., 0]
    # C is premultiplied; add a soft contact shadow and unpremultiply
    sh = np.clip(nd.gaussian_filter(np.roll(A, (3, 3), (0, 1)), 2) * 0.6, 0, 1)
    T = A + sh * (1 - A)
    col = (C + 0.02 * (sh * (1 - A))[..., None]) / np.maximum(T, 1e-3)[..., None]
    col[T < 0.02] = (0.12, 0.08, 0.05)
    add(name, col, T, True)


litter('leaves', 60, lambda: (N / 2 + rng.normal(0, 90), N / 2 + rng.normal(0, 90)))
litter('leavesEdge', 150, lambda: (30 + rng.exponential(90), rng.uniform(20, N - 20)))

# --- output -------------------------------------------------------------------------------
work = CACHE + '/_out'; os.makedirs(work, exist_ok=True); os.makedirs(OUT, exist_ok=True)
files, sheet = [], Image.new('RGB', (6 * 200, ((len(layers) + 5) // 6) * 200))
for i, (name, rgb, a, solid) in enumerate(layers):
    enc = srgb(np.clip(rgb if solid else rgb * 0.5, 0, 1))
    p = f'{work}/{i:02}_{name}.png'
    Image.fromarray((np.clip(np.concatenate([enc, a[..., None]], -1), 0, 1) * 255 + 0.5).astype(np.uint8), 'RGBA').save(p)
    files.append(p)
    f = np.clip(rgb / 0.1, 0, 2) if solid else rgb
    prev = 0.12 * (1 + (f - 1) * a[..., None])
    im = Image.fromarray((np.clip(srgb(prev), 0, 1) * 255).astype(np.uint8)).resize((200, 200))
    ImageDraw.Draw(im).text((4, 4), name, fill='yellow')
    sheet.paste(im, (i % 6 * 200, i // 6 * 200))
sheet.save(f'{work}/sheet.jpg')

if os.environ.get('NOENC') is None:
    r = subprocess.run([BASISU, '-ktx2', '-tex_array', '-mipmap', '-mip_srgb', '-force_alpha', '-q', '200', '-output_file', f'{OUT}/decals.ktx2'] + files, capture_output=True, text=True)
    if r.returncode:
        print(r.stdout[-3000:], r.stderr); sys.exit(1)
    print('decals.ktx2', os.path.getsize(f'{OUT}/decals.ktx2'))

with open(os.path.join(HERE, '..', 'decals.ts'), 'w') as f:
    f.write('// Generated by tools/decals.py. Layer order of roads/wear/decals.ktx2.\n')
    f.write('export const D = { ' + ', '.join(f'{l[0]}: {i}' for i, l in enumerate(layers)) + ' } as const;\n')
    f.write(f'export const DECAL_COUNT = {len(layers)};\n')
    f.write('/** Layers holding albedo; the rest hold a multiplier. */\n')
    f.write('export const SOLID_DECALS = [' + ', '.join(str(i) for i, l in enumerate(layers) if l[3]) + '];\n')
    f.write('/** CC0 scans used by the decal array. */\nexport const DECAL_SOURCES = ' + json.dumps(ACG + PH) + ';\n')
