#!/usr/bin/env python3
"""Pack the generated surfaces, boards, foliage and spectators of the Flyer stretch.
python3 pack.py <generated sources> <characters trial-r2 atlas dir> <out dir>
Needs numpy and pillow."""
import json, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

SRC, CAST, OUT = sys.argv[1:4]
os.makedirs(OUT, exist_ok=True)
lum = lambda a: a @ np.array([0.2126, 0.7152, 0.0722], np.float32)
arr = lambda im: np.asarray(im, np.float32) / 255
img = lambda a: Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8))
load = lambda n: Image.open(os.path.join(SRC, n + '.jpg')).convert('RGB')
def save(a, n, q=90): (a if isinstance(a, Image.Image) else img(a)).save(f'{OUT}/{n}.webp', quality=q, method=4)

def blur(a, r):
    """Wrapped box blur, three passes."""
    for _ in range(3):
        for ax in (0, 1):
            c = np.cumsum(np.concatenate([np.take(a, range(-r - 1, 0), ax), a, np.take(a, range(r), ax)], ax), ax, dtype=np.float64)
            n = a.shape[ax]
            a = ((np.take(c, range(2 * r + 1, n + 2 * r + 1), ax) - np.take(c, range(n), ax)) / (2 * r + 1)).astype(np.float32)
    return a

