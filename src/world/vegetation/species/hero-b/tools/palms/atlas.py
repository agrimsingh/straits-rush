"""Build the royal and foxtail palm foliage atlas from a CC0 scan. Trunks reuse the shared palms/bark atlas.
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
s13 = acg('LeafSet013'); lab13 = ndi.label(s13[1] > 0.5)[0]
PIN = []
for k in (3, 4, 5, 6):
    x, a = cut(s13, k, lab13); s = straighten(x, a, 48, 384)
    PIN.append((relative(s[..., :3], 0.8, 0.4), s[..., 3:]))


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


def pinna(i, col, rng, w=32, h=256, dry=0.0, blunt=False):
    rel, n = PIN[i % 4]; t, u = grid(w, h)
    src = resize(np.concatenate([rel, n], -1), w, h)
    if blunt: prof = np.minimum(1, 0.35 + t * 2.5) * np.where(t > 0.75, np.clip(1 - (t - 0.75) * 2.4, 0.3, 1), 1) * (1 - 0.25 * t)
    else: prof = np.clip(np.sin(np.pi * np.clip(t * 0.92 + 0.06, 0, 1)) ** 0.7, 0, 1) * (1 - 0.35 * t)
    prof = prof * 0.98 + 1e-3
    a = np.clip((prof - np.abs(u)) * w * 0.5, 0, 1)
    q = np.clip(u / prof, -1, 1)
    c = src[..., :3] * np.array(col) * (0.8 + 0.35 * t)[..., None]
    rib = np.exp(-(u * w / 2.2) ** 2)[..., None]
    c = c * (1 + rib * np.array([0.7, 0.6, 0.3]))
    veins = 1 + 0.06 * np.sin(q * 18)[..., None]; c = c * veins
    if dry: c = c * (1 - np.clip((t - (1 - dry)) / dry, 0, 1))[..., None] + np.clip((t - (1 - dry)) / dry, 0, 1)[..., None] * np.array([0.16, 0.11, 0.05]) * src[..., :1]
    o = np.zeros((h, w, 8), np.float32); o[..., :3] = c
    o[..., 3] = np.clip(q * 0.45 + src[..., 3] * 0.5 + rng.normal(0, 0.2), -0.9, 0.9); o[..., 4] = np.clip(src[..., 4] * 0.5 + rng.normal(0, 0.12), -0.9, 0.9)
    o[..., 5] = (0.8 + 0.2 * t) * rng.uniform(0.8, 1.1); o[..., 6] = (0.7 - rib[..., 0] * 0.4) * rng.uniform(0.6, 1.3); o[..., 7] = a
    return o


ROY, FOX = (0.060, 0.089, 0.043), (0.081, 0.123, 0.050)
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


def comb(w, h, n, col, fill=1.0, spread=0.0, vary=0.12, dry=0.0, blunt=False, fan=0.0, seed=0, gaps=0.0):
    """Leaflets running along +x from a rachis on the left edge."""
    g = np.random.default_rng(seed); W, H = inner(w, h); cv = Canvas(W, H)
    bank = [pinna(i, np.array(col) * g.uniform(0.8, 1.2) * np.array([g.uniform(0.85, 1.22), 1, g.uniform(0.8, 1.25)]), g, dry=dry if g.random() < 0.5 else (0.06 if i == 7 else 0), blunt=blunt) for i in range(8)]
    pitch = H / n
    for i in g.permutation(n):
        if g.random() < gaps: continue
        y = (i + 0.5 + g.normal(0, 0.15)) * pitch
        if fan > 0.2: y = H / 2 + (y - H / 2) * 0.35
        wd = pitch * fill * g.uniform(0.85, 1.15)
        y = np.clip(y, min(wd * 0.5, H / 2), max(H - wd * 0.5, H / 2))
        ang = ((i + 0.5) / n - 0.5) * fan + g.normal(0, spread)
        L = W * (1 - abs(g.normal(0, vary))) * 0.995
        end = np.clip(y + np.sin(ang) * L, wd * 0.4, H - wd * 0.4)
        cv.put(bank[g.integers(8)], (0, y), (L, end - y), np.hypot(L, end - y), wd, g.uniform(0.8, 1.1))
    return cv


def plume(w, h, n, col, aspect, seed, fill=1.0, tufts=9):
    """Distant foxtail plume: tufts of crossing leaflets with uneven reach and tone.
    aspect is the metres per pixel along the rachis over metres per pixel across it."""
    g = np.random.default_rng(seed); W, H = inner(w, h); cv = Canvas(W, H)
    bank = [pinna(i, np.array(col) * np.array([g.uniform(0.9, 1.15), 1, g.uniform(0.85, 1.2)]), g, blunt=True) for i in range(8)]
    pitch = H / n; reach = g.uniform(0.78, 1.0, tufts); tone = g.uniform(0.72, 1.25, tufts); lean = g.normal(0, 0.25, tufts)
    items = []
    for i in range(n):
        k = i * tufts // n; c = (k + 0.5) / tufts * H; y = c + ((i + 0.5) * pitch - c) * 0.6
        items.append((g.random(), k, y))
    for depth, k, y in sorted(items):
        wd = pitch * fill * g.uniform(0.9, 1.3)
        ang = lean[k] + g.normal(0, 0.3)
        L = W * reach[k] * (1 - abs(g.normal(0, 0.22))) * 0.995
        y = np.clip(y, wd * 0.5, H - wd * 0.5)
        end = np.clip(y + np.tan(ang) * L / aspect, wd * 0.4, H - wd * 0.4)
        cv.put(bank[g.integers(8)], (0, y), (L, end - y), np.hypot(L, end - y), wd, tone[k] * (0.6 + 0.7 * depth) * g.uniform(0.9, 1.1))
    return cv


# Near ribbons: groups of fine leaflets.
for i in range(3):
    store(f'r{i}', 0, i * 144, 384, 144, comb(384, 144, 8, ROY, 0.95, 0.04, 0.16, fan=0.14, seed=10 + i), (1, 0.4), (0, 0.5), ROY)
    store(f'f{i}', 0, 432 + i * 192, 384, 192, comb(384, 192, 16, FOX, 1.0, 0.08, 0.2, blunt=True, fan=0.5, seed=20 + i), (0.7, 0.4), (0, 0.5), FOX)
# Combs for the distant levels, one per half frond on LOD1 and one per frond beyond.
for i, (name, col, n) in enumerate((('rc0', ROY, 40), ('rc1', ROY, 44), ('fc0', FOX, 64), ('fc1', FOX, 68))):
    cv = plume(212, 512, n, col, 0.9, 100 + i, 1.3, 8) if name[0] == 'f' else comb(212, 512, n, col, 0.95, 0.04, 0.16, gaps=0.05, seed=100 + i)
    store(name, 384 + (i % 3) * 212, (i // 3) * 512, 212, 512, cv, (0.9, 2.4), (0, 0), col)
store('rd0', 808, 512, 108, 512, comb(108, 512, 64, ROY, 1.15, 0.04, 0.16, seed=200), (0.9, 4.5), (0, 0), ROY)
store('fd0', 916, 512, 108, 512, plume(108, 512, 84, FOX, 0.9, 201, 1.5, 14), (0.9, 4.5), (0, 0), FOX)


alb = np.concatenate([enc(A[..., :3]), AL[..., None]], -1)
srf = np.concatenate([A[..., 3:5] * 0.5 + 0.5, A[..., 5:6], np.maximum(A[..., 6:7], 10 / 255)], -1)
half = lambda x: x.reshape(x.shape[0] // 2, 2, x.shape[1] // 2, 2, -1).mean((1, 3))
q8(alb).save(f'{out}/palms.albedo.webp', quality=92, exact=True, method=4, alpha_quality=100)
q8(half(srf)).save(f'{out}/palms.surface.webp', quality=85, exact=True, method=4, alpha_quality=80)
# The runtime holds every hero atlas to the smallest KTX2 in the shared array, so declare 2048.
json.dump({'id': 'hero-b/palms', 'kind': 'foliage', 'size': [2048, 2048], 'roughness': 0.66, 'hero': {'fill': 1.2, 'translucency': 1.2, 'specular': 0.8, 'wrap': 0.85},
           'cells': cells, 'cellStats': stats, 'meanAlbedo': [0.07, 0.106, 0.047]}, open(f'{out}/palms.json', 'w'))
Image.fromarray((np.clip(alb[..., :3] * 1.3, 0, 1) * AL[..., None] * 255 + 60 * (1 - AL[..., None])).astype(np.uint8)).save(f'{cache}/preview.jpg', quality=88)
