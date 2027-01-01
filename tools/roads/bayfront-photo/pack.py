"""Pack generated photographic textures for bayfront-photo into one colour sheet and one alpha sheet.
python3 tools/roads/bayfront-photo/pack.py SRC_DIR OUT_DIR
Layer order must match L in src/world/roads/iterate/bayfront-photo/kit.ts."""
import sys, os, math
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter
from scipy import ndimage

SRC, OUT = sys.argv[1], sys.argv[2]
N, COLS = 512, 6
os.makedirs(OUT, exist_ok=True)
rng = np.random.default_rng(7)

def load(n): return np.asarray(Image.open(f'{SRC}/{n}.jpg').convert('RGB').resize((1024, 1024), Image.LANCZOS)).astype(np.float32) / 255
def quad(a, i, m=8):
    x, y = (i % 2) * 512, (i // 2) * 512
    return rs(a[y + m:y + 512 - m, x + m:x + 512 - m])
def rs(a, w=N, h=N):
    im = Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)).resize((w, h), Image.LANCZOS)
    return np.asarray(im).astype(np.float32) / 255
def arr(im): return np.asarray(im).astype(np.float32) / 255
def img(a): return Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8))

def seamless(a, axes=(0, 1), band=0.18):
    """Cross-fade each edge into the half-shifted copy."""
    for ax in axes:
        t = np.linspace(0, 1, N)
        w = np.clip(np.minimum(t, 1 - t) / band, 0, 1); w = w * w * (3 - 2 * w)
        w = w[:, None, None] if ax == 0 else w[None, :, None]
        b = np.roll(a, N // 2, axis=ax)
        # Keep contrast through the blend.
        m = a.mean((0, 1))
        k = 1 / np.sqrt(w ** 2 + (1 - w) ** 2)
        a = np.clip(m + ((a - m) * w + (b - m) * (1 - w)) * k, 0, 1)
    return a
def flatten(a, s=60):
    """Remove broad lighting gradients."""
    lo = ndimage.gaussian_filter(a.mean(2), s, mode='reflect')[..., None]
    return np.clip(a * (lo.mean() / np.maximum(lo, 0.05)), 0, 1)
def tone(a, mean=None, sat=1.0, con=1.0):
    l = a.mean(2, keepdims=True); a = l + (a - l) * sat
    m = a.mean((0, 1)); a = m + (a - m) * con
    if mean is not None: a = a * (mean / max(a.mean(), 1e-3))
    return np.clip(a, 0, 1)

def key(a, bg):
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    if bg == 'g':
        d = np.minimum(r, b) - g
        al = 1 - np.clip((d + 0.02) / 0.3, 0, 1)
        al = ndimage.grey_erosion(al, size=2)
        c = a.copy(); c[..., 2] = np.minimum(b, g * 0.85); c[..., 0] = np.minimum(r, g * 1.08 + 0.04)
        return c, al
    if bg == 'm':
        d = np.minimum(r, b) - g  # magenta
        ref = np.median(d[:10, :10])
        al = 1 - np.clip((d - ref * 0.35) / (ref * 0.4), 0, 1)
    else:
        d = b - np.maximum(r, g)
        ref = np.median(d[:10, :10])
        al = 1 - np.clip((d - ref * 0.25) / (ref * 0.45), 0, 1)
    al = ndimage.grey_erosion(al, size=3)
    c = a.copy()
    if bg == 'm':
        c[..., 2] = np.minimum(b, g + (r - g) * 0.3 + 0.02)
    else:
        c[..., 2] = np.minimum(b, np.maximum(r, g) + 0.04)
    return np.clip(c, 0, 1), al
def bleed(c, al):
    solid = al > 0.8
    idx = ndimage.distance_transform_edt(~solid, return_distances=False, return_indices=True)
    f = c[idx[0], idx[1]]
    far = ndimage.gaussian_filter(f, (6, 6, 0))
    dist = ndimage.distance_transform_edt(~solid)[..., None]
    f = np.where(dist > 4, far, f)
    return np.where(solid[..., None], c, f)
def cutout(a, i, bg, fit=True, rot=0):
    x, y = (i % 2) * 512, (i // 2) * 512
    q = a[y:y + 512, x:x + 512]
    if rot:
        col = tuple(int(v * 255) for v in q[5, 5])
        q = arr(img(q).rotate(rot, Image.BICUBIC, fillcolor=col))
    c, al = key(q, bg)
    c = bleed(c, al)
    ys, xs = np.where(al > 0.5)
    y0, y1, x0, x1 = ys.min(), ys.max(), xs.min(), xs.max()
    if fit:
        # Stretch to fill, keeping a small clear border.
        c2 = rs(c[y0:y1, x0:x1], N - 16, N - 12); a2 = rs(al[y0:y1, x0:x1], N - 16, N - 12)
        C = np.pad(c2, ((8, 4), (8, 8), (0, 0)), mode='edge'); A = np.pad(a2, ((8, 4), (8, 8)))
        return C, A
    return c, al

def fringe(tex, seed):
    """Ragged top edge cut from a foliage texture, following its leaves."""
    r = np.random.default_rng(seed)
    l = ndimage.gaussian_filter(tex.mean(2), 2.5, mode='wrap'); l = (l - l.mean()) / l.std()
    wave = ndimage.gaussian_filter1d(r.normal(size=N), 18, mode='wrap'); wave /= wave.std()
    y = np.linspace(0, 1, N)[:, None]
    f = (y - 0.4) * 11 + np.clip(l, -2, 1.6) * 0.8 + wave[None] * 0.45
    al = np.clip(f * 2 + 0.5, 0, 1); al[:6] = 0; al[-40:] = 1
    return tex, al
def tuft(tex, seed):
    r = np.random.default_rng(seed)
    l = ndimage.gaussian_filter(tex.mean(2), 3, mode='wrap'); l = (l - l.mean()) / l.std()
    y, x = np.mgrid[-1:1:N * 1j, -1:1:N * 1j]
    ang = np.arctan2(y, x); wob = sum(np.sin(ang * k + r.uniform(0, 6)) * 0.08 for k in (3, 5, 7))
    f = (0.66 + wob - np.hypot(x, y)) * 8 + np.clip(l, -2, 1.6) * 0.9
    al = np.clip(f * 2 + 0.5, 0, 1) * (np.hypot(x, y) < 0.97)
    return tex, al

def font(s, b=True):
    for p in ['/System/Library/Fonts/Supplemental/Arial Bold.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf']:
        if os.path.exists(p): return ImageFont.truetype(p, s)
    return ImageFont.load_default()
def wear(im, k=0.08):
    a = arr(im.convert('RGB')); n = ndimage.gaussian_filter(rng.normal(size=(N, N)), 6); n /= n.std()
    g = rng.normal(size=(N, N))
    return np.clip(a * (1 + k * n[..., None] * 0.5 + 0.02 * g[..., None]), 0, 1)

def signs():
    """Rows: 0-64 street name plate; 64-192 keep-left disc, no-entry, warning, u-turn; 192-320 green direction board; 320-512 timetable and info."""
    im = Image.new('RGB', (N, N), (120, 120, 120)); d = ImageDraw.Draw(im)
    d.rectangle((0, 0, 512, 64), fill=(22, 34, 62)); d.text((256, 32), 'Bayfront Avenue', font=font(44), fill=(235, 235, 230), anchor='mm')
    def disc(cx, col, rim=(240, 240, 240)):
        d.rectangle((cx - 64, 64, cx + 64, 192), fill=col); d.ellipse((cx - 60, 68, cx + 60, 188), fill=rim); d.ellipse((cx - 55, 73, cx + 55, 183), fill=col)
    disc(64, (20, 80, 170))
    d.line((90, 128, 44, 128), fill='white', width=14); d.polygon([(26, 128), (58, 100), (58, 156)], fill='white')
    disc(192, (190, 30, 30)); d.rectangle((152, 118, 232, 138), fill='white')
    d.rectangle((256, 64, 384, 192), fill=(235, 180, 20)); d.polygon([(320, 70), (378, 184), (262, 184)], fill=(20, 20, 20)); d.polygon([(320, 92), (362, 174), (278, 174)], fill=(240, 190, 30))
    d.rectangle((315, 118, 325, 152), fill=(20, 20, 20)); d.rectangle((315, 158, 325, 168), fill=(20, 20, 20))
    disc(448, (20, 80, 170))
    d.arc((424, 96, 472, 144), 180, 360, fill='white', width=11); d.line((466, 120, 466, 164), fill='white', width=11); d.line((430, 120, 430, 140), fill='white', width=11); d.polygon([(412, 138), (448, 138), (430, 164)], fill='white')
    d.rectangle((0, 192, 512, 320), fill=(18, 92, 60)); d.rectangle((6, 198, 506, 314), outline=(230, 230, 225), width=4)
    d.text((30, 232), 'City', font=font(40), fill=(235, 235, 230), anchor='lm'); d.text((30, 282), 'Gardens by the Bay', font=font(36), fill=(235, 235, 230), anchor='lm')
    d.polygon([(450, 208), (478, 240), (460, 240), (460, 262), (440, 262), (440, 240), (422, 240)], fill=(235, 235, 230))
    d.rectangle((0, 320, 256, 512), fill=(225, 225, 218))
    for i in range(14): d.rectangle((14, 334 + i * 12, 14 + int(rng.uniform(120, 228)), 339 + i * 12), fill=(60, 60, 64) if i % 4 else (30, 90, 160))
    d.rectangle((256, 320, 512, 512), fill=(30, 32, 36))
    for i in range(5): d.rectangle((270, 336 + i * 34, 270 + int(rng.uniform(100, 220)), 350 + i * 34), fill=(230, 150, 30))
    return wear(im)

def buspole():
    """Bus pole face, drawn tall and stretched to the square."""
    im = Image.new('RGB', (160, 512), (40, 92, 150)); d = ImageDraw.Draw(im)
    d.rectangle((0, 0, 160, 150), fill=(28, 84, 160))
    d.rounded_rectangle((44, 30, 116, 104), 10, outline='white', width=8); d.rectangle((52, 44, 108, 70), fill='white')
    d.ellipse((54, 80, 68, 94), fill='white'); d.ellipse((92, 80, 106, 94), fill='white')
    d.rectangle((0, 150, 160, 190), fill=(20, 50, 100)); d.text((80, 170), '03501', font=font(28), fill='white', anchor='mm')
    d.rectangle((0, 190, 160, 214), fill=(220, 220, 215))
    d.rectangle((0, 214, 160, 400), fill=(70, 140, 90))
    for i, n in enumerate(['97', '106', '133', '502', '518']):
        x, y = 42 + (i % 2) * 76, 240 + (i // 2) * 56
        d.text((x, y), n, font=font(32), fill='white', anchor='mm')
    d.rectangle((0, 400, 160, 512), fill=(215, 215, 210))
    for i in range(8): d.line((14, 414 + i * 12, 146, 414 + i * 12), fill=(90, 90, 95), width=3)
    return wear(im.resize((N, N), Image.LANCZOS))

def chevron():
    im = Image.new('RGB', (N, N), (22, 22, 22)); d = ImageDraw.Draw(im)
    for k in range(4):
        cx = 64 + k * 128
        for j in range(3):
            y = 20 + j * 170
            d.polygon([(cx - 50, y), (cx + 10, y), (cx + 60, y + 80), (cx + 10, y + 160), (cx - 50, y + 160), (cx, y + 80)], fill=(235, 120, 20))
    return wear(im, 0.1)

def erp():
    im = Image.new('RGB', (N, N), (225, 225, 220)); d = ImageDraw.Draw(im)
    d.rectangle((0, 0, 512, 256), fill=(20, 60, 140)); d.rectangle((8, 8, 504, 248), outline='white', width=8)
    d.text((256, 128), 'ERP', font=font(150), fill='white', anchor='mm')
    d.rectangle((0, 256, 512, 512), fill=(230, 230, 225))
    d.polygon([(256, 276), (400, 490), (112, 490)], fill=(190, 30, 30)); d.polygon([(256, 330), (350, 466), (162, 466)], fill=(235, 235, 230))
    d.text((256, 420), '!', font=font(110), fill=(20, 20, 20), anchor='mm')
    return wear(im)

def wayfind():
    """Dark wayfinding board: four slats of destinations."""
    im = Image.new('RGB', (N, N), (34, 36, 40)); d = ImageDraw.Draw(im)
    for i, t in enumerate(['Theatre', 'Shops', 'Museum', 'Car Park']):
        y = i * 128
        d.rectangle((0, y, 512, y + 8), fill=(12, 12, 14))
        d.text((40, y + 66), t, font=font(62), fill=(214, 190, 140), anchor='lm')
        d.polygon([(450, y + 36), (478, y + 66), (450, y + 96)], fill=(214, 190, 140))
    return wear(im)

hard, hard2, misc, more = load('tex-hard'), load('tex-hard2'), load('tex-misc'), load('tex-more')
p1, p2, lv = load('tex-plants'), load('tex-plants2'), load('tex-leaves')
one = np.ones((N, N), np.float32)
clad = quad(hard, 0)
# One panel joint per tile edge: take the span between the two joints.
clad = tone(flatten(rs(hard[4:508, 124:256]), 120), 0.74, 0.5, 1.3); clad[:, :2] *= 0.8; clad[:2] *= 0.82
steel = tone(seamless(flatten(quad(hard, 1))), 0.62, 0.5)
mulch = seamless(tone(quad(hard, 2), 0.13, 0.6, 0.5))
conc = seamless(tone(quad(hard, 3), 0.55, 0.6))
cab = quad(hard2, 0, 2)
soff = seamless(tone(flatten(quad(hard2, 1)), 0.66, 0.5), (1,))
louv = seamless(quad(hard2, 2), (1,))
stone = seamless(tone(quad(hard2, 3), 0.45, 0.7))
pave = load('tex-paving')
pave = tone(rs(pave), 0.52, 0.6, 1.15)
pave = seamless(pave, (1,), 0.08)
strips = load('tex-strips')
def strip(a):
    c, al = key(a, 'b'); c = bleed(c, al)
    rows = np.where(al.mean(1) > 0.02)[0]; y0, y1 = rows.min(), rows.max() - 30
    c, al = c[y0:y1, 100:900], al[y0:y1, 100:900]
    # Fold the right end over the left so the strip repeats.
    k = 120; w = np.linspace(0, 1, k)[None]
    c = c.copy(); al = al.copy()
    c[:, :k] = c[:, :k] * w[..., None] + c[:, -k:] * (1 - w[..., None]); al[:, :k] = al[:, :k] * w + al[:, -k:] * (1 - w)
    c, al = rs(c[:, :-k]), rs(al[:, :-k]); al[:6] = 0; al[-120:] = 1
    return c, al
def core(a): return seamless(tone(flatten(rs(np.concatenate([a, a[::-1]])), 100), None, 0.8))
sr, sg = strip(strips[:512]), strip(strips[512:])
hg = tone(core(strips[760:950, 200:712]), 0.20, 0.8)
hr = tone(core(strips[110:300, 200:712]), 0.19, 0.7)
galv = seamless(tone(quad(misc, 2), 0.6, 0.5))
slat = seamless(quad(misc, 3), (1,))
pa, pb = quad(misc, 0, 30), quad(misc, 1, 30)
cover = seamless(tone(flatten(quad(more, 0)), 0.24, 0.7))
loose = seamless(tone(flatten(quad(more, 1)), 0.19, 0.7, 0.85))
wall = seamless(tone(flatten(quad(more, 2), 100), 0.66, 0.6, 1.3))
bark = seamless(tone(quad(more, 3), 0.36, 0.7))

layers = [(x, one) for x in [clad, steel, mulch, conc, cab, soff, louv, stone, pave, hg, hr, galv, slat, pa, pb, cover, loose, wall, bark, signs(), buspole(), chevron(), erp(), np.full((N, N, 3), 0.8, np.float32)]]
def grade(ca, sat=0.85, gain=1.0):
    c, a = ca; l = c.mean(2, keepdims=True); return np.clip((l + (c - l) * sat) * gain, 0, 1), a
def norm(ca, mean, sat=0.8):
    c, a = ca; l = c.mean(2, keepdims=True); c = l + (c - l) * sat
    return np.clip(c * (mean / c[a > 0.5].mean()), 0, 1), a
p3 = load('tex-plants3')
def k3(i):
    x, y = (i % 2) * 512, (i // 2) * 512
    q = p3[y:y + 512, x:x + 512]
    r, g, b = q[..., 0], q[..., 1], q[..., 2]
    d = np.minimum(r, b) - g
    al = ndimage.grey_erosion(1 - np.clip((d - 0.25) / 0.3, 0, 1), size=3)
    c = q.copy(); c[..., 2] = np.minimum(b, np.maximum(g, r * 0.75)); c[..., 0] = np.where(d > 0.12, np.minimum(r, g * 1.6 + 0.08), r)
    if i < 3:
        al = ndimage.grey_erosion(1 - np.clip((d - 0.08) / 0.25, 0, 1), size=3)
        c[..., 2] = np.minimum(b, g); c[..., 0] = np.where(d > -0.02, np.minimum(r, g * 1.05), r)
    c = bleed(c, al); ys, xs = np.where(al > 0.5); y0, y1, x0, x1 = ys.min(), ys.max(), xs.min(), xs.max()
    return np.pad(rs(c[y0:y1, x0:x1], N - 16, N - 12), ((8, 4), (8, 8), (0, 0)), mode='edge'), np.pad(rs(al[y0:y1, x0:x1], N - 16, N - 12), ((8, 4), (8, 8)))
cuts = [norm(cutout(p1, 0, 'm'), 0.20, 0.7), norm(cutout(p1, 1, 'g'), 0.22, 0.75), norm(cutout(p1, 2, 'g'), 0.24, 0.7), norm(cutout(p1, 3, 'g'), 0.24, 0.75),
        norm(cutout(p2, 0, 'b'), 0.20, 0.5), norm(cutout(p2, 1, 'b'), 0.24, 0.7), norm(cutout(p2, 2, 'b'), 0.21, 0.6), norm(cutout(p2, 3, 'b'), 0.22, 0.75),
        norm(k3(0), 0.30, 0.8), norm(cutout(lv, 1, 'b'), 0.23, 0.8), norm(cutout(lv, 2, 'b', rot=-24), 0.22, 0.75), norm(cutout(lv, 3, 'b'), 0.20, 0.55),
        norm(sg, 0.21, 0.85), norm(sr, 0.20, 0.75), fringe(loose, 3), fringe(cover, 4), tuft(hg, 5), tuft(hr, 6), tuft(loose, 7), tuft(cover, 8),
        norm(k3(1), 0.22, 0.8), norm(k3(2), 0.22, 0.75), norm(k3(3), 0.20, 0.8), (wayfind(), one)]
layers += cuts
rows = math.ceil(len(layers) / COLS)
C = np.zeros((rows * N, COLS * N, 3), np.float32); A = np.ones((rows * N, COLS * N), np.float32)
for i, (c, a) in enumerate(layers):
    y, x = (i // COLS) * N, (i % COLS) * N
    C[y:y + N, x:x + N] = c; A[y:y + N, x:x + N] = a
img(C).save(f'{OUT}/tiles.webp', quality=88, method=5)
img(A).save(f'{OUT}/alpha.webp', quality=85, method=5)
print(len(layers), 'layers', rows, 'rows')
if len(sys.argv) > 3:
    img(C * A[..., None] + (1 - A[..., None]) * 0.5).resize((COLS * 170, rows * 170)).save(sys.argv[3])
