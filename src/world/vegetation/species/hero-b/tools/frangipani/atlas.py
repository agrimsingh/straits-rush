"""Build the frangipani atlases from CC0 scans.
Usage: python atlas.py <cachedir> <assetdir>"""
import io, json, os, subprocess, sys, zipfile
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

cache, out = sys.argv[1:3]
os.makedirs(cache, exist_ok=True); os.makedirs(out, exist_ok=True)
SIZE, PAD = 1024, 6
LUM = np.array([0.3, 0.6, 0.1], np.float32)


def get(url): return subprocess.run(['curl', '-sSfL', '-A', 'hero-b-baker/1.0', url], check=True, capture_output=True).stdout
def cached(name, fetch):
    p = f'{cache}/{name}'
    if not os.path.exists(p): open(p, 'wb').write(fetch())
    return p
def dec(c): return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4).astype(np.float32)
def enc(c):
    c = np.clip(c, 0, 1); return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)
def q8(im): return Image.fromarray(np.clip(np.round(im * 255), 0, 255).astype(np.uint8))
def img(p, mode='RGB'): return np.asarray(Image.open(p).convert(mode), np.float32) / 255


files = {}
def ph(asset, k, fmt='jpg', mode='RGB'):
    def f():
        if asset not in files: files[asset] = json.loads(get(f'https://api.polyhaven.com/files/{asset}'))
        return get(files[asset][k]['1k'][fmt]['url'])
    return img(cached(f'{asset}-{k}.{fmt}', f), mode)


def acg(asset):
    z = zipfile.ZipFile(cached(f'{asset}.zip', lambda: get(f'https://ambientcg.com/get?file={asset}_1K-PNG.zip')))
    rd = lambda k, m='RGB': img(io.BytesIO(z.read(f'{asset}_1K-PNG_{k}.png')), m)
    return dec(rd('Color')), rd('Opacity', 'L'), rd('NormalGL')[..., :2] * 2 - 1


def dilate(x, m):
    i = ndi.distance_transform_edt(~m, return_distances=False, return_indices=True)
    return x[i[0], i[1]]


def resize(x, w, h):
    return np.stack([np.asarray(Image.fromarray(x[..., c].astype(np.float32)).resize((w, h), Image.BILINEAR)) for c in range(x.shape[2])], -1)


def cut(src, label, lab):
    m = lab == label; ys, xs = np.nonzero(m)
    sl = (slice(ys.min(), ys.max() + 1), slice(xs.min(), xs.max() + 1))
    k = m[sl]; c, a, n = src[0][sl], src[1][sl] * ndi.binary_dilation(k, iterations=2), src[2][sl]
    return dilate(np.concatenate([c, n], -1), ndi.binary_erosion(k, iterations=2) if k.sum() > 5000 else k), a


def straighten(x, a, w, h):
    """Resample a blade row by row so its edges fill the frame; the outline is then ours to draw."""
    rows = np.nonzero((a > 0.5).sum(1) > (a > 0.5).sum(1).max() * 0.25)[0]
    yy = np.linspace(rows[0], rows[-1], h)
    L, R = [], []
    for y in yy:
        r = np.nonzero(a[int(y)] > 0.5)[0]; L.append(r[0] + 1.5); R.append(r[-1] - 1.5)
    L, R = ndi.uniform_filter1d(np.array(L), 5), ndi.uniform_filter1d(np.array(R), 5)
    u = np.linspace(0.04, 0.96, w)[None]
    X = L[:, None] + (R - L)[:, None] * u; Y = np.repeat(yy[:, None], w, 1)
    return np.stack([ndi.map_coordinates(x[..., c], [Y, X], order=1, mode='nearest') for c in range(x.shape[2])], -1)


def relative(c, contrast=1.0, chroma=0.5):
    rel = c / c.reshape(-1, 3).mean(0); l = (rel @ LUM)[..., None]
    return np.clip(l, 0.2, 3) ** contrast * (1 + (np.clip(rel / np.maximum(l, 0.05), 0.5, 2) - 1) * chroma)


