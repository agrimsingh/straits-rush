"""OUE Bayfront as photo-derived facade maps on simplified geometry, drawn by hero/baked/runtime.ts.

python3 src/world/buildings/hero/sites/oue-bayfront/facade.py [data dir] [--out=hero dir] [--fast] [--size=2048] [key=value ...]
The rectified east elevation and its attribution are in <data>/src. Writes <data>/baked.json and its files, which the hero
baker copies into the site, and installs them under <out>/local/oue-bayfront beside the footbridge.
Needs numpy, opencv and Pillow, and basisu without --fast.
"""
import glob, hashlib, json, math, os, shutil, struct, subprocess, sys, tempfile, time, zlib
from concurrent.futures import ThreadPoolExecutor
import numpy as np
import cv2
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '../../../../../..'))
STORE = '.cache/studio/internal'
args = [a for a in sys.argv[1:] if not a.startswith('--') and '=' not in a]
opts = dict(a.lstrip('-').split('=', 1) if '=' in a else (a.lstrip('-'), '1') for a in sys.argv[1:] if a.startswith('--') or '=' in a)
DATA = args[0] if args else f'{STORE}/buildings/hero/push/oue-bayfront/data/c1'
OUT = opts.get('out', f'{ROOT}/public/__cursor/assets/buildings/hero')
FAST = 'fast' in opts
SIZE = int(opts.get('size', 2048))

# Tuning. `alb` is the mean linear albedo of the curtain wall; light values are in display units at night exposure 5.8.
T = dict(alb=0.22, tint=0.8, band=0.35, detail=0.5, shade=0.10, shadew=1.0, mull=0.15, refl=0.15, glass=0.0, rough=0.5, metal=0.0,
         bounce=0.45, sky=0.6, strip=2.6, stripw=0.6, halo=0.0, win=0.75, lit=0.62, body=0.06, sign=2.0, warm=0.8, seed=7, col=0.8,
         north=0.8, cool=0.2, blades=0.0, recess=0.55, dim=0.08, inner=0.35)
for k in T:
    if k in opts: T[k] = float(opts[k])
EXPO = 5.8
LIGHT_MAX = 1.2

# ---------------- plan and section ----------------
A, B, D, E, F = [np.array(p, float) for p in ((-45, 26.9), (-13, 41.1), (2.9, 35.7), (5.8, -19.7), (-17.4, -29.7))]
S0, W1 = np.array([-15.5, 35.2]), np.array([-14.6, 40.4])
G = 4.0
BASE, FL, NF = 9.5, 4.2, 16
R0, R1, WING_F = 3, 7, 14
Y = lambda i: BASE + i * FL
DECK = Y(NF)
PARA, OPEN, SLAB = 1.9, 6.6, 2.6
TERR, CEIL, TOP = DECK + PARA, DECK + PARA + OPEN, DECK + PARA + OPEN + SLAB
CUT, BACK, RET, SOLID, SH0, NRUN = 30.0, 7.5, 6.0, 19.4, 3.4, 20.0
BAY = 1.155


class Fr:
    """Facade frame: s left to right seen from outside, d outward."""
    def __init__(s, a, b):
        s.o = np.array(a, float); v = np.array(b, float) - s.o; s.len = float(np.hypot(*v)); s.t = v / s.len; s.n = np.array([-s.t[1], s.t[0]])
    def p(s, u, d=0.): return s.o + s.t * u + s.n * d
    def w(s, u, y, d=0.):
        q = s.p(u, d); return np.array([q[0], y, q[1]])
    def nrm(s): return np.array([s.n[0], 0., s.n[1]])


FE, FN, FS = Fr(D, E), Fr(E, F), Fr(S0, D)
N0 = FN.p(NRUN)
FW = Fr(N0, S0)
FWS, FWR, FWW = Fr(A, W1), Fr(W1, S0), Fr(F, A)

# ---------------- image helpers ----------------
rng = np.random.default_rng(int(T['seed']))
to_lin = lambda c: np.where(c <= .04045, c / 12.92, ((np.maximum(c, 0) + .055) / 1.055) ** 2.4).astype(np.float32)
def to_srgb(c):
    c = np.clip(c, 0, 1); return np.where(c <= .0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - .055).astype(np.float32)
lum = lambda c: c[..., 0] * .2126 + c[..., 1] * .7152 + c[..., 2] * .0722
def blur(a, sx, sy=None): return cv2.GaussianBlur(a.astype(np.float32), (0, 0), max(sx, .05), sigmaY=max(sy or sx, .05))
def rs(a, w, h): return cv2.resize(a, (max(1, int(round(w))), max(1, int(round(h)))), interpolation=cv2.INTER_AREA if w < a.shape[1] else cv2.INTER_LINEAR)
def noise(h, w, cx, cy=None, r=None):
    r = r or rng; g = r.random((max(2, int(h / (cy or cx)) + 1), max(2, int(w / cx) + 1))).astype(np.float32)
    return cv2.resize(g, (w, h), interpolation=cv2.INTER_CUBIC)
def sstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def cover(x, a, b, px):
    """Antialiased coverage of [a, b] by samples at x of width px."""
    return np.clip((np.minimum(x + px / 2, b) - np.maximum(x - px / 2, a)) / px, 0, 1)
def grid(x, pitch, width, px, ph=0.):
    d = np.abs(((x - ph) / pitch + .5) % 1 - .5) * pitch
    return cover(d, -width / 2, width / 2, px)
C = lambda *c: np.array(c, np.float32)

GLASS_TINT = C(.90, 1.0, 1.16) * T['tint'] + (1 - T['tint'])
STRIP_C = C(.80, .86, 1.0) * (1 - T['cool']) + C(.74, .72, 1.0) * T['cool']
WARM = C(1.0, .80, .60)

# ---------------- photo ----------------
meta = json.load(open(f'{DATA}/src/sources.json'))
for m in meta.values():
    lic = m['license'].lower()
    assert lic.startswith('cc0') or (lic.startswith('cc by') and 'sa' not in lic and 'nc' not in lic and 'nd' not in lic), lic
photo = to_lin(cv2.imread(f'{DATA}/src/east.jpg')[..., ::-1].astype(np.float32) / 255)
# Storeys and mullions measured on the rectified elevation (16 px/m).
SRC_ROWS = [188, 255, 321, 390, 459, 526, 593, 659, 729, 796]
SRC_PITCH, SRC_PH, NB = 18.56, 13.0, 40
SW, SH = 16, 64  # samples per bay and per storey


