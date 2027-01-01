"""Cut CC0 Poly Haven scans of large leaves, ferns and mulch into the second source sheet.
Usage: python leaves2.py <workdir>"""
import json, os, subprocess, sys
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

W = sys.argv[1]
SRC = os.path.join(W, 'scans')


def get(url):
    return subprocess.run(['curl', '-sSfL', '-A', 'hero-c-baker', url], check=True, capture_output=True).stdout


def load(n):
    d = os.path.join(SRC, n); os.makedirs(d, exist_ok=True)
    if not os.path.exists(f'{d}/nor.jpg') or Image.open(f'{d}/diff.jpg').size[0] < 2048:
        f = json.loads(get('https://api.polyhaven.com/files/' + n))
        for k, fmt, o in (('Diffuse', 'jpg', 'diff.jpg'), ('Alpha', 'png', 'alpha.png'), ('nor_gl', 'jpg', 'nor.jpg')):
            if k in f: open(f'{d}/{o}', 'wb').write(get(f[k]['2k'][fmt]['url']))
    c = np.asarray(Image.open(f'{d}/diff.jpg').convert('RGB'), np.float32) / 255
    c = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
    a = np.asarray(Image.open(f'{d}/alpha.png').convert('L'), np.float32) / 255 if os.path.exists(f'{d}/alpha.png') else np.ones(c.shape[:2], np.float32)
    nm = np.asarray(Image.open(f'{d}/nor.jpg').convert('RGB'), np.float32)[..., :2] / 255 * 2 - 1
    return c, a, nm


def lum(c): return c @ np.array([0.3, 0.6, 0.1], np.float32)


def cut(src, box, turns=0, keep=0.3, gamma=1.0, clean=0, flip=False):
    """Crop one leaf, turn it tip-up and normalise its colour to detail around 1."""
    x0, y0, x1, y1 = box
    c, a, nm = [q[y0:y1, x0:x1] for q in src]
    m = (a > 0.5) & (lum(c) > 0.012)
    if clean:
        m = ndi.binary_closing(np.pad(m, 20), iterations=8)[20:-20, 20:-20]
        m = ndi.binary_opening(m, iterations=clean)
        m = ndi.gaussian_filter(m.astype(np.float32), 5) > 0.5
    L, _ = ndi.label(m)
    m = L == np.bincount(L[L > 0]).argmax()
    if clean: m = ndi.binary_fill_holes(m)
    a = np.where(m, np.maximum(a, 0.6), 0).astype(np.float32)
    ys, xs = np.nonzero(m); sl = (slice(ys.min(), ys.max() + 1), slice(xs.min(), xs.max() + 1))
    c, a, nm, m = c[sl], a[sl], nm[sl].copy(), m[sl]
    c, a, nm, m = [np.rot90(q, turns) for q in (c, a, nm, m)]
    for _ in range(turns): nm = np.stack([-nm[..., 1], nm[..., 0]], -1)
    if flip: c, a, nm, m = c[:, ::-1], a[:, ::-1], nm[:, ::-1] * [-1, 1], m[:, ::-1]
    core = ndi.binary_erosion(m, iterations=3)
    if core.sum() < 200: core = m
    c = c / c[core].mean(0)
    l = lum(c)[..., None]
    c = (l + (c - l) * keep) ** gamma
    idx = ndi.distance_transform_edt(~core, return_distances=False, return_indices=True)
    return [q[idx[0], idx[1]].astype(np.float32) for q in (c,)] + [a.astype(np.float32), nm[idx[0], idx[1]].astype(np.float32)]


def resize(x, size):
    if x.ndim == 2: return np.asarray(Image.fromarray(x.astype(np.float32), 'F').resize(size, Image.LANCZOS))
    return np.stack([resize(x[..., i], size) for i in range(x.shape[2])], -1)


def fit(leaf, w, h): return [resize(q, (w, h)) for q in leaf]