# ---- sources, upright with the tip at the top
s22 = acg('LeafSet022'); lab22 = ndi.label(s22[1] > 0.5)[0]
big = [i + 1 for i, s in enumerate(ndi.find_objects(lab22)) if s[0].stop - s[0].start > 100]
BROAD = []
for k in [big[i] for i in (1, 2, 5, 1)]:
    x, a = cut(s22, k, lab22); s = straighten(x[:int(len(x) * 0.93)], a[:int(len(x) * 0.93)], 128, 384)
    BROAD.append((relative(s[..., :3], 1.0, 0.5), s[..., 3:]))
pw = (dec(ph('periwinkle_plant', 'Diffuse')), ph('periwinkle_plant', 'opacity', 'png', 'L'), ph('periwinkle_plant', 'nor_gl')[..., :2] * 2 - 1)
labp = ndi.label(pw[1] > 0.5)[0]
PETAL = []
for (px, py) in ((417, 375), (902, 700)):
    x, a = cut(pw, labp[py, px], labp)
    PETAL.append((resize(np.concatenate([x, a[..., None]], -1), 128, 128)))


# ---- sprite compositing. Canvas channels: rgb, nx, ny, ao, tr, a
class Canvas:
    def __init__(s, w, h, ss=2, contact=False):
        s.contact = contact; s.ss, s.w, s.h = ss, w * ss, h * ss
        s.c = np.zeros((s.h, s.w, 8), np.float32)

    def put(s, spr, o, d, L, W, shade=1.0):
        """Place an upright sprite with its base at o, running L px along d (image coords), W px wide."""
        d = np.array(d, float); d /= np.hypot(*d); r = np.array([-d[1], d[0]])
        o = np.array(o, float) * s.ss; L *= s.ss; W *= s.ss
        cs = np.array([o + r * W / 2, o - r * W / 2, o + d * L + r * W / 2, o + d * L - r * W / 2])
        x0, y0 = np.maximum(np.floor(cs.min(0)).astype(int), 0); x1, y1 = np.minimum(np.ceil(cs.max(0)).astype(int) + 1, [s.w, s.h])
        if x1 <= x0 or y1 <= y0: return
        Y, X = np.mgrid[y0:y1, x0:x1].astype(np.float32); X -= o[0]; Y -= o[1]
        t = (X * d[0] + Y * d[1]) / L; u = (X * r[0] + Y * r[1]) / W + 0.5
        inside = (t >= 0) & (t < 1) & (u >= 0) & (u < 1)
        if not inside.any(): return
        sh, sw = spr.shape[:2]
        co = [((1 - t) * sh - 0.5)[inside], (u * sw - 0.5)[inside]]
        v = np.stack([ndi.map_coordinates(spr[..., c], co, order=1, mode='nearest') for c in range(8)], -1)
        # Sprite normals are in sprite space (x right, y toward the tip); rotate into canvas space (y up).
        nx, ny = v[:, 3].copy(), v[:, 4].copy()
        v[:, 3] = nx * r[0] + ny * d[0]; v[:, 4] = -(nx * r[1] + ny * d[1])
        v[:, :3] *= shade
        dst = s.c[y0:y1, x0:x1]
        if s.contact:
            # Soft contact shade on the leaves lying beneath this one.
            occ = np.zeros(inside.shape, np.float32); occ[inside] = v[:, 7]
            occ = ndi.gaussian_filter(occ, 3 * s.ss) * (dst[..., 7] > 0)
            dst[..., :3] *= (1 - 0.3 * occ)[..., None]; dst[..., 5] *= 1 - 0.35 * occ
        old = dst[inside]; a = v[:, 7:8]
        new = np.where(old[:, 7:8] > 0, old * (1 - a) + v * a, v); new[:, 7] = np.maximum(old[:, 7], v[:, 7])
        dst[inside] = new; s.c[y0:y1, x0:x1] = dst

    def done(s):
        k = s.ss; c = s.c.reshape(s.h // k, k, s.w // k, k, 8)
        a = c[..., 7]; wsum = a.sum((1, 3))
        avg = (c[..., :7] * a[..., None]).sum((1, 3)) / np.maximum(wsum, 1e-4)[..., None]
        return avg, wsum / (k * k)


def grid(w, h):
    t = (1 - (np.arange(h) + 0.5) / h)[:, None]; u = ((np.arange(w) + 0.5) / w * 2 - 1)[None]
    return np.broadcast_arrays(t, u)


def blade(i, col, w=96, h=288):
    """Obovate frangipani leaf with a rounded tip and pale midrib."""
    rel, n = BROAD[i % 4]; t, u = grid(w, h)
    src = resize(np.concatenate([rel, n], -1), w, h)
    body = np.clip((t - 0.12) / 0.88, 0, 1)
    prof = np.where(body < 0.62, np.sin(np.clip(body / 0.62, 0, 1) * 1.5708) ** 0.9, np.sqrt(np.clip(1 - np.clip((body - 0.62) / 0.38, 0, 1) ** 2.4, 0, 1)))
    prof = np.maximum(prof * 0.97, np.where(t < 0.25, 0.07, 0)) + 1e-3
    a = np.clip((prof - np.abs(u)) * w * 0.5, 0, 1); q = np.clip(u / prof, -1, 1)
    c = src[..., :3] ** 0.7 * np.array(col)
    rib = (np.exp(-(u * w / (3.5 - 2.5 * t)) ** 2) * (1 - t * 0.6))[..., None]
    lat = np.exp(-((np.mod(t * 26 - np.abs(q) * 1.6, 1) - 0.5) * 8) ** 2)[..., None] * ((np.abs(q) < 0.9) & (t > 0.14))[..., None]
    c = c * (1 + rib * np.array([1.3, 1.1, 0.5]) + lat * 0.22)
    c = np.where((t < 0.14)[..., None], np.array(col) * np.array([2.2, 1.9, 1.0]), c)
    o = np.zeros((h, w, 8), np.float32); o[..., :3] = c
    # A smooth, gently cupped blade: creases in the scan are softened.
    o[..., 3] = np.clip(-q * 0.35 + ndi.gaussian_filter(src[..., 3], 1.5) * 0.35 + rng.normal(0, 0.15), -0.9, 0.9); o[..., 4] = np.clip(ndi.gaussian_filter(src[..., 4], 1.5) * 0.35 + lat[..., 0] * 0.08, -0.9, 0.9)
    o[..., 5] = (0.75 + 0.25 * t) * rng.uniform(0.8, 1.1); o[..., 6] = (0.6 - rib[..., 0] * 0.4) * rng.uniform(0.65, 1.3); o[..., 7] = a
    return o


def flower(i, rng, n=128):
    """Five overlapping pinwheel petals textured from the scanned flower."""
    y, x = (np.mgrid[0:n, 0:n] + 0.5) / n * 2 - 1
    P = PETAL[i % 2]; l = P[..., :3] @ LUM; l = l / l[P[..., 5] > 0.5].mean()
    o = np.zeros((n, n, 8), np.float32); ph0 = rng.uniform(0, 6.28)
    for k in range(5):
        a = ph0 + k * 1.2566 + rng.normal(0, 0.06); ca, sa = np.cos(a), np.sin(a)
        t = x * ca + y * sa; u = -x * sa + y * ca - 0.2 * t * t
        L = rng.uniform(0.88, 0.98); tt = np.clip(t / L, 0, 1)
        wd = 0.46 * np.where(tt < 0.62, (tt / 0.62) ** 0.8, np.sqrt(np.clip(1 - ((tt - 0.62) / 0.38) ** 2, 0, 1))) + 0.02
        m = (t > -0.02) & (t < L) & (np.abs(u) < wd)
        # Sample one petal of the scan.
        sx = np.clip((n / 2 + (u / 0.36) * 14).astype(int), 0, 127); sy = np.clip((n / 2 - tt * 44).astype(int), 0, 127)
        tex = np.clip(l[sy, sx], 0.6, 1.4) ** 0.6
        edge = np.clip(u / wd, -1, 1)
        yel = np.exp(-(tt / 0.32) ** 2)[..., None]
        c = (np.array([0.62, 0.6, 0.54]) * (1 - yel) + np.array([0.75, 0.48, 0.06]) * yel) * (tex * (0.7 + 0.3 * (edge * 0.5 + 0.5)) * (0.8 + 0.2 * tt))[..., None]
        o[m, :3] = c[m]; o[m, 3] = (ca * 0.25 + -sa * edge * 0.3)[m]; o[m, 4] = -(sa * 0.25 + ca * edge * 0.3)[m]
        o[m, 5] = (0.7 + 0.3 * tt)[m]; o[m, 6] = 0.5; o[m, 7] = 1
    return o


def stem(col, w=8, h=64):
    t, u = grid(w, h); o = np.zeros((h, w, 8), np.float32)
    o[..., :3] = np.array(col) * (1 - 0.3 * u ** 2)[..., None]; o[..., 3] = u * 0.6; o[..., 5] = 0.8; o[..., 6] = 0.1; o[..., 7] = 1
    return o


FRA = (0.040, 0.072, 0.028)
rng = np.random.default_rng(11)
A = np.zeros((SIZE, SIZE, 7), np.float32); AL = np.zeros((SIZE, SIZE), np.float32)
cells, stats = {}, {}


def store(name, x, y, w, h, cv, size, pivot=(0.5, 0.5), target=None):
    c, a = cv.done() if isinstance(cv, Canvas) else cv
    m = a > 0.5
    if target is not None:
        g = m & (c[..., 1] > c[..., 0]) & (c[..., 6] > 0.2)
        c = c.copy(); c[..., :3] = np.where(((c[..., 1] > c[..., 0] * 0.95) & (c[..., 6] > 0.15))[..., None], c[..., :3] * (np.array(target) / c[g][:, :3].mean(0)), c[..., :3])
    full = np.pad(dilate(c, a > 0.2), ((PAD, PAD), (PAD, PAD), (0, 0)), mode='edge')
    A[y:y + h, x:x + w] = full; AL[y:y + h, x:x + w] = np.pad(a, PAD)
    r = lambda v: round(float(v), 6)
    cells[name] = {'rect': [r((x + PAD) / SIZE), r(1 - (y + h - PAD) / SIZE), r((x + w - PAD) / SIZE), r(1 - (y + PAD) / SIZE)], 'pivot': list(pivot), 'sizeM': list(size)}
    stats[name] = {'cover': round(float(m.mean()), 3)}


inner = lambda w, h: (w - 2 * PAD, h - 2 * PAD)


def leaves(g, n=12): return [blade(i, np.array(FRA) * g.uniform(0.8, 1.25) * np.array([1.5, 1.2, 0.85] if i == 11 else [g.uniform(0.88, 1.2), 1, g.uniform(0.85, 1.15)])) for i in range(n)]
LV = leaves(rng); FL = [flower(i, rng) for i in range(4)]
GREEN = stem((0.06, 0.08, 0.03))

for i in range(4):
    b = blade(i, FRA, *inner(80, 256)); store(f'leaf{i}', 512 + i * 80, 768, 80, 256, (b[..., :7], b[..., 7]), (0.075, 0.25), (0.5, 0), FRA)
for i in range(4):
    f = resize(FL[i], *inner(96, 96)); store(f'fl{i}', 768 + (i % 2) * 96, 256 + (i // 2) * 96, 96, 96, (f[..., :7], f[..., 7]), (0.09, 0.09))

def bunch(cv, c, R, n, fr, g, squash=1.0):
    pts = []
    for k in range(n):
        a = k * 2.4 + g.normal(0, 0.3); d = R * np.sqrt((k + 0.5) / n)
        pts.append((c[0] + np.cos(a) * d, c[1] + np.sin(a) * d * squash, d / R))
    for (px, py, e) in sorted(pts, key=lambda p: -p[2]):
        a = g.uniform(0, 6.28); d = np.array([np.cos(a), np.sin(a)]); L = fr * g.uniform(0.85, 1.15)
        cv.put(FL[g.integers(4)], np.array([px, py]) - d * L / 2, d, L, L * g.uniform(0.6, 1.0), 1.05 - 0.35 * e)


def rosette(px, n, seed, bloom=False, squash=1.0, L=0.46):
    g = np.random.default_rng(seed); W, H = inner(px, px); cv = Canvas(W, H, contact=True)
    for k in range(n):
        f = k / n; a = k * 2.4 + g.normal(0, 0.2); l = W * L * (1 - 0.45 * f) * g.uniform(0.85, 1.05)
        d = (np.cos(a), np.sin(a) * squash); sc = np.hypot(*d)
        cv.put(LV[g.integers(12)], (W / 2, H / 2), d, l * sc, l * 0.33 * g.uniform(0.75, 1.1), 0.7 + 0.5 * f)
    if bloom: bunch(cv, (W / 2, H / 2), W * 0.13, 10, W * 0.15, g)
    return cv


def side(px, n, seed, bloom=False):
    g = np.random.default_rng(seed); W, H = inner(px, px); cv = Canvas(W, H, contact=True); o = (W / 2, H * 0.72)
    cv.put(GREEN, (W / 2, H * 0.82), (0, -1), H * 0.14, W * 0.05)
    for k in sorted(range(n), key=lambda k: -abs(np.sin(k * 2.4))):
        f = k / n; a = (g.uniform(-1, 1)) * (1.9 - 1.3 * f); l = W * 0.44 * (1 - 0.3 * f) * g.uniform(0.8, 1.0)
        cv.put(LV[g.integers(12)], (o[0], o[1] - f * H * 0.1), (np.sin(a), -np.cos(a)), l, l * 0.32 * g.uniform(0.6, 1.0), 0.7 + 0.5 * f)
    if bloom:
        cv.put(GREEN, o, (0.05, -1), H * 0.45, W * 0.025); bunch(cv, (W / 2, H * 0.25), W * 0.15, 11, W * 0.14, g, 0.7)
    return cv


def clump(px, seed):
    g = np.random.default_rng(seed); W, H = inner(px, px); cv = Canvas(W, H); heads = []
    for k in range(10):
        a = k * 2.4; d = W * 0.3 * np.sqrt(1 - k / 10); c = (W / 2 + np.cos(a) * d, H / 2 + np.sin(a) * d * 0.9); heads.append(c)
        for j in range(20):
            b = j * 2.4 + g.normal(0, 0.2); l = W * 0.19 * g.uniform(0.75, 1.05)
            cv.put(LV[g.integers(12)], c, (np.cos(b), np.sin(b)), l, l * 0.34, 0.65 + 0.5 * j / 20)
    for c in heads[::2]: bunch(cv, c, W * 0.045, 8, W * 0.06, g)
    return cv


def fan(w, h, seed, n=7):
    """A spray of leaves leaving one point of the shoot; the base sits at the bottom centre."""
    g = np.random.default_rng(seed); W, H = inner(w, h); cv = Canvas(W, H, contact=True); o = (W / 2, H * 0.98)
    angs = np.linspace(-1.1, 1.1, n) + g.normal(0, 0.1, n)
    for k, a in enumerate(sorted(angs, key=lambda a: -abs(a))):
        l = H * 0.95 * (1 - 0.1 * abs(a)) * (g.uniform(0.88, 1.0) if k < 5 else g.uniform(0.7, 0.85))
        cv.put(LV[g.integers(11)], (o[0] + np.sin(a) * W * 0.03, o[1] - H * 0.02 * k), (np.sin(a), -np.cos(a)), l, l * 0.32 * g.uniform(0.85, 1.05), 0.8 + 0.35 * k / n)
    return cv


def cyme(w, h, seed):
    """Branched flower stalks seen from the side."""
    g = np.random.default_rng(seed); W, H = inner(w, h); cv = Canvas(W, H); o = np.array([W / 2, H * 0.99]); fork = np.array([W / 2 + 2, H * 0.6])
    cv.put(STALK, o, fork - o, np.hypot(*(fork - o)), W * 0.045)
    for k in range(5):
        u = k / 4 - 0.5; tip = np.array([W * (0.5 + 0.56 * u) + g.normal(0, 5), H * (0.2 + 0.4 * abs(u)) + g.normal(0, 6)])
        knee = fork + (tip - fork) * [0.65, 0.4]
        cv.put(STALK, fork, knee - fork, np.hypot(*(knee - fork)), W * 0.026); cv.put(STALK, knee, tip - knee, np.hypot(*(tip - knee)), W * 0.018)
    return cv


STALK = stem((0.045, 0.06, 0.025))
store('ros0', 0, 0, 256, 256, rosette(256, 28, 1), (0.56, 0.56), target=FRA)
store('ros1', 256, 0, 256, 256, rosette(256, 28, 2, True), (0.56, 0.56), target=FRA)
store('side0', 512, 0, 256, 256, side(256, 28, 3), (0.58, 0.58), (0.5, 0.28), FRA)
store('side1', 768, 0, 256, 256, side(256, 28, 4, True), (0.58, 0.58), (0.5, 0.28), FRA)
store('clump0', 0, 256, 256, 256, clump(256, 5), (1.4, 1.4), target=FRA)
store('clump1', 256, 256, 256, 256, clump(256, 6), (1.4, 1.4), target=FRA)
store('cyme', 512, 256, 256, 256, cyme(256, 256, 7), (0.26, 0.26), (0.5, 0))
for i in range(3):
    store(f'fan{i}', (i % 2) * 512, 512 + (i // 2) * 256, 512, 256, fan(512, 256, 20 + i, 7 + (i == 1)), (0.56, 0.28), (0.5, 0.02), FRA)
alb = np.concatenate([enc(A[..., :3]), AL[..., None]], -1)
srf = np.concatenate([A[..., 3:5] * 0.5 + 0.5, A[..., 5:6], np.maximum(A[..., 6:7], 10 / 255)], -1)
half = lambda x: x.reshape(x.shape[0] // 2, 2, x.shape[1] // 2, 2, -1).mean((1, 3))
q8(alb).save(f'{out}/frangipani.albedo.webp', quality=92, exact=True, method=4, alpha_quality=100)
q8(half(srf)).save(f'{out}/frangipani.surface.webp', quality=85, exact=True, method=4, alpha_quality=80)
# meanAlbedo is the reference the runtime grades against; the tints in frangipani.ts are calibrated to it.
json.dump({'id': 'hero-b/frangipani', 'kind': 'foliage', 'size': [SIZE, SIZE], 'roughness': 0.48, 'hero': {'fill': 1.25, 'translucency': 1.3, 'specular': 1.25, 'wrap': 0.85},
           'cells': cells, 'cellStats': stats, 'meanAlbedo': [0.0861, 0.1071, 0.0525]}, open(f'{out}/frangipani.json', 'w'))
Image.fromarray((np.clip(alb[..., :3] * 1.3, 0, 1) * AL[..., None] * 255 + 60 * (1 - AL[..., None])).astype(np.uint8)).save(f'{cache}/preview.jpg', quality=88)

# ---- bark: full-height strips that tile in v.
B = 512; BP = 8
BA = np.zeros((B, B, 3), np.float32); BS = np.zeros((B, B, 4), np.float32); bcells = {}


def noise(h, w, sy, sx, g):
    n = ndi.gaussian_filter(g.standard_normal((h, w)), (sy, sx), mode='wrap'); return n / n.std()


def strip(name, x, w, src, col, size, contrast=1.0, rings=0, depth=0.3, rough=0.85, crop=None, nstr=1.0, fibre=0.0, lichen=0.0):
    g = np.random.default_rng(x); W = w - 2 * BP
    m = lambda k, mode='RGB': (lambda im: im if crop is None else im[:, crop[0]:crop[1]])(ph(src, k, 'jpg', mode))
    c = dec(m('Diffuse')); n = m('nor_gl')[..., :2] * 2 - 1
    st = resize(np.concatenate([c, n, m('AO', 'L')[..., None], m('Rough', 'L')[..., None]], -1), W, B)
    rel = relative(st[..., :3], contrast, 0.35); nx, ny, ao, ro = st[..., 3] * nstr, st[..., 4] * nstr, st[..., 5], st[..., 6]
    yy = np.arange(B)[:, None] / B
    if rings:
        wob = noise(B, W, 20, 30, g) * 0.08
        f = np.mod(yy * rings + wob, 1.0); scar = np.exp(-((f - 0.5) / 0.06) ** 2) * np.clip(0.7 + 0.4 * noise(B, W, 8, 12, g), 0, 1.3)
        rel = rel * (1 - depth * scar)[..., None]; ny = ny + (f - 0.5) / 0.06 * scar * depth * 2; ao = ao * (1 - depth * scar)
    if fibre:
        fb = noise(B, W, 60, 1.2, g); rel = rel * (1 + fibre * fb)[..., None]; nx = nx + fibre * 2 * np.gradient(fb, axis=1)
    rel = rel * (1 + 0.08 * noise(B, W, 50, 20, g))[..., None]
    c = rel * np.array(col); c *= (np.array(col) @ LUM) / (c @ LUM).mean()
    if lichen:
        # Sparse pale lichen and faint moss streaks.
        base = np.array(col) @ LUM
        li = np.clip((noise(B, W, 5, 4, g) + 0.8 * noise(B, W, 40, 20, g) - 1.6) * 1.5, 0, 1)[..., None] * lichen
        mo = np.clip((noise(B, W, 70, 10, g) + 0.4 * noise(B, W, 6, 4, g) - 1.0), 0, 1)[..., None] * lichen * 0.6
        c = c * (1 - li) + li * rel * base * np.array([1.25, 1.3, 1.1])
        c = c * (1 - mo) + mo * rel * base * np.array([0.6, 0.72, 0.4])
        ro = ro + (li + mo)[..., 0] * 0.2
    s = np.stack([np.clip(nx, -1, 1) * 0.5 + 0.5, np.clip(ny, -1, 1) * 0.5 + 0.5, np.clip(ao, 0, 1), np.clip(rough + (ro - ro.mean()) * 0.8 + 0.05 * noise(B, W, 30, 12, g), 0.1, 1)], -1)
    BA[:, x:x + w] = np.pad(c, ((0, 0), (BP, BP), (0, 0)), mode='wrap'); BS[:, x:x + w] = np.pad(s, ((0, 0), (BP, BP), (0, 0)), mode='wrap')
    bcells[name] = {'rect': [(x + BP) / B, 0, (x + w - BP) / B, 1], 'pivot': [0.5, 0], 'sizeM': list(size)}


strip('grey', 0, 384, 'chinese_hackberry_bark', (0.24, 0.225, 0.2), (0.8, 1.5), 1.0, 20, 0.12, lichen=0.5)
strip('rachis', 384, 128, 'chinese_hackberry_bark', (0.13, 0.14, 0.04), (0.3, 1.5), 0.3, rough=0.65, nstr=0.3, fibre=0.06)
q8(enc(BA)).save(f'{out}/frangibark.albedo.webp', quality=90)
q8(half(BS)).save(f'{out}/frangibark.surface.webp', quality=88, exact=True)
json.dump({'id': 'hero-b/frangibark', 'kind': 'bark', 'size': [B, B], 'roughness': 0.85, 'tiling': True, 'tileM': [1, 4], 'cells': bcells,
           'meanAlbedo': [0.2241, 0.2169, 0.1741]}, open(f'{out}/frangibark.json', 'w'))
q8(enc(BA)).save(f'{cache}/bark.jpg')