def harvest():
    """Per-storey log detail of the photographed curtain wall with the mean storey profile removed."""
    xs = SRC_PH + SRC_PITCH * (3 + np.arange(NB * SW) / SW)
    rows = []
    for a, b in zip(SRC_ROWS[:-1], SRC_ROWS[1:]):
        ys = a + (b - a) * (np.arange(SH) + .5) / SH
        mx, my = np.meshgrid(xs.astype(np.float32), ys.astype(np.float32))
        rows.append(cv2.remap(photo, mx, my, cv2.INTER_LINEAR))
    L = np.log(np.maximum(lum(np.stack(rows)), 2e-3))
    prof = np.median(L, axis=(0, 2))
    R = L - prof[None, :, None]
    # drop the blade rows, where the photo only holds shadow
    R[:, :8] = R[:, 8:16][:, ::-1]; R[:, -4:] = R[:, -8:-4][:, ::-1]
    R -= np.stack([blur(r, 120, 30) for r in R]) * .6
    return np.clip(R, -1.2, 1.2).astype(np.float32)


LIB = harvest()


def letters():
    c = lum(photo[58:138, 40:266])
    m = sstep(.18, .42, c)
    m = cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    n, lab, st, _ = cv2.connectedComponentsWithStats((m > .5).astype(np.uint8))
    keep = np.isin(lab, [i for i in range(1, n) if st[i, 4] > 300])
    m = m * cv2.dilate(keep.astype(np.uint8), np.ones((5, 5), np.uint8))
    ys, xs = np.where(m > .5)
    m = m[ys.min() - 2:ys.max() + 3, xs.min() - 2:xs.max() + 3]
    m = sstep(.3, .7, blur(rs(m, m.shape[1] * 3, m.shape[0] * 3), 2.5))
    return blur(cv2.dilate(m, np.ones((9, 9), np.uint8)), 2)


OUE = letters()


def text_mask(lines, w, h, weight=750):
    f = ImageFont.truetype(f'{ROOT}/src/ui/brand/fonts/figtree.woff2', 200)
    try: f.set_variation_by_axes([weight])
    except Exception: pass
    im = Image.new('L', (2400, 260 * len(lines)), 0); d = ImageDraw.Draw(im)
    for i, s in enumerate(lines): d.text((10, 260 * i), s, font=f, fill=255)
    a = np.asarray(im, np.float32) / 255; ys, xs = np.where(a > .1)
    return rs(a[ys.min():ys.max() + 1, xs.min():xs.max() + 1], w, h)


def mark(w, h):
    """Simplified stand-in for the tenant's flag mark: three slanted bars."""
    k = 4; im = np.zeros((h * k, w * k), np.uint8); W_, H_ = w * k, h * k
    for i in range(3):
        y = H_ * (.08 + i * .3)
        pts = np.array([[W_ * .05, y + H_ * .30], [W_ * .55, y], [W_ * .98, y + H_ * .12], [W_ * .98, y + H_ * .30], [W_ * .55, y + H_ * .18], [W_ * .05, y + H_ * .46]])
        cv2.fillPoly(im, [pts.astype(np.int32)], 255)
    return rs(im.astype(np.float32) / 255, w, h)


# ---------------- canvas ----------------
class Tile:
    """Maps of one rectangle of wall, `w` x `h` metres. x right, y up from the tile's foot."""
    def __init__(s, w, h, px, alb=(.1, .1, .1), rough=.6):
        s.w, s.h = w, h; s.W, s.H = max(4, int(round(w * px))), max(4, int(round(h * px)))
        s.px, s.py = w / s.W, h / s.H
        s.x = ((np.arange(s.W) + .5) * s.px).astype(np.float32)[None, :]
        s.y = (h - (np.arange(s.H) + .5) * s.py).astype(np.float32)[:, None]
        s.alb = np.zeros((s.H, s.W, 3), np.float32) + C(*alb)
        s.light = np.zeros((s.H, s.W, 3), np.float32)
        s.rough = np.full((s.H, s.W), rough, np.float32)
        s.ao = np.ones((s.H, s.W), np.float32); s.open = np.ones((s.H, s.W), np.float32); s.bnc = np.full((s.H, s.W), T['bounce'], np.float32)
        s.hgt = np.zeros((s.H, s.W), np.float32)
    def box(s, x0, y0, x1, y1): return cover(s.x, x0, x1, s.px) * cover(s.y, y0, y1, s.py)
    def put(s, m, alb=None, light=None, rough=None):
        m3 = m[..., None]
        if alb is not None: s.alb = s.alb * (1 - m3) + np.asarray(alb, np.float32) * m3
        if light is not None: s.light = s.light * (1 - m3) + np.asarray(light, np.float32) * m3
        if rough is not None: s.rough = s.rough * (1 - m) + rough * m
    def stamp(s, mask, x0, y0, x1, y1):
        """Place a mask image in a metre box; returns a full-tile mask."""
        a, b = int(round(x0 / s.px)), int(round(x1 / s.px)); c, d = int(round((s.h - y1) / s.py)), int(round((s.h - y0) / s.py))
        o = np.zeros((s.H, s.W), np.float32); o[c:d, a:b] = rs(mask, b - a, d - c); return o


def storey_detail(t, i, nb, src=None, off=0, flip=False):
    """Photo detail for storey i of a tile, as a (rows, cols) array over the storey."""
    r = LIB[(i if src is None else src) % len(LIB)]
    if flip: r = r[:, ::-1]
    idx = (np.arange(nb * SW) + off * SW) % (2 * NB * SW); idx = np.where(idx < NB * SW, idx, 2 * NB * SW - 1 - idx)
    return r[:, idx]


def office_runs(nb, r, share):
    """Lit level per bay along one storey: runs of tenant lighting."""
    v = np.zeros(nb, np.float32); c = 0
    while c < nb:
        n = min(int(r.integers(2, 8)), nb - c)
        if r.random() < share:
            lvl = r.uniform(.35, 1.25)
            seg = lvl * r.uniform(.6, 1.2, n)
            seg[r.random(n) < .15] *= .25
            v[c:c + n] = seg
        else: v[c:c + n] = T['dim'] * r.uniform(.3, 1.6)
        c += n
    return v


TEMPS = [C(1.0, .92, .80), C(1.0, .87, .70), C(.92, .96, 1.0), C(1.0, .96, .90), C(.86, .92, 1.0)]