def lobed(leaf, seed):
    """Split philodendron: cut deep pinnate sinuses into a scanned leaf, keeping its veins and surface."""
    c, a, nm = fit(leaf, 480, 600)
    c, a, nm = fit([q[40:360] for q in (c, a, nm)], 480, 600)
    h, w = a.shape
    rng = np.random.default_rng(seed)
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    t = 1 - y / h; s = (x - w / 2) / (w / 2)
    # Widen the outline toward the rounded triangle of a philodendron.
    env = np.where(t < 0.3, 0.75 + t / 0.3 * 0.25, np.clip(1 - (np.maximum(t - 0.3, 0) / 0.7) ** 1.6, 0, 1) ** 0.8)
    wid = np.maximum((a > 0.5).sum(1) / 2 - 6, 4)[:, None]
    sx = np.clip(w / 2 + (x - w / 2) * wid / np.maximum(env * w / 2, 2), 0, w - 1)
    c = np.stack([ndi.map_coordinates(c[..., i], [y, sx], order=1) for i in range(3)], -1)
    nm = np.stack([ndi.map_coordinates(nm[..., i], [y, sx], order=1) for i in range(2)], -1)
    r = np.abs(s) / np.maximum(env, 0.05)
    n = 7
    ph = (t - 0.16 * np.abs(s) ** 1.2 + 0.25 * np.maximum(0, 0.3 - t) * np.abs(s)) * n + np.where(s > 0, 0.35, 0) + rng.random()
    f = np.abs((ph % 1) - 0.5) * 2
    gap = np.clip((r - 0.3) / 0.7, 0, 1) ** 0.8 * 0.5 + 0.07 * np.sin(r * 22 + np.floor(ph)) * (r > 0.4)
    tip = 1 - 0.12 * f ** 2
    m = ((r < tip) & ((f < 1 - gap) | (r < 0.32)) & (t > 0.06 + 0.1 * (1 - np.minimum(1, np.abs(s) * 3)))).astype(np.float32)
    m = ndi.gaussian_filter(m, 1.0)
    rib = np.exp(-(f / 0.12) ** 2) * (r > 0.1) + np.exp(-(np.abs(s) / 0.025) ** 2)
    c = c * (1 + 0.4 * rib[..., None]) * (0.85 + 0.25 * (1 - f[..., None]))
    nm = nm * 0.7 + np.stack([np.zeros_like(f), ((ph % 1) - 0.5) * 0.8], -1)
    return [c, m, nm]


def oblong(leaf, w=170, h=500):
    """Remap a scanned leaf onto the smooth oblong outline of a heliconia blade."""
    c, a, nm = fit(leaf, w, h)
    c, a = c[30:h - 90], a[30:h - 90]; nm = nm[30:h - 90]
    c, a, nm = fit([c, a, nm], w, h)
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    t = 1 - (y + 0.5) / h
    env = np.where(t < 0.35, np.sin(np.minimum(t / 0.35, 1) * 1.5708) ** 0.6, np.cos(np.maximum(t - 0.35, 0) / 0.65 * 1.5708) ** 0.9)
    m0 = a > 0.5
    cx = ndi.gaussian_filter1d(np.where(m0.any(1), (m0 * x).sum(1) / np.maximum(m0.sum(1), 1), w / 2), 25)[:, None]
    wid = ndi.gaussian_filter1d(np.maximum(m0.sum(1) / 2 - 3, 3), 25)[:, None]
    sx = np.clip(cx + (x - w / 2) * wid / np.maximum(env * w / 2, 2), 0, w - 1)
    c = np.stack([ndi.map_coordinates(c[..., i], [y, sx], order=1) for i in range(3)], -1)
    nm = np.stack([ndi.map_coordinates(nm[..., i], [y, sx], order=1) for i in range(2)], -1)
    s = (x - w / 2) / (w / 2)
    m = ndi.gaussian_filter((np.abs(s) < env * 0.97).astype(np.float32), 0.8)
    c = c * (1 + 0.2 * np.exp(-(s / 0.04) ** 2))[..., None]
    c = np.minimum(c, 1.5)
    return [c, m, nm]