def seamless(a, b=0.18):
    n = a.shape[0]; t = np.abs(np.linspace(-1, 1, n))
    w = np.clip((1 - t) / (b * 2), 0, 1); w = w * w * (3 - 2 * w)
    for ax in (0, 1):
        sh = np.roll(a, n // 2, ax); m = w[:, None, None] if ax == 0 else w[None, :, None]
        mean = a.mean((0, 1))
        a = mean + ((a - mean) * m + (sh - mean) * (1 - m)) / np.sqrt(m * m + (1 - m) ** 2)
    return a

def noise(n, sx, sy, seed):
    r = np.random.default_rng(seed).standard_normal((n, n))
    fy, fx = np.fft.fftfreq(n)[:, None], np.fft.fftfreq(n)[None, :]
    v = np.real(np.fft.ifft2(np.fft.fft2(r) * np.exp(-2 * np.pi ** 2 * ((fx * sx) ** 2 + (fy * sy) ** 2))))
    return np.clip(0.5 + v / v.std() * 0.2, 0, 1).astype(np.float32)

def comb(p, period):
    n = len(p); q = -np.convolve(np.pad(p, 3, mode='edge'), np.ones(7) / 7, 'valid'); best = (-1e9, period, 0)
    for per in np.linspace(period * 0.95, period * 1.05, 41):
        for ph in range(0, int(per)):
            v = q[np.arange(ph, n - 1, per).astype(int)].mean()
            if v > best[0]: best = (v, per, ph)
    _, per, ph = best
    return ph, ph + per * int((n - 1 - ph) // per)

# ---- tiles. Order must match T in src/world/lookdev/stretches/flyer/light.ts.
T = 1024
def neutral(a, chroma, contrast):
    l = lum(a)[..., None]
    c = (a / a.mean((0, 1))) * chroma + (l / l.mean()) * (1 - chroma)
    return np.clip(0.6 * (1 + (c - 1) * contrast), 0, 1)

def organic(n, chroma, k):
    a = arr(load(n).resize((T, T), Image.LANCZOS)); a = a - (blur(a, 96) - a.mean((0, 1))) * 0.8
    return neutral(seamless(a), chroma, k)

def relief(a, k):
    h = lum(a); h = blur(h - blur(h, 24), 1)
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * k; dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * k
    return np.dstack([0.5 - dx * 0.5, 0.5 - dy * 0.5, 0.5 - h * 1.5])

g = lum(arr(load('asphalt2').resize((T, T), Image.LANCZOS)))
g = g - blur(g, 10); g = seamless(g[..., None])[..., 0]
asphalt = np.repeat(np.clip(0.6 + (g - g.mean()) / g.std() * 0.09, 0, 1)[..., None], 3, 2)
pv = load('pavers').resize((T, T), Image.LANCZOS); pg = arr(pv).mean(2)
(y0, y1), (x0, x1) = comb(pg.mean(1), T / 10), comb(pg.mean(0), T / 10)
pavers = neutral(arr(pv.resize((T, T), Image.LANCZOS, box=(x0, y0, x1, y1))), 0.5, 1.0)
A = [asphalt, organic('concrete', 0.1, 1.3), organic('grass', 0.5, 1.0), pavers, organic('bark2', 0.4, 1.0), organic('hedge', 0.5, 0.9), organic('concrete2', 0.1, 0.8)]
B = [relief(a, k) for a, k in zip(A, [6, 5, 4, 8, 6, 5, 5])]
A.append(np.dstack([noise(T, 50, 70, 1), noise(T, 2.2, 2.2, 2), noise(T, 6, 120, 3)]))
B.append(np.dstack([noise(T, 14, 14, 4), noise(T, 3, 60, 5), noise(T, 8, 8, 6)]))
save(np.vstack(A), 'tiles'); save(np.vstack(B), 'tiles-n')

# ---- atlas: twelve boards, braking boards, a marshal panel and the car park deck.
W, H = 2048, 2048
atlas = np.full((H, W, 3), 0.1, np.float32); rects = {}
def put(kind, a, x, y, p=4):
    h, w = a.shape[:2]
    atlas[y - p:y + h + p, x - p:x + w + p] = np.pad(a, ((p, p), (p, p), (0, 0)), mode='edge')
    rects.setdefault(kind, []).append([round((x + 1) / W, 5), round(1 - (y + h - 1) / H, 5), round((x + w - 1) / W, 5), round(1 - (y + 1) / H, 5)])

BW, BH = 1000, 180
for i in range(12):
    sheet, r = load(f'boards{3 + i // 4}'), i % 4
    y0 = r * 256 + 6; y1 = (r + 1) * 256 - (26 if i == 8 else 6)
    w = round(1000 * BH / (y1 - y0))
    a = arr(sheet.crop((12, y0, 1012, y1)).resize((w, BH), Image.LANCZOS)).copy()
    left, right = np.median(a[:, :8], 1)[:, None], np.median(a[:, -8:], 1)[:, None]
    f = np.clip(np.arange(20) / 20, 0, 1)[None, :, None]
    a[:, :20] = left + (a[:, :20] - left) * f; a[:, -20:] = right + (a[:, -20:] - right) * f[:, ::-1]
    l = (BW - w) // 2
    put('board', np.concatenate([np.repeat(left, l, 1), a, np.repeat(right, BW - w - l, 1)], 1), 8 + (i % 2) * 1016, 8 + (i // 2) * 192)

def font(s):
    for p in ('/System/Library/Fonts/Supplemental/DIN Alternate Bold.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'):
        if os.path.exists(p): return ImageFont.truetype(p, s)
    return ImageFont.load_default(s)

wear = noise(512, 10, 10, 9)
def worn(im): a = arr(im); n = arr(img(wear).resize(im.size)); return a * (0.92 + (n[..., None] - 0.5) * 0.3)
for k, t in enumerate(('150', '100', '50')):
    im = Image.new('RGB', (320, 240), (225, 225, 220)); d = ImageDraw.Draw(im)
    d.rectangle((8, 8, 311, 231), outline=(20, 20, 20), width=10); d.text((160, 122), t, font=font(150), fill=(18, 18, 18), anchor='mm')
    put('brake', worn(im), 8 + k * 336, 1170)
im = Image.new('RGB', (240, 240), (16, 16, 18)); d = ImageDraw.Draw(im)
for yy in range(12):
    for xx in range(12): d.ellipse((14 + xx * 18, 14 + yy * 18, 26 + xx * 18, 26 + yy * 18), fill=(40, 220, 90))
put('signal', arr(im), 1020, 1170)
im = Image.new('RGB', (600, 240), (214, 110, 20)); d = ImageDraw.Draw(im)
d.rectangle((0, 0, 600, 70), fill=(25, 25, 28)); d.text((300, 36), 'MARSHAL POST', font=font(52), fill=(235, 235, 230), anchor='mm')
d.text((300, 156), 'MP 07', font=font(120), fill=(20, 20, 20), anchor='mm')
put('marshal', worn(im), 1280, 1170)
deck = load('deck'); dw, dh = deck.size
put('deck', arr(deck.crop((0, int(dh * 0.13), dw, int(dh * 0.88))).resize((1536, 600), Image.LANCZOS)), 8, 1430)
save(atlas, 'atlas', 92)
json.dump(rects, open(f'{OUT}/atlas.json', 'w'))

# ---- foliage cut-outs, 512 px layers.
C = 512; cuts, alphas = [], []
def quad(n, i):
    im = load(n); w, h = im.size; x, y = (i % 2) * w // 2, (i // 2) * h // 2
    return im.crop((x, y, x + w // 2, y + h // 2))
def cut(im, flowers=False, keep=False):
    a = arr(im); bg = np.median(np.concatenate([a[:6].reshape(-1, 3), a[-6:].reshape(-1, 3)]), 0)
    mag = np.minimum(a[..., 0], a[..., 2]) - a[..., 1]; bm = min(bg[0], bg[2]) - bg[1]
    al = np.clip(1 - (mag - 0.04) / (bm * 0.55 - 0.04), 0, 1)
    c = np.clip((a - bg * (1 - al[..., None])) / np.maximum(al[..., None], 0.25), 0, 1)
    spill = np.maximum(0, np.minimum(c[..., 0], c[..., 2]) - c[..., 1] * 0.9); c[..., 0] -= spill; c[..., 2] -= spill
    if not flowers: c[..., 0] = np.minimum(c[..., 0], c[..., 1] * 0.95); c[..., 2] = np.minimum(c[..., 2], c[..., 1] * 0.8)
    ys, xs = np.where(al > 0.5)
    y0, y1, x0, x1 = [int(v) for v in (np.percentile(ys, 0.2), np.percentile(ys, 99.8), np.percentile(xs, 0.2), np.percentile(xs, 99.8))]
    box = (x0, y0, x1 + 1, y1 + 1)
    w = (al > 0.9).astype(np.float32)[..., None]; mean = (c * w).sum((0, 1)) / max(1, w.sum())
    cb = arr(img(c * w).crop(box).filter(ImageFilter.GaussianBlur(10))); wb = arr(img(w[..., 0]).crop(box).filter(ImageFilter.GaussianBlur(10)))[..., None]
    fill = np.where(wb > 0.05, cb / np.maximum(wb, 0.05), mean)
    cc = arr(img(c).crop(box)); aa = arr(img(al).crop(box)); k = np.clip((aa - 0.5) * 2, 0, 1)[..., None]
    cc = fill * (1 - k) + cc * k
    # Every layer has the same mean luminance, so one tint serves all.
    gain = 0.1 / (lum(mean ** 2.2)); cc = np.clip((cc ** 2.2) * gain, 0, 1) ** (1 / 2.2); mean = np.clip((mean ** 2.2) * gain, 0, 1) ** (1 / 2.2)
    pad = 12; S = C - 2 * pad; sw = sh = S
    if keep:
        asp = (x1 - x0) / (y1 - y0); sw, sh = (S, int(S / asp)) if asp > 1 else (int(S * asp), S)
    ox, oy = (C - sw) // 2, C - pad - sh
    Cc = np.ones((C, C, 3), np.float32) * mean; Aa = np.zeros((C, C), np.float32)
    Cc[oy:oy + sh, ox:ox + sw] = arr(img(cc).resize((sw, sh), Image.LANCZOS)); Aa[oy:oy + sh, ox:ox + sw] = arr(img(aa).resize((sw, sh), Image.LANCZOS))
    cuts.append(Cc); alphas.append(Aa)
# 0-3 fine twigs, 4-7 broad twigs, 8-10 clusters, 11-12 fronds, 13-16 shrubs
for i in range(4): cut(quad('twigs1', i))
for i in range(4): cut(quad('twigs2', i))
for n in ('cluster', 'spray1', 'spray5'): cut(load(n))
cut(quad('fronds', 0)); cut(quad('fronds', 1))
cut(quad('fronds', 2), True, True); cut(quad('fronds', 3), False, True); cut(quad('plants2', 1), False, True); cut(quad('plants2', 3), True, True)
save(np.vstack(cuts), 'leaves', 88); save(np.vstack(alphas), 'leaves-a', 90)

# ---- spectators: a subset of the multi-view cast, only figures with recorded text-only prompts.
d = json.load(open(f'{CAST}/figures.json'))
alb = Image.open(f'{CAST}/albedo.webp').convert('RGBA'); rel = Image.open(f'{CAST}/relief.webp').convert('RGBA')
pool = [p for p in d['people'] if p['id'].startswith('lib') and p['kind'] == 'stand' and p['n'] == 4 and not p.get('stands')]
# Deal across pose combinations so that no single pose dominates.
groups = {}
for p in pool: groups.setdefault((p['calm'], p['hot']), []).append(p)
chosen = []
while len(chosen) < 40 and any(groups.values()):
    for k in sorted(groups):
        if groups[k] and len(chosen) < 40: chosen.append(groups[k].pop(0))
K = 0.75; CW = 2048
items = []
for pi, p in enumerate(chosen):
    for j in range(8):
        v = d['views'][p['v'] + j]; x, y, w, h = v['r']
        items.append((pi * 8 + j, v, int(round(w * K / 2)) * 2, int(round(h * K / 2)) * 2))
items.sort(key=lambda t: -t[3])
x = y = row = 0; place = {}
for i, v, w, h in items:
    if x + w + 4 > CW: x = 0; y += row + 4; row = 0
    place[i] = (x, y); x += w + 4; row = max(row, h)
CH = (y + row + 7) // 8 * 8
ca = np.zeros((CH, CW, 4), np.uint8); ca[..., :3] = 100; cr = np.zeros((CH // 2, CW // 2, 4), np.uint8); cr[..., :3] = (128, 128, 110)
views = [None] * len(items)
for i, v, w, h in items:
    sx, sy, sw, sh = v['r']; px, py = place[i]
    # Resize channels apart so colour under zero alpha survives.
    src = np.asarray(alb.crop((sx, sy, sx + sw, sy + sh)))
    for c in range(4): ca[py:py + h, px:px + w, c] = np.asarray(Image.fromarray(src[..., c]).resize((w, h), Image.LANCZOS))
    rs = np.asarray(rel.crop((sx // 2, sy // 2, (sx + sw) // 2, (sy + sh) // 2)))
    for c in range(4): cr[py // 2:(py + h) // 2, px // 2:(px + w) // 2, c] = np.asarray(Image.fromarray(rs[..., c]).resize((w // 2, h // 2), Image.BILINEAR))
    kx, ky = w / sw, h / sh
    views[i] = {'r': [px, py, w, h], 'o': [round(v['o'][0] * kx, 1), round(v['o'][1] * ky, 1)], 'sh': v['sh'], 'h': v['h'], 'arms': int(v['arms'][0][2] + 2 * v['arms'][1][2])}
people = [{'id': p['id'], 'calm': p['calm'], 'hot': p['hot'], **({'top': p['top']} if p.get('top') else {})} for p in chosen]
json.dump({'size': [CW, CH], 'ppm': d['ppm'] * K, 'depth': d['depth'], 'people': people, 'views': views}, open(f'{OUT}/crowd.json', 'w'))
save(Image.fromarray(ca[..., :3]), 'crowd', 88); save(Image.fromarray(ca[..., 3]), 'crowd-a', 90)
save(Image.fromarray(cr[..., :3]), 'crowd-n', 88); save(Image.fromarray(cr[..., 3]), 'crowd-m', 85)
print('crowd', CW, CH)