def curtain(t, y0, floors, x0=0., x1=None, shade=None, seed=0, src=None, off=0, flip=False, gain=1., lit=None, refl=None):
    """Curtain wall over `floors` storeys from y0 up. `shade` is the run of x carrying sunshades."""
    x1 = t.w if x1 is None else x1
    r = np.random.default_rng(int(T['seed']) * 1000 + seed)
    nb = max(1, int(round(t.w / BAY))); bw = t.w / nb
    bay = np.clip((t.x[0] / bw).astype(int), 0, nb - 1)
    inside = cover(t.x, x0, x1, t.px)
    mull = grid(t.x, bw, .09, t.px)
    busy = r.random(floors + 2)
    for i in range(floors):
        ya, yb = y0 + i * FL, y0 + (i + 1) * FL
        ra, rb = max(0, int(math.floor((t.h - yb) / t.py))), min(t.H, int(math.ceil((t.h - ya) / t.py)))
        if rb <= ra: continue
        yy = t.y[ra:rb]; f = np.clip((yb - yy) / FL, 0, 1)  # 0 at the head of the storey
        row = cover(yy, ya, yb, t.py) * inside
        det = rs(storey_detail(t, i, nb, None if src is None else src[i % len(src)], off, flip), t.W, SH)
        det = det[np.clip((f[:, 0] * SH).astype(int), 0, SH - 1)]
        # vision glass above, spandrel glass below
        vis = cover(f, .15, .66, t.py / FL)
        prof = 1 + T['band'] * (.5 - vis) * 1.0
        prof = prof * (1 - .3 * np.exp(-np.maximum(f - .2, 0) / .12))
        g = T['alb'] * gain * prof * np.exp(det * T['detail'])
        if refl is not None: g = g * refl[ra:rb]
        g = g * (1 + T['mull'] * mull) * (1 - .3 * cover(f, .655, .675, t.py / FL))
        alb = g[..., None] * GLASS_TINT
        # night
        share = (T['lit'] if lit is None else lit) * (.45 + 1.1 * (.5 * busy[i] + .5 * busy[i // 2 * 2]))
        lv = office_runs(nb, r, min(.95, share))[bay][None, :]
        temp = TEMPS[int(r.choice(5, p=[.34, .2, .2, .18, .08]))]
        # ceiling fittings at the head, desks at the foot
        fall = .75 + .5 * np.exp(-np.maximum(f - .36, 0) / .16)
        desk = 1 - .5 * sstep(.6, .7, f) * (noise(1, t.W, max(2, 1.2 / t.px), r=r) > .45)
        tex = np.exp(np.clip(det, -.8, .8) * .5)
        fit = 1 + .5 * cover(f, .36, .42, t.py / FL) * grid(t.x, 2.4, 1.3, t.px)
        L = (lv * cover(f, .35, .80, t.py / FL) * fall * desk * tex * fit * (1 - .7 * mull))[..., None] * temp * T['win']
        L = L + (g / (T['alb'] * gain))[..., None] * C(.85, .9, 1.0) * T['body']
        m = row[..., None]
        t.alb[ra:rb] = t.alb[ra:rb] * (1 - m) + alb * m
        t.light[ra:rb] = t.light[ra:rb] * (1 - m) + L * m
        t.rough[ra:rb] = t.rough[ra:rb] * (1 - row) + T['rough'] * row
        t.hgt[ra:rb] += mull * row * .5
    if shade:
        a, b = max(x0, shade[0]), min(x1, shade[1])
        if b > a:
            for i in range(floors):
                yb = y0 + (i + 1) * FL
                blade(t, a, b, yb)


def blade(t, a, b, y, k=1.):
    """Sunshade at height y: dark by day, lit at night."""
    ra, rb = max(0, int((t.h - y - 4) / t.py)), min(t.H, int((t.h - y + 5) / t.py) + 1)
    yy = t.y[ra:rb]; along = cover(t.x, a, b, t.px)
    m = cover(yy, y - T['shadew'], y, t.py) * along
    under = np.exp(-np.maximum(y - T['shadew'] - yy, 0) / .5) * (yy < y) * along
    t.alb[ra:rb] *= (1 - .3 * under)[..., None]
    t.alb[ra:rb] = t.alb[ra:rb] * (1 - m[..., None]) + (T['alb'] * T['shade'] * GLASS_TINT) * m[..., None]
    t.light[ra:rb] *= (1 - .6 * m[..., None])
    t.rough[ra:rb] = t.rough[ra:rb] * (1 - m) + .7 * m
    t.hgt[ra:rb] += m * 3
    hw = T['stripw'] / 2; c = y - max(hw, .4)
    core = cover(yy, c - hw, c + hw, t.py)
    spill = np.exp(-np.abs(yy - c) / .6) * T['halo']
    t.light[ra:rb] += ((core + spill) * along * T['strip'] * k)[..., None] * STRIP_C


def cladding(t, x0, y0, x1, y1, gain=1., src=0):
    """Opaque curtain wall on the same grid."""
    nb = max(1, int(round(t.w / BAY))); bw = t.w / nb
    ra, rb = max(0, int((t.h - y1) / t.py)), min(t.H, int(math.ceil((t.h - y0) / t.py)))
    yy = t.y[ra:rb]; m = cover(yy, y0, y1, t.py) * cover(t.x, x0, x1, t.px)
    det = rs(storey_detail(t, src, nb)[40:58], t.W, rb - ra) * .5 + (noise(rb - ra, t.W, 3 / t.px, 3 / t.py) - .5) * .3
    mull = grid(t.x, bw, .09, t.px); tr = grid(yy, 2.2, .08, t.py, y0)
    g = T['alb'] * gain * (1 + T['band'] * .3) * np.exp(det * T['detail'] * .6) * (1 + T['mull'] * np.maximum(mull, tr))
    t.alb[ra:rb] = t.alb[ra:rb] * (1 - m[..., None]) + (g[..., None] * GLASS_TINT) * m[..., None]
    t.light[ra:rb] = t.light[ra:rb] * (1 - m[..., None]) + ((g / (T['alb'] * gain))[..., None] * C(.85, .9, 1.0) * T['body']) * m[..., None]
    t.rough[ra:rb] = t.rough[ra:rb] * (1 - m) + T['rough'] * m
    t.hgt[ra:rb] += mull * m * .5


def signage(t, m, k=1., col=C(.92, .95, 1.0)):
    sh = np.roll(np.roll(m, max(1, int(.12 / t.py)), 0), max(1, int(.08 / t.px)), 1)
    t.alb *= (1 - .5 * blur(sh, 1))[..., None]
    t.put(m, alb=C(.95, .95, .95), light=col * T['sign'] * k, rough=.6)
    t.bnc = t.bnc * (1 - m) + m
    t.light += (blur(m, .8 / t.px) * .05 * T['sign'] * k)[..., None] * col
    t.hgt += m * 2


def reflection(t, seed, k, masses):
    """Broad masses of reflected neighbours, (x0, x1, height) as shares of the tile, broken a little from pane to pane."""
    if k <= 0: return None
    r = np.random.default_rng(seed)
    nb = max(1, int(round(t.w / BAY))); bw = t.w / nb
    bay = np.clip((t.x[0] / bw).astype(int), 0, nb - 1); u = (np.arange(nb) + .5) / nb
    sky = np.zeros(nb, np.float32)
    for a, b, h in masses: sky = np.where((u > a) & (u < b), np.maximum(sky, h * t.h), sky)
    sky = sky + r.normal(0, .7, nb) * (sky > 0)
    fl = np.clip((t.y[:, 0] / FL).astype(int), 0, 40)
    jit = r.normal(0, .04, (41, nb)).astype(np.float32)[fl][:, bay]
    dark = blur((t.y < sky[bay][None, :]).astype(np.float32), .8 / t.px)
    # floors of the reflected towers
    rows = 1 + .12 * np.sin(t.y * 2 * math.pi / 3.6) * dark
    grad = .88 + .24 * (t.y / t.h)
    return (grad * (1 - k * dark) * rows * (1 + jit)).astype(np.float32)


# ---------------- tiles ----------------
PX = SIZE / 128 * .92  # px per metre on the main faces
H = TOP - BASE
yl = lambda i: i * FL  # height within a main tile
tiles = {}


def east():
    t = Tile(FE.len, H, PX); rf = reflection(t, 3, T['refl'], [(0, .14, .6), (.14, .24, .56), (.24, .33, .5), (.33, .42, .36), (.42, .6, .22)])
    curtain(t, 0, R0, shade=(SH0, t.w), seed=1, src=[5, 2, 7], refl=rf)
    curtain(t, yl(R0), R1 - R0, x0=CUT, shade=(CUT, t.w), seed=2, src=[6, 1, 4, 8], refl=rf)
    curtain(t, yl(R1), NF - R1, shade=(SH0, t.w), seed=3, src=list(range(8, -1, -1)), refl=rf)
    cladding(t, 0, yl(NF), t.w, H, src=3)
    # the head of the recess and the top storey carry their lines across the full width
    blade(t, 0, CUT, yl(R1)); blade(t, 0, SH0, yl(NF))
    blade(t, 0, t.w, H, 1.)
    w = 14.6; h = 4.6; cy = yl(NF) + PARA + OPEN * .5
    signage(t, t.stamp(OUE, 2.4, cy - h / 2, 2.4 + w, cy + h / 2))
    return t


def north():
    t = Tile(FN.len, H, PX); rf = reflection(t, 11, T['refl'], [(.3, .45, .42), (.45, .6, .55), (.6, .8, .6), (.8, 1, .68)])
    curtain(t, 0, NF, shade=(0, NRUN), seed=4, src=[3, 7, 1, 5, 8, 0, 4, 6, 2], off=17, flip=True, gain=T['north'], refl=rf)
    cladding(t, 0, yl(NF), t.w, H, gain=T['north'], src=5)
    blade(t, 0, NRUN, H, 1.)
    # tenant sign in the second storey from the top
    yb = yl(NF - 1) - T['shadew']; x1 = NRUN - .6
    mw = 2.8; tw = 11.0; x0 = x1 - mw - .5 - tw
    tm = cv2.dilate(text_mask(['Bank of America'], 1100, 220, 850), np.ones((4, 4), np.uint8))
    m = t.stamp(tm, x0, yb - 2.6, x0 + tw, yb - .5)
    m = np.maximum(m, t.stamp(mark(120, 90), x1 - mw, yb - 2.6, x1, yb - .5))
    t.light *= (1 - .9 * t.box(x0 - 1, yb - 3.0, x1 + .6, yb - .2))[..., None]
    signage(t, m, 1., C(.90, .94, 1.0))
    return t


def south():
    t = Tile(FS.len, H, PX * .6)
    curtain(t, 0, NF, seed=5, src=[2, 6, 0, 4], off=9, gain=.85, lit=T['lit'] * .6)
    cladding(t, 0, yl(NF), t.w, H, gain=.85, src=1)
    return t


def west():
    h = TOP - Y(WING_F); t = Tile(FW.len, h, PX * .4)
    curtain(t, 0, NF - WING_F, seed=6, src=[4, 1], off=5, gain=.8, lit=T['lit'] * .6)
    cladding(t, 0, (NF - WING_F) * FL, t.w, h, gain=.8, src=2)
    w = 13.4; hh = w * OUE.shape[0] / OUE.shape[1]; cy = (NF - WING_F) * FL + PARA + OPEN * .52
    signage(t, t.stamp(OUE, 5, cy - hh / 2, 5 + w, cy + hh / 2))
    return t


def plain(w=24., floors=6, seed=7, gain=.8):
    t = Tile(w, floors * FL, PX * .4)
    curtain(t, 0, floors, seed=seed, src=[8, 3, 6, 1, 5, 0], off=21, flip=True, gain=gain, lit=T['lit'] * .6)
    return t


def fins(w=24., h=24.):
    t = Tile(w, h, PX * .4, rough=.45)
    f = grid(t.x, 1.1, .5, t.px) * np.ones((t.H, 1), np.float32)
    n = .9 + .2 * noise(t.H, t.W, 40, 80)
    t.alb = (C(.05, .055, .065) * (1 - f[..., None]) + C(.55, .56, .58) * f[..., None]) * n[..., None]
    t.light = (f * .02)[..., None] * C(.9, .9, 1.) + ((1 - f) * (noise(t.H, t.W, 6 / t.px, 2 / t.py) > .8) * .15)[..., None] * TEMPS[0]
    t.hgt = f * 3
    return t


def glazing(w, h, floors, seed, warm_at=(), glow=.3, back=.45):
    """Tall glazing behind a colonnade."""
    t = Tile(w, h, PX * .6); r = np.random.default_rng(seed)
    nb = max(1, int(round(w / BAY))); bw = w / nb
    det = np.concatenate([storey_detail(t, i, nb, src=i * 2 + seed, off=seed * 3) for i in range(floors)], 0)
    det = rs(det, t.W, t.H)
    mull = np.maximum(grid(t.x, bw * 2, .1, t.px), grid(t.y, h / floors, .1, t.py))
    g = T['alb'] * back * np.exp(det * .8) * (1 + .5 * mull)
    t.alb = g[..., None] * GLASS_TINT
    L = np.zeros_like(t.alb) + C(.8, .85, 1.) * T['body'] * .8
    for (a, b, c, d, k) in warm_at:
        m = blur(t.box(a * w, c * h, b * w, d * h), .3 / t.px)
        v = (.6 + .4 * noise(t.H, t.W, 1.5 / t.px, 1.0 / t.py, r=r)) * np.exp(np.clip(det, -.6, .6) * .6)
        L += (m * v * k * (1 - .7 * mull))[..., None] * TEMPS[1] * T['win']
    L += (np.exp(-(h - t.y) / 3.0) * glow * .15)[..., None] * WARM * T['warm']
    t.light = L.astype(np.float32)
    t.open[:] = .4; t.rough[:] = .5; t.bnc[:] = .1
    return t


def column(h, k=1.):
    """Round column unwrapped: x across the circumference, lit from the foot and the soffit."""
    t = Tile(4., h, PX * .6, rough=.4)
    u = t.x / t.w
    round_ = .62 + .38 * np.cos((u - .5) * 2 * math.pi) ** 2
    t.alb = (np.ones((t.H, 1, 1), np.float32) * round_[..., None]) * C(T['col'], T['col'], T['col'] * 1.01)
    v = (.35 + .5 * np.exp(-(h - t.y) / 4.) + .35 * np.exp(-t.y / 3.)) * round_
    t.light = (v * k * T['warm'] * .8)[..., None] * C(1., .86, .72)
    t.bnc[:] = 1.
    return t


def flat(alb, light=(0, 0, 0), rough=.7, bnc=None, n=.08):
    t = Tile(4, 4, PX * .5, alb=alb, rough=rough)
    t.alb = t.alb * (1 - n + 2 * n * noise(t.H, t.W, 6))[..., None]
    t.light = t.light + C(*light)
    if bnc is not None: t.bnc[:] = bnc
    return t


def soffit(k=1.):
    t = Tile(16, 8, PX * .4, alb=(.5, .49, .47) if k > .5 else (.25, .25, .25), rough=.8)
    d = np.zeros((t.H, t.W), np.float32)
    for x in np.arange(2, 16, 4):
        for y in (2.5, 5.5): d += np.exp(-((t.x - x) ** 2 + (t.y - y) ** 2) / .15)
    t.light = ((.75 + 1.5 * d) * k * T['warm'] * T['recess'] * 1.6)[..., None] * WARM
    t.bnc[:] = 1. if k > .5 else .3
    return t


def hedge():
    t = Tile(12, 1.2, PX * .6, rough=.9)
    n = noise(t.H, t.W, 3) * .6 + noise(t.H, t.W, 10) * .4
    t.alb = C(.05, .10, .03) * (.5 + n)[..., None]
    t.light = (C(.5, .6, .3) * .05) * n[..., None]
    return t


def lobby():
    t = Tile(24, 9.5, PX * .4, alb=(.25, .25, .26), rough=.6)
    m = t.box(0, .3, 24, 6.5)
    bars = grid(t.x, 2., .15, t.px)
    v = .5 + .5 * noise(t.H, t.W, 2 / t.px, 1.5 / t.py)
    t.put(m, alb=C(.06, .07, .08) * (.6 + v)[..., None], light=(v * (1 - bars) * .9)[..., None] * C(1., .75, .5))
    t.light += ((1 - m) * .08)[..., None] * WARM
    t.open[:] = .5
    return t


def build_tiles():
    tiles['east'] = east(); tiles['north'] = north(); tiles['south'] = south(); tiles['west'] = west()
    tiles['plain'] = plain(); tiles['fins'] = fins()
    rh = (R1 - R0) * FL
    tiles['recess'] = glazing(CUT, rh, 4, 3, warm_at=[(.25, .7, .02, .22, .8), (.55, .8, .5, .65, .35)], glow=1.)
    tiles['crown'] = glazing(36, OPEN, 2, 5, warm_at=[(.05, .3, .1, .6, .8), (.6, .8, .1, .5, .6)], glow=.5, back=T['inner'])
    tiles['crownn'] = glazing(NRUN, OPEN, 2, 8, warm_at=[(.15, .5, .05, .8, 1.0)], glow=.5, back=T['inner'])
    tiles['col'] = column(rh, 1.); tiles['col2'] = column(OPEN, .5)
    tiles['soffit'] = soffit(1.); tiles['soffit2'] = soffit(.12)
    tiles['hedge'] = hedge(); tiles['lobby'] = lobby()
    g = tuple(T['alb'] * GLASS_TINT)
    tiles['clad'] = flat(g, tuple(C(.8, .85, 1.) * T['body']), .5)
    tiles['blade'] = flat(tuple(T['alb'] * T['shade'] * 1.3 * GLASS_TINT), tuple(STRIP_C * .12), .7)
    tiles['roof'] = flat((.22, .22, .22), (.01, .01, .01), .9, n=.2)
    tiles['pave'] = flat((.25, .24, .23), tuple(WARM * .15), .8)
    tiles['white'] = flat((.6, .6, .6), tuple(WARM * .3), .5, bnc=1.)
    tiles['plant'] = flat((.3, .31, .32), (.01, .01, .01), .6)


# ---------------- atlas ----------------
class Atlas:
    def __init__(s, n, pad):
        s.n, s.pad = n, pad
        s.alb = np.zeros((n, n, 3), np.float32) + .1; s.light = np.zeros((n, n, 3), np.float32)
        s.surf = np.zeros((n, n, 3), np.float32) + C(.5, .5, .6); s.amb = np.zeros((n, n, 3), np.float32) + C(1, 1, 0)
        s.R = {}

    def pack(s, tiles):
        p = s.pad
        # skyline packing, tallest first
        sky = np.zeros(s.n, int)
        for name, t in sorted(tiles.items(), key=lambda kv: -kv[1].H):
            w, h = t.W + 2 * p, t.H + 2 * p
            best = None
            for x in range(0, s.n - w + 1, 4):
                y = sky[x:x + w].max()
                if best is None or y < best[1]: best = (x, y)
            if best is None or best[1] + h > s.n: raise SystemExit(f'atlas full at {name}')
            x, y = best; sky[x:x + w] = y + h
            gx = cv2.Sobel(t.hgt, cv2.CV_32F, 1, 0, ksize=3) * .06; gy = cv2.Sobel(t.hgt, cv2.CV_32F, 0, 1, ksize=3) * .06
            surf = np.dstack([np.clip(.5 - gx, .2, .8), np.clip(.5 - gy, .2, .8), t.rough])
            amb = np.dstack([t.ao, t.open, t.bnc])
            for M, im in ((s.alb, t.alb), (s.light, t.light), (s.surf, surf), (s.amb, amb)):
                M[y:y + h, x:x + w] = np.pad(im.astype(np.float32), ((p, p), (p, p), (0, 0)), mode='edge')
            s.R[name] = (x + p, y + p, t.W, t.H, t.w, t.h)
        print('atlas rows used', sky.max(), '/', s.n)

    def uv(s, name, u, v):
        """u, v in tile metres from the bottom left."""
        x, y, W, H_, w, h = s.R[name]
        return ((x + np.clip(u / w, 0, 1) * W) / s.n, (y + (1 - np.clip(v / h, 0, 1)) * H_) / s.n)


# ---------------- mesh ----------------
class Mesh:
    def __init__(s, lod, atlas): s.lod, s.A, s.P, s.N, s.U, s.X, s.I, s.n = lod, atlas, [], [], [], [], [], 0
    def add(s, P, N, U, I, aux):
        P = np.asarray(P, float); s.P.append(P); s.N.append(np.broadcast_to(np.asarray(N, float), P.shape)); s.U.append(np.asarray(U, float))
        s.X.append(np.tile(aux, (len(P), 1))); s.I.append(np.asarray(I, int).ravel() + s.n); s.n += len(P)
    def quad(s, q, tile, uv=None, aux=(0, 0, 0, 0), n=None):
        """q: bottom left, bottom right, top right, top left."""
        q = np.asarray(q, float)
        if n is None:
            n = np.cross(q[1] - q[0], q[3] - q[0]); l = np.linalg.norm(n)
            if l < 1e-9: return
            n = n / l
        if uv is None:
            _, _, _, _, w, h = s.A.R[tile]; uv = [(0, 0), (w, 0), (w, h), (0, h)]
        s.add(q, n, [s.A.uv(tile, *c) for c in uv], [0, 1, 2, 0, 2, 3], aux)
    def wall(s, f, s0, y0, s1, y1, tile, d=0., o=None, aux=(0, 0, 0, 0)):
        """Wall rectangle; `o` is the (s, y) of the tile origin, or None to stretch."""
        if s1 - s0 < 1e-3 or y1 - y0 < 1e-3: return
        q = [f.w(s0, y0, d), f.w(s1, y0, d), f.w(s1, y1, d), f.w(s0, y1, d)]
        uv = None if o is None else [(s0 - o[0], y0 - o[1]), (s1 - o[0], y0 - o[1]), (s1 - o[0], y1 - o[1]), (s0 - o[0], y1 - o[1])]
        s.quad(q, tile, uv, aux)
    def tiled(s, f, s0, y0, s1, y1, tile, d=0., aux=(0, 0, 0, 0)):
        _, _, _, _, w, h = s.A.R[tile]
        nx, ny = max(1, round((s1 - s0) / w)), max(1, round((y1 - y0) / h))
        for i in range(nx):
            for j in range(ny):
                s.wall(f, s0 + (s1 - s0) * i / nx, y0 + (y1 - y0) * j / ny, s0 + (s1 - s0) * (i + 1) / nx, y0 + (y1 - y0) * (j + 1) / ny, tile, d, aux=aux)
    def cap(s, ring, y, tile, down=False, aux=(0, 0, 0, 0)):
        ring = np.asarray(ring, float); lo, hi = ring.min(0), ring.max(0); _, _, _, _, w, h = s.A.R[tile]
        P = np.stack([ring[:, 0], np.full(len(ring), y), ring[:, 1]], 1)
        U = [s.A.uv(tile, (a - lo[0]) / max(hi[0] - lo[0], 1e-3) * w, (b - lo[1]) / max(hi[1] - lo[1], 1e-3) * h) for a, b in ring]
        I = []
        for a, b, c in triangulate(ring):
            up = np.cross(P[b] - P[a], P[c] - P[a])[1] > 0
            I += [a, b, c] if up != down else [a, c, b]
        s.add(P, [0, -1 if down else 1, 0], U, I, aux)
    def box(s, f, s0, y0, d0, s1, y1, d1, tile, sides='ftblr', aux=(0, 0, 0, 0)):
        P = lambda a, y, d: f.w(a, y, d)
        if 'f' in sides: s.quad([P(s0, y0, d1), P(s1, y0, d1), P(s1, y1, d1), P(s0, y1, d1)], tile, aux=aux)
        if 'k' in sides: s.quad([P(s1, y0, d0), P(s0, y0, d0), P(s0, y1, d0), P(s1, y1, d0)], tile, aux=aux)
        if 'l' in sides: s.quad([P(s0, y0, d0), P(s0, y0, d1), P(s0, y1, d1), P(s0, y1, d0)], tile, aux=aux)
        if 'r' in sides: s.quad([P(s1, y0, d1), P(s1, y0, d0), P(s1, y1, d0), P(s1, y1, d1)], tile, aux=aux)
        if 't' in sides: s.quad([P(s0, y1, d1), P(s1, y1, d1), P(s1, y1, d0), P(s0, y1, d0)], tile, aux=aux)
        if 'b' in sides: s.quad([P(s0, y0, d0), P(s1, y0, d0), P(s1, y0, d1), P(s0, y0, d1)], tile, aux=aux)
    def tube(s, a, b, r, tile, seg=12, face=(1, 0)):
        a, b = np.asarray(a, float), np.asarray(b, float); ax = b - a; ax /= np.linalg.norm(ax)
        u = np.array([face[0], 0, face[1]], float); u -= ax * (u @ ax); u /= np.linalg.norm(u); v = np.cross(ax, u)
        _, _, _, _, w, h = s.A.R[tile]; P, N, U, I = [], [], [], []
        for i in range(seg + 1):
            th = (i / seg - .5) * 2 * math.pi; n = u * math.cos(th) + v * math.sin(th)
            P += [a + n * r, b + n * r]; N += [n, n]; U += [s.A.uv(tile, w * i / seg, 0), s.A.uv(tile, w * i / seg, h)]
            if i < seg: k = 2 * i; I += [k, k + 2, k + 3, k, k + 3, k + 1]
        s.add(P, N, U, I, (0, 0, 0, 0))
    def arrays(s):
        P = np.concatenate(s.P); P = P + [0, G, 0]
        return P, np.concatenate(s.N), np.concatenate(s.U), np.concatenate(s.X), np.concatenate(s.I)


def triangulate(ring):
    """Ear clipping for small simple polygons."""
    pts = [tuple(p) for p in ring]; idx = list(range(len(pts))); out = []
    area = sum(pts[i][0] * pts[(i + 1) % len(pts)][1] - pts[(i + 1) % len(pts)][0] * pts[i][1] for i in idx)
    sg = 1 if area > 0 else -1
    cr = lambda a, b, c: ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) * sg
    while len(idx) > 3:
        for k in range(len(idx)):
            i, j, l = idx[k - 1], idx[k], idx[(k + 1) % len(idx)]; a, b, c = pts[i], pts[j], pts[l]
            if cr(a, b, c) <= 1e-9: continue
            if any(cr(a, b, pts[m]) > 0 and cr(b, c, pts[m]) > 0 and cr(c, a, pts[m]) > 0 for m in idx if m not in (i, j, l)): continue
            out.append((i, j, l)); idx.pop(k); break
        else: break
    if len(idx) == 3: out.append(tuple(idx))
    return out


def meet(f, d, g, e):
    """Intersection of frame f offset by d and frame g offset by e."""
    p, q = f.p(0, d), g.p(0, e); M = np.array([f.t, -g.t]).T
    return p + f.t * np.linalg.solve(M, q - p)


def inset(ring, ds):
    n = len(ring); fr = [Fr(ring[i], ring[(i + 1) % n]) for i in range(n)]
    return [meet(fr[i - 1], -ds[i - 1], fr[i], -ds[i]) for i in range(n)]


def tower(m):
    lod = m.lod; seg = (16, 10, 6)[lod]
    gl = (T['metal'], T['glass'], 0, 0)
    o = (0, BASE)
    # east
    m.wall(FE, 0, BASE, FE.len, Y(R0), 'east', o=o, aux=gl)
    m.wall(FE, CUT, Y(R0), FE.len, Y(R1), 'east', o=o, aux=gl)
    m.wall(FE, 0, Y(R1), FE.len, TERR, 'east', o=o, aux=gl)
    m.wall(FE, 0, TERR, SOLID, CEIL, 'east', o=o, aux=gl)
    m.wall(FE, 0, CEIL, FE.len, TOP, 'east', o=o, aux=gl)
    # north
    m.wall(FN, 0, BASE, FN.len, TERR, 'north', o=o, aux=gl)
    m.wall(FN, NRUN, TERR, FN.len, CEIL, 'north', o=o, aux=gl)
    m.wall(FN, 0, CEIL, FN.len, TOP, 'north', o=o, aux=gl)
    # south
    m.wall(FS, 0, BASE, FS.len, Y(R0), 'south', o=o, aux=gl)
    m.wall(FS, 0, Y(R0), FS.len - RET, Y(R1), 'south', o=o, aux=gl)
    m.wall(FS, 0, Y(R1), FS.len, TOP, 'south', o=o, aux=gl)
    # recess
    y0, y1 = Y(R0), Y(R1)
    p0, p2, p3 = FS.p(FS.len - RET), FE.p(CUT, -BACK), FE.p(CUT)
    p1 = meet(Fr(p0, p0 - FS.n), 0, FE, -BACK)
    hole = [p0, D, p3, p2, p1]
    m.cap(hole, y0, 'pave'); m.cap(hole, y1, 'soffit', True)
    for a, b in ((p0, p1), (p1, p2), (p2, p3)):
        f = Fr(a, b); m.wall(f, 0, y0, f.len, y1, 'recess')
    for i in range(4):
        c = FE.p(4.4 + i * 7.05, -2.4); m.tube([c[0], y0, c[1]], [c[0], y1, c[1]], .85, 'col', seg, FE.n)
    if lod < 2: m.box(FE, 1, y0, -1.3, CUT - .5, y0 + 1.0, -.6, 'hedge', 'ft')
    # crown terrace
    a, b, c, e = FE.p(SOLID), FE.p(SOLID, -6.5), meet(FE, -6.5, FN, -5.5), FN.p(NRUN, -5.5)
    terr = [a, E, N0, e, c, b]
    m.cap(terr, TERR, 'pave'); m.cap(terr, CEIL, 'soffit2', True)
    for (q, r_, tl) in ((a, b, 'crown'), (b, c, 'crown'), (c, e, 'crownn'), (e, N0, 'crown')):
        f = Fr(q, r_); m.wall(f, 0, TERR, f.len, CEIL, tl)
    if lod < 2:
        m.quad([FE.w(FE.len, DECK, -.4), FE.w(SOLID, DECK, -.4), FE.w(SOLID, TERR, -.4), FE.w(FE.len, TERR, -.4)], 'clad')
    for i in range(5):
        q = FE.p(25.2 + i * 6.8, -1.3); m.tube([q[0], TERR, q[1]], [q[0], CEIL, q[1]], .65, 'col2', seg, FE.n)
    for u in (7.5, 14.0):
        q = FN.p(u, -1.3); m.tube([q[0], TERR, q[1]], [q[0], CEIL, q[1]], .65, 'col2', seg, FN.n)
    # west of the main block and the raised strip
    wy = Y(WING_F)
    m.wall(FW, 0, wy, FW.len, TOP, 'west', o=(0, wy), aux=gl)
    k1, k2 = FWW.p(3), FW.p(3)
    for q, r_ in ((F, k1), (k1, k2)):
        f = Fr(q, r_); m.wall(f, 0, wy, f.len, TOP, 'clad')
    m.cap([S0, D, E, F, k1, k2], TOP, 'roof')
    if lod < 2:
        for u in (24, 31, 38): m.box(FE, u - 2.5, TOP, -11.3, u + 2.5, TOP + 1.6, -8.7, 'plant', 'ftlrk')
    # wing
    m.tiled(FWS, 0, BASE, FWS.len - 6, wy, 'fins')
    m.tiled(FWS, FWS.len - 6, BASE, FWS.len, wy, 'plain', aux=gl)
    m.tiled(FWR, 0, BASE, FWR.len, wy, 'plain', aux=gl)
    sp = FWW.len * .56
    m.tiled(FWW, 0, BASE, sp, wy, 'fins')
    m.tiled(FWW, sp, BASE, FWW.len, wy, 'plain', aux=gl)
    m.cap([A, W1, S0, N0, F], wy, 'roof')
    # optional modelled sunshades
    if lod < 2 and T['blades'] > 0:
        dep = .9 * T['blades']
        for i in range(NF):
            y = Y(i + 1)
            a0 = CUT if R0 <= i < R1 - 1 else SH0
            if i in (R1 - 1, NF - 1): a0 = 0
            m.box(FE, a0, y - .4, 0, FE.len + dep * .5, y - .1, dep, 'blade', 'tb' + ('l' if lod == 0 else ''))
            m.box(FN, -dep * .5, y - .4, 0, NRUN, y - .1, dep, 'blade', 'tb' + ('r' if lod == 0 else ''))
    # base
    ring = [A, B, D, E, F]; core = inset(ring, [4, 4.5, 4.5, 4.5, 6])
    m.cap(ring, BASE, 'soffit2', True)
    for i in range(5):
        f = Fr(core[i], core[(i + 1) % 5]); m.tiled(f, 0, -.3, f.len, BASE, 'lobby')
    if lod < 2:
        for i, n in ((4, 5), (2, 4), (0, 3), (3, 2)):
            f = Fr(ring[i], ring[(i + 1) % 5])
            for j in range(n):
                u = (j + .5) * f.len / n
                for q in (-2.8, 2.8): m.tube(f.w(u + q * .2, -.3, -1.6), f.w(u + q, BASE + .1, -1.6), .72, 'white', seg, f.n)


# ---------------- output ----------------
def pack_lod(P, N, U, X, I, shadow=None):
    lo, ext = P.min(0), np.maximum(P.max(0) - P.min(0), 1e-3)
    nv = len(P); v = np.zeros(nv, [('p', '<u2', 4), ('n', 'i1', 4), ('uv', '<u2', 2), ('a', 'u1', 4)])
    v['p'][:, :3] = np.round((P - lo) / ext * 65535); v['n'][:, :3] = np.round(N * 127)
    v['uv'] = np.round(np.clip(U, 0, 1) * 65535); v['a'] = np.round(np.clip(X, 0, 1) * 255)
    wide = nv > 65535; tail = I.astype('<u4' if wide else '<u2').tobytes(); tail += b'\0' * (-len(tail) % 4); sh = [0, 0]
    if shadow is not None:
        sp, si = shadow; sh = [len(sp), si.size]; tail += sp.astype('<f4').tobytes() + si.astype('<u4').tobytes()
    h = json.dumps(dict(nv=nv, counts=[len(I), 0, 0], lo=lo.tolist(), ext=ext.tolist(), wide=wide, shadow=sh)).encode(); h += b' ' * (-len(h) % 4)
    return zlib.compress(b'BAKE' + struct.pack('<I', len(h)) + h + v.tobytes() + tail, 9)


def encode(work, key, img):
    a = (np.clip(img, 0, 1) * 255 + .5).astype(np.uint8); png = f'{work}/{key}.png'; cv2.imwrite(png, a[..., ::-1])
    if FAST: return open(png, 'rb').read(), 'png'
    fl = {'albedo': ['-srgb', '-mip_srgb', '-q', '230'], 'surface': ['-linear', '-mip_linear', '-uastc', '-uastc_level', '1', '-uastc_rdo_l', '3'],
          'light': ['-linear', '-mip_linear', '-uastc', '-uastc_level', '1', '-uastc_rdo_l', '2']}.get(key, ['-linear', '-mip_linear', '-q', '220'])
    out = f'{work}/{key}.ktx2'
    subprocess.run(['basisu', '-ktx2', '-mipmap', '-mip_clamp', '-no_alpha', *fl, '-file', png, '-output_file', out], check=True, capture_output=True)
    return open(out, 'rb').read(), 'ktx2'


def main():
    build_tiles()
    at = Atlas(SIZE, max(4, SIZE // 256)); at.pack(tiles)
    work = opts.get('work') or tempfile.mkdtemp(prefix='oue-'); os.makedirs(work, exist_ok=True)
    half = lambda a: cv2.resize(a, (SIZE // 2, SIZE // 2), interpolation=cv2.INTER_AREA)
    light = np.maximum(at.light, 0) / EXPO
    maps = dict(albedo=to_srgb(at.alb), surface=half(at.surf), light=np.sqrt(np.clip(light / LIGHT_MAX, 0, 1)), ambient=half(at.amb))
    site = 'oue-bayfront'; store = opts.get('store', DATA); os.makedirs(store, exist_ok=True)
    for f in glob.glob(f'{store}/{site}.*'): os.remove(f)
    files = {}
    def put(stem, ext, data):
        f = f'{site}.{stem}.{hashlib.sha1(data).hexdigest()[:10]}.{ext}'; open(f'{store}/{f}', 'wb').write(data); files[f] = data; return f'local/{site}/{f}'
    with ThreadPoolExecutor(4) as ex: enc = dict(zip(maps, ex.map(lambda k: encode(work, k, maps[k]), maps)))
    tex = {k: put(k, ext, b) for k, (b, ext) in enc.items()}
    origin = np.array([-20., 0, 6.])
    meshes = []
    for l in range(3):
        m = Mesh(l, at); tower(m); meshes.append(m.arrays())
    P2, N2, _, _, I2 = meshes[2]
    shadow = (P2 - N2 * .4, I2)
    lods = []
    for l, (P, N, U, X, I) in enumerate(meshes):
        b = pack_lod(P - origin, N, U, X, I, shadow if l == 0 else None)
        lods.append(dict(file=put(str(l), 'bin', b), tris=len(I) // 3, bytes=len(b)))
    P0 = meshes[0][0]
    lights = [dict(pos=[1.8, 7.8, 9.1], color='#ffd9ad', intensity=.7, range=12, live=True), dict(pos=[-33.6, 7.8, 12.7], color='#ffd9ad', intensity=.7, range=12, live=True)]
    e = dict(id=site, site=site, replaces=['w679032154'], min=P0.min(0).round(2).tolist(), max=P0.max(0).round(2).tolist(), ground=G, lods=lods, lights=lights,
             baked=dict(maps=tex, origin=origin.tolist(), lightMax=LIGHT_MAX, bytes=sum(len(b) for b, _ in enc.values()), night=1, day=0, bounce=float(opts.get('bgain', 2.4)), sky=T['sky'], maxSize=SIZE))
    json.dump(e, open(f'{store}/baked.json', 'w'))
    # install beside the footbridge that shares this site
    d = f'{OUT}/local/{site}'; keep = []
    for src in (d, f'{OUT}/sites/{site}'):
        if not os.path.exists(f'{src}/site.json'): continue
        for k in json.load(open(f'{src}/site.json'))['buildings']:
            if k['id'] == site or any(q['id'] == k['id'] for q in keep): continue
            def mv(f):
                files[os.path.basename(f)] = open(f'{OUT}/{f}', 'rb').read(); return f'local/{site}/{os.path.basename(f)}'
            for l in k['lods']: l['file'] = mv(l['file'])
            if k.get('shadow'): k['shadow'] = mv(k['shadow'])
            keep.append(k)
    shutil.rmtree(d, ignore_errors=True); os.makedirs(d)
    for f, b in files.items(): open(f'{d}/{f}', 'wb').write(b)
    json.dump(dict(version=1, site=site, stamp=int(time.time() * 1000), buildings=[e, *keep]), open(f'{d}/site.json', 'w'))
    print('tris', [l['tris'] for l in lods], 'maps MB', round(e['baked']['bytes'] / 1e6, 2), 'kept', [k['id'] for k in keep])


if __name__ == '__main__':
    main()