def cordyline(leaf, ratio, strength, seed, margin=0.16):
    """Cordyline: a smooth blade with a clean margin and a few lengthwise streaks, stored around the base colour."""
    c, a, nm = oblong(leaf, 150, 480)
    h, w = a.shape
    rng = np.random.default_rng(seed)
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    t = 1 - (y + 0.5) / h
    env = np.maximum((a > 0.5).sum(1) / 2, 2)[:, None]
    s = (x - w / 2) / env  # -1..1 across the blade, so streaks follow its length
    edge = np.clip((np.abs(s) - (1 - margin * 1.6)) / margin, 0, 1)
    streak = np.zeros_like(s)
    for _ in range(5):
        c0, t0, t1 = rng.uniform(-0.7, 0.7), rng.uniform(0, 0.4), rng.uniform(0.6, 1)
        run = np.clip((t - t0) / 0.15, 0, 1) * np.clip((t1 - t) / 0.2, 0, 1)
        streak = np.maximum(streak, np.exp(-((s - c0) / rng.uniform(0.03, 0.07)) ** 2) * run)
    rib = np.exp(-(s / 0.05) ** 2) * 0.5
    k = np.clip(edge * 0.85 + streak * strength + rib, 0, 1)[..., None]
    # Keep only a trace of the scan's mottling.
    l = ndi.gaussian_filter(lum(c), 3)
    l = (1 + (l - 1) * 0.35) * (0.9 + 0.15 * t)
    n = ndi.gaussian_filter(nm, (6, 2, 0)) * 0.4
    n[..., 0] += -s * 0.12
    return [l[..., None] * (1 + k * (np.array(ratio, np.float32) - 1)), a, n]


def ti(leaf): return cordyline(leaf, (3.4, 2.6, 3.0), 0.35, 5)


def frond(leaf, seed=1):
    """Nephrolepis frond: about 24 pairs of broad, blunt-tipped leaflets along a brown rachis, textured from a leaf scan."""
    c, _, nm = fit(leaf, 200, 800)
    c, nm = fit([c[200:600, 50:150], nm[200:600, 50:150]], 200, 800)
    h, w = 800, 200
    rng = np.random.default_rng(seed)
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    t = 1 - (y + 0.5) / h
    s = (x - w / 2) / (w / 2); r = np.abs(s)
    env = np.clip(0.45 + t / 0.2 * 0.55, 0, 0.97) * np.where(t > 0.7, np.clip(1 - (t - 0.7) / 0.3, 0, 1) ** 0.75, 1)
    n = 26
    ph = (t - 0.03 * r ** 1.5) * n + np.where(s > 0, 0.5, 0)
    k = np.floor(ph) + np.where(s > 0, 100, 0)
    jit = np.sin(k * 12.9898 + seed * 7.1) * 0.5
    u = r / np.maximum(env * (0.93 + 0.12 * jit), 0.03)
    f = (ph % 1) - 0.5
    half = 0.42 * np.clip(1 - np.clip((u - 0.5) / 0.5, 0, 1) ** 1.5, 0, 1) ** 0.75
    m = ((np.abs(f) < half) & (u < 1) & (t > 0.05)).astype(np.float32)
    rach = (r < 0.035 * (1 - t * 0.6)) & (t < 0.97)
    a = ndi.gaussian_filter(np.maximum(m, rach), 0.8)
    l = (0.7 + 0.3 * np.clip(lum(c), 0.5, 1.5)) * (1 + 0.3 * jit) * (1.2 - 0.9 * np.abs(f)) * (0.8 + 0.3 * np.minimum(u, 1)) * (1 + 0.12 * np.exp(-(f / 0.05) ** 2))
    col = l[..., None] * np.ones(3, np.float32)
    col = np.where(rach[..., None], np.array([1.5, 0.75, 0.9], np.float32), col)
    nor = np.stack([np.sign(s) * (0.15 + jit * 0.3), (f * 1.8 + jit * 0.5) * m], -1) + nm * 0.3
    return [col, a, nor]


