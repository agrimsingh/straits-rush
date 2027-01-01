"""Bakes the Fullerton material atlas (2048 x 2048, sRGB).
python3 bake.py ROOMS_DIR PANO_DIR PANO_JSON DUMP RELIEF_NPZ OUT.webp
Layout (pixels, top-left origin):
  y 0..512      16 pre-rendered rooms, 256 x 256 each, from the studio's Blender room library
  y 512..768    night surroundings seen from One Fullerton, azimuth across, elevation -30..70 degrees down the strip
  y 768..1024   two strips of the road front of One Fullerton (s -84..-18, -18..48; y 8.25..0):
                R tone, G occlusion, B lamp light
  y 1024..1664  relief of the hotel's east front (s -64..64, y 40..0): R occlusion, G grazing light, B depth
  y 1664..1920  the same behind the columns (s -45..45): y 19..8, then y 28.5..23.5; two detail tiles beside it
  y 1920..2048  unused
"""
import glob, json, sys
import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage as nd

rooms_dir, pano_dir, pano_json, dump, relief_npz, out = sys.argv[1:7]
rng = np.random.default_rng(7)
ROOMS = ['open-loft', 'open-collab', 'diner-casual', 'cafe-roastery', 'chinese-formal', 'lounge-heritage', 'sushi-counter', 'condo-lobby',
         'bar', 'bakery-cafe', 'fast-food', 'korean-grill', 'hotel-grand', 'hotel-classic', 'hotel-lobby-boutique', 'home-living']

def lin(a): return np.where(a <= .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4)
def srgb(a):
    a = np.clip(a, 0, 1); return np.where(a <= .0031308, a * 12.92, 1.055 * a ** (1 / 2.4) - .055)
def load(p): return lin(np.asarray(Image.open(p).convert('RGB'), np.float32) / 255)
def lum(a): return a @ np.array([.2126, .7152, .0722], np.float32)
def resize(a, w, h): return np.stack([np.asarray(Image.fromarray(a[..., i].astype(np.float32)).resize((w, h), Image.LANCZOS)) for i in range(a.shape[2])], -1)

A = np.zeros((2048, 2048, 3), np.float32)

# ---- rooms: even out exposure and take the daylight out of far windows
for k, name in enumerate(ROOMS):
    im = load(glob.glob(f'{rooms_dir}/*_{name}.png')[0])
    sky = np.clip((im[..., 2] - im[..., 0] * 1.15) * 6, 0, 1) * np.clip((lum(im) - .15) * 4, 0, 1)
    sky = nd.gaussian_filter(sky, 2)[..., None]
    im = im * (1 - sky) + (lum(im)[..., None] * np.array([.16, .13, .11])) * sky
    im = im * (.3 / max(lum(im).mean(), 1e-3))
    im = np.where(im < .7, im, .7 + .3 * (1 - np.exp(-(im - .7) / .3)))
    # Local contrast, so that furnishings survive at race distance.
    l = lum(im)[..., None]
    im = im * np.clip(1 + (l - nd.gaussian_filter(l[..., 0], im.shape[0] / 12)[..., None]) * 2.5, .5, 1.8)
    r, c = divmod(k, 8)
    A[r * 256:(r + 1) * 256, c * 256:(c + 1) * 256] = resize(np.clip(im, 0, 1), 256, 256)

# ---- panorama
PW, PH = 2048, 256
az = (np.arange(PW) + .5) / PW * 2 * np.pi - np.pi
el = np.radians(70 - (np.arange(PH) + .5) / PH * 100)
AZ, EL = np.meshgrid(az, el)
D = np.stack([np.cos(EL) * np.cos(AZ), np.sin(EL), np.cos(EL) * np.sin(AZ)], -1)
acc = np.zeros((PH, PW, 3)); wsum = np.zeros((PH, PW))
for v in json.load(open(pano_json)):
    im = load(f"{pano_dir}/{v['id']}.jpg"); h, w = im.shape[:2]
    c = np.array(v['cam']); f = c[3:] - c[:3]; f /= np.linalg.norm(f)
    r = np.cross(f, [0, 1, 0]); r /= np.linalg.norm(r); u = np.cross(r, f)
    t = np.tan(np.radians(v['fov']) / 2)
    z = D @ f; zs = np.maximum(z, 1e-3)
    x = (D @ r) / zs / (t * w / h); y = (D @ u) / zs / t
    wt = np.clip(1 - np.maximum(abs(x), abs(y)), 0, 1) * (z > 0)
    wt = wt ** 2
    px = (x * .5 + .5) * w; py = (.5 - y * .5) * h
    for i in range(3): acc[..., i] += nd.map_coordinates(im[..., i], [py, px], order=1, mode='nearest') * wt
    wsum += wt
