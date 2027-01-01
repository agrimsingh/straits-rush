"""Unique road surface for a stretch, and the tiled grain.
python surface.py EXPORT_DIR SCAN_DIR OUT_DIR   (SCAN_DIR '-' skips grain.webp)
Route maps: columns run across from d=-HALF to HALF, rows along from s0.
paint: white, yellow, red masks. wear: R tone, G height, B iron."""
import json, sys, os
import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter, zoom

D, SC, O = sys.argv[1:4]; os.makedirs(O, exist_ok=True)
J = json.load(open(f'{D}/scene.json')); RT = np.array(J['route']); S0, S1 = J['s0'], J['s1']; LEN = S1 - S0
W, H, HALF = J.get('paint', [1024, 8192, 10.0])
SITE = J.get('site', {})
ppm = H / LEN
rng = np.random.default_rng(11)
u8 = lambda a: (np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)
row = lambda q: int(np.clip((q - S0) * ppm, 0, H))
colx = lambda d: int(np.clip((d + HALF) / (2 * HALF) * W, 0, W))


def noise(cx, cy, shape=(H, W), octaves=3):
    """fbm with cells of cx by cy metres."""
    out = np.zeros(shape, np.float32); amp = 1.
    for o in range(octaves):
        nx = max(2, int(2 * HALF / cx * 2 ** o)); ny = max(2, int(LEN / cy * 2 ** o))
        g = rng.standard_normal((ny + 3, nx + 3)).astype(np.float32)
        z = zoom(g, (shape[0] / ny, shape[1] / nx), order=3)[:shape[0], :shape[1]]
        out += amp * z; amp *= .5
    return (out - out.mean()) / out.std()


s = (S0 + (np.arange(H) + .5) / H * LEN).astype(np.float32); x = (-HALF + (np.arange(W) + .5) / W * 2 * HALF).astype(np.float32)
X, S = np.meshgrid(x, s)
hw = np.interp(s, RT[:, 0], RT[:, 7]).astype(np.float32)[:, None]
line = gaussian_filter(np.interp(s, RT[:, 0], RT[:, 9]), 5 * ppm).astype(np.float32)[:, None]
E = hw - np.abs(X)

big, mid, fine = noise(8, 20), noise(2, 4), noise(.12, .12, octaves=2)
long_ = noise(1.5, 40)
tone = 1 + .02 * big + .01 * mid + .012 * long_
hgt = .003 * noise(4, 9, octaves=2) + .0008 * mid

# Traffic lanes.
L = np.array([l or [0, 3.6, 0] for l in J['lanes']], np.float32)
left = np.interp(s - S0, np.arange(len(L)), L[:, 0])[:, None]; lw = np.interp(s - S0, np.arange(len(L)), L[:, 1])[:, None]
on = gaussian_filter((L[:, 2] > 0).astype(float), 3); on = np.interp(s - S0, np.arange(len(L)), on)[:, None]
u = (left - X) / lw; lc = (u - np.floor(u) - .5) * lw; inl = ((u > 0) & (u < 4)) * on
wheel = np.exp(-((np.abs(lc + .06 * big) - .85) / .45) ** 2) * inl
tone -= .07 * wheel * (.8 + .3 * long_); hgt -= .003 * wheel

# Rubber along the racing line: one broad, faint band, a little heavier into each corner.
load = np.full(H, .4, np.float32)
for c in J['corners']:
    load = np.maximum(load, .4 + .6 * np.clip((s - (c['s0'] - 70)) / 60, 0, 1) * np.clip((c['s1'] + 30 - s) / 30, 0, 1))
band = np.exp(-((X - line) / 2.0) ** 2) * load[:, None]
tone -= .1 * band * (.85 + .2 * long_)

# A few faint skid marks.
im = Image.new('L', (W, H), 0); dr = ImageDraw.Draw(im)
px = lambda d, q: ((d + HALF) / (2 * HALF) * W, (q - S0) / LEN * H)
for i in range(int(20 * LEN / 256)):
    q0 = rng.uniform(S0, S1 - 10); ln = rng.uniform(5, 14); off = rng.normal(0, 1.3); drift = rng.normal(0, .5); val = int(rng.uniform(40, 90)); wd = 9
    gap = rng.choice([.55, .6, .8])
    for sg in (-1, 1):
        n = 24
        for k in range(n):
            pts = []
            for t in (k / n, (k + 1) / n):
                q = min(S1, q0 + ln * t); c = line[min(H - 1, row(q)), 0]
                pts.append(px(c + off + drift * t * t + sg * gap, q))
            dr.line(pts, fill=int(val * np.sin(np.pi * (k + .5) / n) ** .7), width=wd)
skid = gaussian_filter(np.asarray(im, np.float32) / 255, (6, 3))
tone -= .2 * skid

near_hop = lambda q: any(h['s0'] - 3 < q < h['s1'] + 3 for h in J['hops'])
# A few faint repairs with soft edges.
rep = np.zeros((H, W), np.float32)
for i in range(int(4 * LEN / 256)):
    q0 = rng.uniform(S0 + 30, S1 - 30)
    if near_hop(q0) or near_hop(q0 + 8): continue
    d0 = rng.uniform(-6, 4); rep[row(q0):row(q0 + rng.uniform(4, 9)), colx(d0):colx(d0 + rng.uniform(1.5, 2.6))] = 1