def gradient(leaf, tip=(0.0, 0.6, 0.3), dark=0.0):
    """Heliconia bract or floret: narrow and pointed, shifting colour toward the tip, optionally with a dark band."""
    c, _, nm = oblong(leaf, 64, 256)
    y, x = np.mgrid[0:256, 0:64].astype(np.float32)
    t = 1 - (y + 0.5) / 256; s = (x - 32) / 32
    env = np.where(t < 0.25, 0.55 + 0.45 * t / 0.25, np.clip(1 - (t - 0.25) / 0.75, 0, 1) ** 0.7) * 0.95
    if dark: env = (0.55 + 0.3 * np.maximum(np.sin(np.clip(t, 0, 1) * np.pi), 0) ** 0.6) * np.clip((1 - t) / 0.25, 0, 1) ** 0.6
    a = ndi.gaussian_filter((np.abs(s) < env).astype(np.float32), 0.8)
    g = np.clip((t - 0.3) / 0.7, 0, 1)[..., None]
    col = ((0.85 + 0.15 * lum(c)) * (0.8 + 0.2 * np.minimum(1, t * 3)))[..., None] * (1 + g * np.array(tip, np.float32))
    band = (np.clip(1.6 - np.abs(t - 0.8) / 0.045, 0, 1) * dark)[..., None]
    col = col * (1 - band) + band * np.array([0.25, 0.5, 1.0], np.float32)
    return [col, a, nm * 0.3]


def star(seed=0):
    """Ixora floret: four ovate, pointed petals around a pale eye."""
    rng = np.random.default_rng(seed)
    y, x = np.mgrid[-1:1:128j, -1:1:128j]
    r = np.hypot(x, y); th = np.arctan2(y, x)
    k = np.floor((th + np.pi / 4) / (np.pi / 2)).astype(int) % 4
    q = (th + np.pi / 4) % (np.pi / 2) - np.pi / 4
    L = rng.uniform(0.88, 0.98, 4)[k]
    along, side = r * np.cos(q) / L, r * np.sin(q)
    half = 0.25 * np.maximum(np.sin(np.clip(along, 0, 1) ** 0.9 * np.pi), 0) ** 0.75 + 0.03
    a = ndi.gaussian_filter((((np.abs(side) < half) & (along < 1)) | (r < 0.12)).astype(np.float32), 0.8)
    l = (0.7 + 0.5 * np.minimum(along, 1)) * (1.12 - 0.35 * np.clip(np.abs(side) / half, 0, 1)) * rng.uniform(0.9, 1.1, 4)[k]
    col = np.repeat(l[..., None], 3, -1)
    eye = np.clip(1.5 - r / 0.06, 0, 1)[..., None]
    col = col * (1 - eye) + eye * np.array([1.4, 3.8, 2.0])
    return [col.astype(np.float32), a, np.stack([x * 0.4, -y * 0.4], -1).astype(np.float32)]


def papery():
    """Bougainvillea bract: a thin, pointed ovate blade with faint veins."""
    y, x = np.mgrid[0:128, 0:96].astype(np.float32)
    t = 1 - (y + 0.5) / 128; s = (x - 47.5) / 48
    env = 0.97 * np.maximum(np.sin(np.clip(t, 0, 1) ** 0.75 * np.pi), 0) ** 0.65
    a = ndi.gaussian_filter((np.abs(s) < env).astype(np.float32), 0.8)
    f = s / np.maximum(env, 0.05)
    vein = np.exp(-(s / 0.05) ** 2) + 0.5 * (np.cos((t - np.abs(s) * 0.5) * 40) > 0.9)
    l = (0.85 + 0.25 * t) * (1 + 0.12 * f) * (1 - 0.1 * vein)
    return [np.repeat(l[..., None], 3, -1), a, np.stack([-f * 0.4, np.zeros_like(f)], -1)]


def mulch():
    c, _, nm = load('wood_chips')
    c, nm = c[:900, :900], nm[:900, :900]
    c = c / c.reshape(-1, 3).mean(0)
    l = lum(c)[..., None]
    c = (l + (c - l) * 0.45) ** 0.8
    return fit([c, np.ones(c.shape[:2], np.float32), nm], 496, 496)