pano = acc / np.maximum(wsum, 1e-6)[..., None]
pano[wsum < 1e-4] = [.01, .01, .012]
A[512:768] = pano

# ---- road front elevation
meta = json.load(open(dump + '.json')); names = meta['list']
T = np.fromfile(dump + '.bin', np.float32).reshape(-1, 10)
S0, S1, Y1, RES = -84., 48., 8.25, 4096 / 132
EW, EH = 4096, 256
depth = np.full((EH, EW), 99., np.float32); mid = np.full((EH, EW), -1, np.int32)
for t in T:
    P = t[:9].reshape(3, 3)
    if P[:, 2].min() < -10.6 or P[:, 2].max() > -7.5: continue  # skip overhangs and anything deep inside
    X = (P[:, 0] - S0) * RES; Y = (Y1 - P[:, 1]) * RES
    x0, x1 = max(int(X.min()), 0), min(int(X.max()) + 1, EW - 1); y0, y1 = max(int(Y.min()), 0), min(int(Y.max()) + 1, EH - 1)
    if x1 < x0 or y1 < y0: continue
    den = (Y[1] - Y[2]) * (X[0] - X[2]) + (X[2] - X[1]) * (Y[0] - Y[2])
    if abs(den) < 1e-6: continue
    gx, gy = np.meshgrid(np.arange(x0, x1 + 1) + .5, np.arange(y0, y1 + 1) + .5)
    a = ((Y[1] - Y[2]) * (gx - X[2]) + (X[2] - X[1]) * (gy - Y[2])) / den
    b = ((Y[2] - Y[0]) * (gx - X[2]) + (X[0] - X[2]) * (gy - Y[2])) / den
    c = 1 - a - b
    z = a * P[0, 2] + b * P[1, 2] + c * P[2, 2]
    sub = depth[y0:y1 + 1, x0:x1 + 1]
    m = (a >= -.01) & (b >= -.01) & (c >= -.01) & (z < sub)
    sub[m] = z[m]; mid[y0:y1 + 1, x0:x1 + 1][m] = int(t[9])
def isin(*n): return np.isin(mid, [names.index(k) for k in n if k in names])
clad = isin('clad', 'cladBlock'); vent = isin('blade', 'void', 'bladePale'); groove = isin('groove')
hgt = np.where(depth > 50, -1.0, np.clip(-9.3 - depth, -1.0, .3))  # outward from the cladding face

def noise(shape, sy, sx, seed):
    g = np.random.default_rng(seed).standard_normal(shape)
    g = nd.gaussian_filter(g, (sy, sx), mode='wrap'); return (g - g.mean()) / (g.std() + 1e-9)

# Occlusion from the height field: how much the surroundings rise above each texel.
occ = np.zeros_like(hgt)
for i in range(12):
    ang = i / 12 * 2 * np.pi; best = np.zeros_like(hgt)
    for rad in (2, 4, 7, 11, 16, 24):
        dy, dx = int(round(np.sin(ang) * rad)), int(round(np.cos(ang) * rad))
        sh = np.roll(np.roll(hgt, dy, 0), dx, 1)
        best = np.maximum(best, (sh - hgt) / (rad / RES))
    occ += best / np.sqrt(1 + best ** 2)
ao = 1 - occ / 12
# Soft contact shade on the faces beside every recess.
recess = ((hgt < -.08) | vent).astype(np.float32)
contact = nd.gaussian_filter(recess, 3.0)
ao_face = np.clip(1 - contact * .9, .3, 1)
ao = np.where(clad, np.minimum(ao, ao_face), ao)