tone -= .04 * gaussian_filter(rep, 6)
# Broken paving seams beside some lane lines.
seam = (np.abs((u - np.round(u)) * lw - .3 - .03 * mid) < .05) * inl * (long_ > .6)
tone -= .06 * seam

# Dust along the walls.
grime = np.clip(1 - (E + .25 * mid) / 1.6, 0, 1)
tone += .08 * grime

# Covers and grates.
iron = np.zeros((H, W), np.float32)
for i in range(int(LEN / 32)):
    q0 = S0 + 12 + i * 24 * (LEN / 256) + rng.uniform(-6, 6)
    if near_hop(q0): continue
    l = J['lanes'][int(q0 - S0)] or [5, 3.6, 4]; d0 = l[0] - (rng.integers(0, 4) + .5) * l[1] + rng.uniform(-.3, .3)
    r0 = row(q0); sl = slice(r0 - 20, r0 + 20)
    rr = np.hypot(X[sl] - d0, S[sl] - q0)
    iron[sl] = np.maximum(iron[sl], (rr < .33) * (.6 + .4 * (rr < .29)))
in_corner = lambda q: any(c['s0'] - 4 < q < c['s1'] + 4 for c in J['corners'])
for q0 in np.arange(S0 + 6, S1 - 12, 22):
    if in_corner(q0): continue
    for sg, o in ((1, 0), (-1, 11)):
        r0 = row(q0 + o); sl = slice(r0 - 20, r0 + 20)
        m = (np.abs(S[sl] - q0 - o) < .4) & (np.abs(E[sl] - .22) < .14) & (X[sl] * sg > 0)
        iron[sl] = np.maximum(iron[sl], m * 1.)
hgt -= .004 * (iron > 0)

# Paint: the street's own, worn where traffic crosses it.
P = np.fromfile(f'{D}/paint.bin', np.uint8).reshape(H, W, 4)[..., :3].astype(np.float32) / 255
# Site fixes: carry a broken bus line through a solid stretch, and clear stray legends.
for f in SITE.get('dash', []):
    r = slice(row(f['s0']), row(f['s1'])); c = slice(colx(f['d0']), colx(f['d1']))
    keep = ((s[r] - f['phase']) % f['pitch']) < f['on']
    P[r, c, 1:] *= keep[:, None, None]
for f in SITE.get('clear', []):
    P[row(f['s0']):row(f['s1']), colx(f['d0']):colx(f['d1']), 1] = 0
for h in J['hops']:
    ramp = (s > h['s0']) & (s <= h['s1'])
    P[ramp] = 0
    cv = ((S[ramp] + np.abs(X[ramp]) * .6) / 3.0) % 1
    P[ramp, :, 1] = ((cv < .3) & (E[ramp] > 1.8))
# Circuit edge lines through corners.
for c in J['corners']:
    ck = (np.clip((s - (c['s0'] - 8)) / 4, 0, 1) * np.clip((c['s1'] + 8 - s) / 4, 0, 1))[:, None]
    inner = np.where(X * c['dir'] > 0, 1.45, 1.0)
    P[..., 0] = np.maximum(P[..., 0], np.clip((.08 - np.abs(E - inner)) / .02, 0, 1) * ck)
wear = np.clip(.86 + .1 * mid + .08 * fine - .15 * wheel - .12 * band - .2 * skid, .5, 1)
P = gaussian_filter(P, (.6, .6, 0)) * wear[..., None]

def shrink(a, w, h):
    return np.dstack([np.asarray(Image.fromarray(a[..., i].astype(np.float32)).resize((w, h), Image.BOX)) for i in range(a.shape[2])])
PH = min(4096, H)
Image.fromarray(u8(shrink(P, W, PH))).save(f'{O}/paint.webp', quality=92, method=4)
wear3 = shrink(np.dstack([tone - .5, hgt / .02 + .5, iron]), 512, PH // 2)
Image.fromarray(u8(wear3)).save(f'{O}/wear.png', optimize=True)

if SC == '-': sys.exit(0)
# Tiled grain: the scan with its broad mottling removed. R grain, G height, B the mid-scale wear of a second scan.
def rd(n, k): return np.asarray(Image.open(f'{SC}/{n}_{k}.jpg').convert('L'), np.float32) / 255
def flat(a, r=10):
    a = a - gaussian_filter(a, r, mode='wrap')
    return np.asarray(Image.fromarray(a).resize((1024, 1024), Image.LANCZOS))
def norm(a, k=.15): return .5 + np.clip((a - a.mean()) / a.std(), -3, 3) * k
A = 'asphalt_pit_lane'
alb = rd(A, 'diff') ** 2.2
worn = gaussian_filter(rd('asphalt_01', 'diff') ** 2.2, 6, mode='wrap')
g = np.dstack([norm(flat(alb)), norm(flat(rd(A, 'disp'))), norm(flat(worn, 160), .17)])
Image.fromarray(u8(g)).save(f'{O}/grain.webp', quality=90, method=4)