pp, an, fe = load('potted_plant_02'), load('anthurium_botany_01'), load('fern_02')
aro1 = cut(pp, (60, 10, 915, 1300), keep=0.45, gamma=0.8, clean=12)
aro2 = cut(pp, (870, 30, 1470, 985), keep=0.45, gamma=0.8, clean=12)
heart = cut(pp, (185, 1130, 815, 2048), keep=0.25, gamma=0.5, clean=12)
heart2 = cut(pp, (870, 30, 1470, 985), keep=0.25, gamma=0.5, clean=12)
# Anthurium scans lie on their side; the petiole end becomes the base.
p1 = cut(an, (90, 1480, 1470, 2000), turns=1, gamma=0.9)
p2 = cut(an, (30, 1000, 1410, 1490), turns=3, gamma=0.9)
p3 = cut(an, (455, 655, 1320, 995), turns=1, gamma=0.9)
f1 = cut(fe, (175, 225, 485, 1945)); f2 = cut(fe, (638, 48, 935, 1566))

S = 2048
alb = np.zeros((S, S, 4), np.float32); nor = np.zeros((S, S, 3), np.float32); nor[..., :2] = 0.5
meta = {}
enc = lambda c: np.where(c <= 0.0031308, c * 12.92, 1.055 * np.clip(c, 0, 1) ** (1 / 2.4) - 0.055)


def put(g, leaf, x, y, w, h):
    c, a, nm = fit(leaf, w - 12, h - 12)
    sl = (slice(y + 6, y + h - 6), slice(x + 6, x + w - 6))
    alb[y:y + h, x:x + w, :3] = enc(np.array(0.25))
    alb[sl + (slice(0, 3),)] = enc(np.clip(c, 0.25, 3.9) * 0.25); alb[sl + (3,)] = np.clip(a, 0, 1)
    nor[sl + (slice(0, 2),)] = np.clip(nm, -1, 1) * 0.5 + 0.5
    meta.setdefault(g, []).append({'uv': [(x + 6) / S, 1 - (y + h - 6) / S, (x + w - 6) / S, 1 - (y + 6) / S], 'aspect': (w - 12) / (h - 12)})


put('split', lobed(aro1, 1), 0, 0, 480, 560)
put('split', lobed(aro2, 7), 480, 0, 480, 560)
put('alocasia', aro1, 960, 0, 400, 560)
put('alocasia', aro2, 1360, 0, 380, 560)
put('heart', heart, 0, 560, 340, 460)
put('heart', heart2, 340, 560, 320, 460)
put('paddle', oblong(p1, 120, 500), 660, 560, 132, 512)
put('paddle', oblong(p2, 120, 500), 840, 560, 132, 512)
put('ti', ti(p3), 1020, 560, 160, 480)
put('fern', frond(p1, 1), 1180, 560, 150, 640)
put('fern', frond(p2, 2), 1330, 560, 150, 640)
put('bract', gradient(p3), 1480, 560, 108, 268)
put('tube', gradient(p3, (0.05, 0.9, 0.2), 0.8), 1480, 840, 76, 268)
put('strap', oblong(p3), 1600, 560, 100, 400)
put('star', star(0), 1720, 600, 140, 140)
put('star', star(1), 1720, 740, 140, 140)
put('papery', papery(), 1880, 600, 108, 140)
put('mulch', mulch(), 0, 1100, 508, 508)
put('bark', [np.ones((64, 64, 3), np.float32) * (0.9 + 0.2 * np.random.default_rng(0).random((1, 64, 1))), np.ones((64, 64), np.float32), np.zeros((64, 64, 2), np.float32)], 600, 1300, 76, 76)
q = lambda x: Image.fromarray(np.clip(np.round(x * 255), 0, 255).astype(np.uint8))
q(alb).save(f'{W}/sheet2.png'); q(nor).save(f'{W}/sheet2n.png')
json.dump(meta, open(f'{W}/sheet2.json', 'w'))
q(alb[..., :3] * alb[..., 3:] + 0.3 * (1 - alb[..., 3:])).resize((1024, 1024)).save(f'{W}/sheet2.jpg')