# Per-cassette tone.
lab, nlab = nd.label(clad & (hgt > -.03))
tone_c = rng.normal(0, 1, nlab + 1)
yy, xx = np.mgrid[0:EH, 0:EW]
ym = Y1 - (yy + .5) / RES; sm = S0 + (xx + .5) / RES
# Long bands are split into 1.5 m cassettes.
cas = np.floor(sm / 1.5).astype(int) + np.floor(ym / 1.2).astype(int) * 97
cas_t = np.random.default_rng(3).normal(0, 1, 4096)[cas % 4096]
tone = .5 + .07 * np.where(np.bincount(lab.ravel())[lab] > 6000, cas_t, tone_c[lab])
tone += .05 * noise((EH, EW), 20, 60, 1) + .025 * noise((EH, EW), 4, 6, 2)
# Run-off: dirt leaves every recess and vent and runs down in streaks of uneven length.
src = ((recess > 0) & (yy > 2)).astype(np.float32) * np.where(vent, 1.6, .7)
length = np.clip(.35 + .3 * noise((1, EW), .1, 1.5, 4)[0] + .25 * noise((1, EW), .1, 12, 5)[0], .05, 1.5)
strength = np.clip(noise((1, EW), .1, 2, 6)[0] * .6 + noise((1, EW), .1, 25, 8)[0] * .6 + .2, 0, 1.5)
run = np.zeros_like(hgt); cur = np.zeros(EW)
decay = np.exp(-1 / (length * RES))
for y in range(EH):
    cur = np.maximum(cur * decay, src[y] * strength)
    run[y] = cur
run *= ~recess.astype(bool)
tone -= .16 * np.clip(run, 0, 1.2)
tone -= .14 * np.exp(-np.maximum(ym, 0) / .7) * (.7 + .3 * noise((EH, EW), 6, 10, 9))

# Lamp light on the front: pools under the eave fittings and spill out of the portals.
light = np.zeros_like(hgt)
for L in meta['lights']:
    if L['type'] != 'spot' or not (-12 < L['o'] < -6) or L['y'] < 5.5: continue
    dx = sm - L['s']; dy = L['y'] - ym
    w = .8 + np.maximum(dy, 0) * .55
    light += np.where(dy > 0, np.exp(-(dx / w) ** 2) * (.35 + .65 * np.exp(-dy / 4.5)), 0) * .6
for a, b in ((-60.5, -52), (-42.5, -34)):
    d = np.maximum(np.maximum(a - sm, sm - b), 0) + np.maximum(ym - 4.8, 0)
    light += .5 * np.exp(-d / 1.2)
E = np.stack([np.clip(tone, 0, 1), np.clip(ao, 0, 1), np.clip(light, 0, 1)], -1)
E = resize(E, 4096, 128)
A[768:896] = E[:, :2048]; A[896:1024] = E[:, 2048:]

# ---- hotel relief, 16 px per metre
Z = np.load(relief_npz)
half = lambda a: a.astype(np.float32).reshape(a.shape[0] // 2, 2, a.shape[1] // 2, 2, 3).mean((1, 3))
A[1024:1664] = half(Z['front'])
back = half(Z['back'])[:, (64 - 45) * 16:(64 + 45) * 16]
A[1664:1840, :1440] = back[(40 - 19) * 16:(40 - 8) * 16]
A[1840:1920, :1440] = back[int(11.5 * 16):264]

# ---- tiling detail, 256 px tiles with an 8 px wrapped gutter (240 px period)
def tile(k, f):
    t = f(240); t = np.pad(t, ((8, 8), (8, 8), (0, 0)), mode='wrap')
    A[1664:1920, 1536 + k * 256:1792 + k * 256] = np.clip(t, 0, 1)
def fbm(n, seed, base=40, aniso=1.):
    o = np.zeros((n, n))
    for i, s in enumerate((base, base / 2, base / 4, base / 9, base / 20)): o += noise((n, n), s * aniso, s, seed + i) * .6 ** i
    return o / o.std()
def slopes(h, k):
    gy, gx = np.gradient(h); return np.clip(.5 + gx * k, 0, 1), np.clip(.5 - gy * k, 0, 1)
# 0: weathered stone: R tone, G streaking, B pitting
tile(0, lambda n: np.stack([.5 + .16 * fbm(n, 20), np.clip(.5 + .25 * fbm(n, 30, 6, 8), 0, 1), .5 + .18 * fbm(n, 40, 5)], -1))
# 2: curtain folds
def folds(n):
    x = np.arange(n) / n; ph = noise((1, n), .1, 10, 60)[0]
    f = .5 + .3 * np.sin(x * 2 * np.pi * 14 + ph * 1.5) + .15 * np.sin(x * 2 * np.pi * 31 + ph)
    f = np.tile(f, (n, 1)) + .08 * fbm(n, 61, 20)
    return np.stack([f, f * (.6 + .4 * np.linspace(1, .3, n)[:, None]), .5 + .2 * fbm(n, 70, 15)], -1)
tile(1, folds)
img = Image.fromarray((srgb(A) * 255 + .5).astype(np.uint8))
img.save(out, quality=92, method=6)
print('wrote', out)
