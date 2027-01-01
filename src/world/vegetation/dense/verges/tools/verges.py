"""Composes roadside hedge and flower-bed clumps offline, bakes their occlusion and packs them with their layout.

python3 verges.py PLANTS_DIR KIT_DIR LAYOUT_DIR OUT_DIR [preview.jpg]
PLANTS_DIR holds the generated plant photographs (public/__cursor/assets/vegetation/trials/photo-verge).
KIT_DIR holds the extracted dense hedge kit (kit.pack.bin), for its ground tiles and a few extra plants.
LAYOUT_DIR holds one <track>.json of beds per track.
Writes OUT_DIR/verges.pack.bin: kit.json, color.webp, mask.webp, clumps.bin and the layouts.

A clump lies with x along the bed, y up and z running from the road (front, -z) into the bed.
"""
import json, math, os, struct, subprocess, sys, tempfile
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage as nd

LW, LH, PAD = 1024, 512, 6
W3 = np.array([.2126, .7152, .0722])
TAU = math.tau


def lin(c): return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)
def srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= .0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - .055)


# ---------------- textures ----------------
def keepcol(c, a, lum, tint=(1, 1, 1)):
    y = c @ W3; m = a > .5
    return (c * np.array(tint) * lum / max(y[m].mean(), 1e-4)).astype(np.float32)


def nz(shape, s, seed=0):
    n = nd.gaussian_filter(np.random.default_rng(seed).standard_normal(shape), s, mode='wrap')
    return n / (n.std() + 1e-6)


def fit(c, a, h, wmax=1000):
    H, W = a.shape; k = min(h * .85 / H, wmax / W, 1.0); sz = (max(8, round(W * k)), max(8, round(H * k)))
    # Resize premultiplied so edges keep their colour.
    ch = [np.asarray(Image.fromarray((c[..., i] * a).astype(np.float32)).resize(sz, Image.LANCZOS)) for i in range(3)]
    al = np.clip(np.asarray(Image.fromarray(a.astype(np.float32)).resize(sz, Image.LANCZOS)), 0, 1)
    return (np.clip(np.dstack(ch), 0, None) / np.maximum(al, .05)[..., None]).astype(np.float32), al.astype(np.float32)


def trim(c, a):
    ys, xs = np.where(a > .3)
    return c[ys.min():ys.max() + 1, xs.min():xs.max() + 1], a[ys.min():ys.max() + 1, xs.min():xs.max() + 1]


def patch(c, a, x0, x1, seed, bottom=0, top=0, power=2.6):
    """A rounded, ragged piece of a planting strip."""
    H, W = a.shape; i0, i1 = int(x0 * W), int(x1 * W)
    c, a = c[int(top * H):H - int(bottom * H), i0:i1], a[int(top * H):H - int(bottom * H), i0:i1]
    h, w = a.shape; v, u = np.mgrid[0:h, 0:w]; x = u / (w - 1) * 2 - 1; y = v / (h - 1)
    yc = (y - .62) / .62
    r = (np.abs(x) ** power + np.abs(np.minimum(yc, 0)) ** power) ** (1 / power)
    if bottom: r = (np.abs(x) ** power + np.abs((y - .5) / .5) ** power) ** (1 / power)
    lum = nd.gaussian_filter(c @ W3, 1.5); lum = (lum - lum.mean()) / (lum.std() + 1e-6)
    edge = 1 - r + .09 * nz((h, w), 7, seed) + .05 * lum
    return trim(c, (a * np.clip(edge / .06, 0, 1)).astype(np.float32))


class Photos:
    def __init__(s, d, kit):
        s.im = Image.open(f'{d}/plants.webp').convert('RGBA'); s.cells = json.load(open(f'{d}/atlas.json'))['cells']
        s.kc = Image.open(f'{kit}/color.webp').convert('RGB'); s.ka = Image.open(f'{kit}/mask.webp').convert('L'); s.kcells = json.load(open(f'{kit}/kit.json'))['cells']

    def get(s, k):
        u0, v0, u1, v1 = s.cells[k]['rect']; W, H = s.im.size
        a = np.asarray(s.im.crop((round(u0 * W), round((1 - v1) * H), round(u1 * W), round((1 - v0) * H)))).astype(np.float32) / 255
        return lin(a[..., :3]), a[..., 3]

    def kit(s, k):
        c = s.kcells[k]; u0, vb, u1, vt = c['rect']; o = c['layer'] * LH
        box = (round(u0 * LW), o + round(vt * LH), round(u1 * LW), o + round(vb * LH))
        return lin(np.asarray(s.kc.crop(box)).astype(np.float32) / 255), np.asarray(s.ka.crop(box)).astype(np.float32) / 255



# ---------------- painted and recoloured foliage ----------------
def hue(c, a, col, lum, keep=.25, gamma=1.0):
    """Give foliage another colour, keeping its shading and a little of its own variation."""
    y = c @ W3; m = a > .5; mean = max(y[m].mean(), 1e-4)
    k = np.clip(y / mean, 0, 4) ** gamma
    want = np.array(col, np.float32); want = want * lum / (want @ W3)
    own = c * lum / mean
    return (want * k[..., None] * (1 - keep) + own * keep).astype(np.float32)


BURG = (1.0, .22, .2)


class Canvas:
    """A transparent sheet painted back to front in linear colour."""
    def __init__(s, w, h, ss=2):
        s.w, s.h, s.ss = w, h, ss
        s.c = np.zeros((h * ss, w * ss, 3), np.float32); s.a = np.zeros((h * ss, w * ss), np.float32)

    def leaf(s, x, y, ang, L, W, col, bend=0., shade=.75, vein=.12, shape=.7, tip=None):
        """A lance leaf from (x, y); ang 0 points up, positive leans right."""
        k = s.ss; x, y, L, W = x * k, y * k, L * k, W * k
        dx, dy = math.sin(ang), -math.cos(ang); px, py = -dy, dx
        R = L + W
        x0, x1 = int(max(0, min(x, x + dx * L) - W * 2 - abs(bend) * L)), int(min(s.a.shape[1], max(x, x + dx * L) + W * 2 + abs(bend) * L))
        y0, y1 = int(max(0, min(y, y + dy * L) - W * 2 - abs(bend) * L)), int(min(s.a.shape[0], max(y, y + dy * L) + W * 2 + abs(bend) * L))
        if x1 <= x0 or y1 <= y0: return
        v, u = np.mgrid[y0:y1, x0:x1].astype(np.float32); u -= x; v -= y
        t = (u * dx + v * dy) / L; q = (u * px + v * py) - bend * L * t * t
        tc = np.clip(t, 0, 1)
        hw = W * .5 * np.maximum(np.sin(np.pi * tc ** shape), 0) ** .8
        m = (t > 0) & (t < 1) & (np.abs(q) < hw)
        if not m.any(): return
        e = q / np.maximum(hw, 1e-3)
        # One half of the folded blade catches more light than the other.
        f = np.where(e < 0, 1.12, shade) * (.72 + .4 * tc) * (1 - .18 * np.abs(e))
        f = f * (1 + vein * np.sin(tc * 90 - np.abs(e) * 9) * .5)
        f = np.where(np.abs(e) < .07, f * 1.35, f)
        base = np.array(col, np.float32)[None, None]
        if tip is not None:
            w = np.clip((tc - .45) / .4, 0, 1)[..., None]; base = base * (1 - w) + np.array(tip, np.float32) * w
        cc = base * f[..., None]
        sub = s.c[y0:y1, x0:x1]; sub[m] = cc[m]; s.a[y0:y1, x0:x1][m] = 1

    def stem(s, x0, y0, x1, y1, w, col):
        k = s.ss; n = int(math.hypot(x1 - x0, y1 - y0) * k / 2) + 1
        r = max(1, int(w * k / 2))
        for i in range(n + 1):
            t = i / n; x = int((x0 + (x1 - x0) * t) * k); y = int((y0 + (y1 - y0) * t) * k)
            if 0 <= x < s.a.shape[1] and 0 <= y < s.a.shape[0]:
                s.c[max(0, y - r):y + r, max(0, x - r):x + r] = col; s.a[max(0, y - r):y + r, max(0, x - r):x + r] = 1

    def out(s):
        k = s.ss
        a = s.a.reshape(s.h, k, s.w, k).mean((1, 3))
        c = (s.c * s.a[..., None]).reshape(s.h, k, s.w, k, 3).mean((1, 3)) / np.maximum(a, 1e-3)[..., None]
        return c.astype(np.float32), a.astype(np.float32)


LEAF = np.array([.07, .1, .03])
BRACT, TIP = (.38, .065, .012), (.42, .15, .02)


def bract(C, r, x, y, ang, L):
    """Parrot's heliconia: a few slim orange bracts fanning from one point."""
    C.stem(x, y, x - math.sin(ang) * L * 1.6, y + math.cos(ang) * L * 1.6, 2.2, (.07, .08, .02))
    for i, d in enumerate((-.3, .28, -.05)):
        C.leaf(x, y + i * 2, ang + d + r.uniform(-.08, .08), L * r.uniform(.8, 1.1), L * .3, BRACT, d * .2, .8, 0, .6, TIP)


def heli(seed, w=300, h=260, n=46, flowers=7, fan=False):
    """A spray of heliconia: many narrow upright lance leaves with orange bracts among them."""
    r = np.random.default_rng(seed); C = Canvas(w, h)
    order = []
    for i in range(n):
        depth = i / n
        if fan: bx = w / 2 + r.normal(0, w * .08); lean = (bx - w / 2) / w * 4 + r.normal(0, .45)
        else: bx = r.uniform(w * .14, w * .86); lean = r.normal(0, .5) + (bx / w - .5) * .5
        order.append((depth, bx, lean))
    fl = set(r.choice(np.arange(n // 2, n), flowers, replace=False)) if flowers else set()
    for i, (depth, bx, lean) in enumerate(order):
        by = h * r.uniform(.5, 1.05)
        if fan: by = h * r.uniform(.65, 1.0)
        edge = 1 - .45 * abs(bx / w - .5) * 2
        L = h * r.uniform(.36, .55); W = L * r.uniform(.24, .32)
        # Keep tips inside the sheet.
        top = by - math.cos(lean) * L
        lim = h * (.06 + .3 * (1 - edge) * 2)
        if top < lim: by += (lim - top) * .8
        C.stem(bx, by, bx - lean * 20, min(h, by + h * .25), 2.5, (.03, .045, .014))
        g = (.4 + .8 * depth) * r.uniform(.75, 1.2); warm = r.uniform(-.2, .25)
        col = LEAF * g * np.array([1 + warm, 1 + warm * .3, 1 - warm * .5])
        C.leaf(bx, by, lean, L, W, col, r.uniform(-.12, .12) + lean * .15, r.uniform(.55, .8), .2)
        if i in fl: bract(C, r, bx + r.uniform(-15, 15), by - L * r.uniform(.3, .7), lean * .5, h * .13)
    return C.out()


def heads(c, a, seed, col, n=40, rad=7, lum=.16):
    """Scatter small flower heads, as ixora carries them, over the upper foliage."""
    r = np.random.default_rng(seed); c = c.copy(); H, W = a.shape
    y = c @ W3; mean = y[a > .5].mean()
    want = np.array(col, np.float32); want *= lum / (want @ W3)
    inner = nd.binary_erosion(a > .5, iterations=rad)
    ys, xs = np.where(inner[: int(H * .75)])
    v, u = np.mgrid[-rad * 2:rad * 2 + 1, -rad * 2:rad * 2 + 1]
    for _ in range(n):
        i = r.integers(len(ys)); cy, cx = ys[i], xs[i]; R = rad * r.uniform(.7, 1.3)
        if cy < rad * 2 or cx < rad * 2 or cy > H - rad * 2 - 1 or cx > W - rad * 2 - 1: continue
        sl = (slice(cy - rad * 2, cy + rad * 2 + 1), slice(cx - rad * 2, cx + rad * 2 + 1))
        d = np.hypot(u, v * 1.25) / R + r.normal(0, .18, u.shape)
        m = np.clip((1 - d) * 4, 0, 1)[..., None] * (a[sl] > .5)[..., None]
        k = (.55 + .6 * np.clip(-v / R * .5 + .5, 0, 1)) * np.clip(.6 + .5 * y[sl] / mean, .5, 1.4) * r.uniform(.75, 1.2, u.shape)
        c[sl] = c[sl] * (1 - m) + want * k[..., None] * m
    return c


def ginger(c, a, i):
    """Photographed ginger leaves with heliconia bracts set among their tips."""
    c = keepcol(c, a, .085, (1.1, 1.06, .9)); H, W = a.shape
    r = np.random.default_rng(40 + i); C = Canvas(W, H)
    for k in range(8):
        x = (k + r.uniform(.2, .8)) / 8 * (W - 50) + 25
        col = np.where(a[:, int(x)] > .5)[0]
        if len(col): bract(C, r, x, min(H - 20, col[0] + r.uniform(25, 80)), r.normal(0, .25), H * .14)
    bc, ba = C.out(); ba = ba * (a > .3)
    return c * (1 - ba[..., None]) + bc * ba[..., None]


def textures(P):
    T = {}
    def put(k, c, a): T[k] = (c.astype(np.float32), a.astype(np.float32), 0)
    def plant(k, src, h=260, lum=.075, tint=(1, 1, 1), cut=0, kit=False):
        c, a = P.kit(src) if kit else P.get(src)
        if cut:
            H, W = a.shape; v, u = np.mgrid[0:H, 0:W]; x = u / W * 2 - 1
            lim = (1 - cut) - .12 * x ** 2 + .04 * nz((H, W), 10, 3)
            a = a * np.clip((lim - v / H) / .03, 0, 1)
        c, a = fit(*trim(c, a), h, 480)
        put(k, keepcol(c, a, lum, tint), a)
    def pieces(k, src, n=2, h=200, lum=.075, tint=(1, 1, 1), span=.55, kit=False, fn=None, **kw):
        c, a = P.kit(src) if kit else P.get(src)
        for i in range(n):
            x0 = i * (1 - span) / max(1, n - 1)
            cc, aa = fit(*patch(c, a, x0, x0 + span, i + len(k), **kw), h, 480)
            put(f'{k}{i}', fn(cc, aa, i) if fn else keepcol(cc, aa, lum, tint), aa)
    red = lambda cc, aa, i: hue(cc, aa, BURG, .04, .08, 1.2)
    red2 = lambda cc, aa, i: hue(cc, aa, (1.0, .32, .17), .044, .1, 1.2)
    red3 = lambda cc, aa, i: hue(cc, aa, (.95, .24, .3), .038, .1, 1.2)
    # Clipped faces: square-shouldered pieces.
    pieces('clip', 's_clip', 2, 200, .075, span=.5, power=7)
    pieces('clipt', 's_clip', 2, 130, .08, span=.3, bottom=.45, power=2.4)
    pieces('fine', 's_fine', 2, 190, .085, (.92, 1.03, 1), span=.5, power=6)
    pieces('edge', 's_edge', 2, 160, .085, (.92, 1.03, 1), span=.45, power=4)
    pieces('leafy', 's_leafy', 2, 190, .078, span=.5)
    pieces('trim', 's_leafy', 2, 200, .076, span=.5, power=4.5)
    pieces('deep', 's_loose', 2, 240, .074, span=.55, power=3.4)
    pieces('wall', 's_mass', 2, 240, .07, span=.55, power=3.4)
    pieces('lush', 's_lush', 2, 220, .08, span=.5)
    pieces('ginger', 's_ginger', 3, 230, .078, (1.15, 1.06, .8), span=.4, fn=ginger)
    pieces('strap', 's_strap', 2, 190, .08, span=.42)
    pieces('pan', 's_pandan', 2, 200, .082, (1.08, 1.03, .9), span=.42)
    pieces('redl', 's_loose', 2, 220, span=.5, fn=red)
    pieces('redf', 's_leafy', 2, 190, span=.5, fn=red2)
    pieces('redm', 's_mass', 2, 200, span=.45, fn=red3)
    pieces('ixr', 's_leafy', 2, 190, span=.5, fn=lambda cc, aa, i: heads(keepcol(cc, aa, .07), aa, 5 + i, (1, .16, .06), 36, 6, .13))
    pieces('ixo', 's_loose', 1, 210, span=.5, fn=lambda cc, aa, i: heads(keepcol(cc, aa, .072), aa, 9, (1, .42, .05), 40, 6, .15))
    pieces('pink', 's_fine', 1, 190, span=.5, power=5, fn=lambda cc, aa, i: heads(keepcol(cc, aa, .08, (.9, 1.05, 1.1)), aa, 3, (1, .3, .5), 26, 5, .16))
    pieces('fan', 'b_lady', 2, 230, .075, (.95, 1, 1.05), span=.55, bottom=.3, power=2.2)
    pieces('fanb', 'b_palm2', 2, 230, .075, (.95, 1, 1.05), span=.6, bottom=.38, power=2.2)
    plant('loose', 'b_loose', 260); plant('pandan', 'b_pandan', 230); plant('galangal', 'b_galangal', 260, .075, (1.1, 1.04, .85))
    plant('broad', 'b_broad', 190); plant('cycad', 'b_cycad', 300, .07)
    plant('lady', 'b_lady', 300, .08, cut=.12); plant('cane', 'b_cane', 300, .08, cut=.15)
    plant('fern', 'b_fern', 230, .075)
    plant('bloom', 'b_bloom', 220); plant('ixora', 'b_ixora', 220, kit=True); plant('gold', 'b_gold', 220, kit=True)
    plant('wide', 'b_wide', 150, .085)
    plant('plum', 'b_plum', 220, .046, (1.3, .9, .8), kit=True)
    c, a, _ = T['loose']; put('redb', hue(c, a, BURG, .044, .08, 1.2), a); put('redb2', hue(c, a, (1.0, .34, .18), .048, .1, 1.2), a)
    c, a, _ = T['broad']; put('redw', hue(c, a, (.95, .24, .28), .042, .08, 1.2), a)
    for i in range(3): put(f'heli{i}', *heli(11 + i, 320, 240, 70, 9))
    for i in range(2): put(f'helif{i}', *heli(21 + i, 240, 260, 44, 6 - 2 * i, True))
    # One blade for the modelled leaves.
    C = Canvas(56, 200); C.leaf(28, 198, 0, 196, 52, LEAF * 1.05, 0, .75, .2, .78); put('blade', *C.out())
    return T


class Atlas:
    def __init__(s):
        s.layers = []; s.cells = {}; s.new()

    def new(s):
        s.layers.append(np.zeros((LH, LW, 4), np.float32)); s.x = s.y = s.row = 0

    def add(s, k, c, a, piv=0):
        h, w = a.shape
        if s.x + w + 2 * PAD > LW: s.x = 0; s.y += s.row; s.row = 0
        if s.y + h + 2 * PAD > LH: s.new()
        x, y = s.x + PAD, s.y + PAD
        # Bleed colour outward so mips keep no dark fringe.
        m = a > .4
        if m.any() and not m.all():
            idx = nd.distance_transform_edt(~m, return_distances=False, return_indices=True)
            c = c[idx[0], idx[1]]
        rgba = np.dstack([c, a])
        full = a.min() > .9
        p = np.pad(rgba, ((PAD, PAD), (PAD, PAD), (0, 0)), mode='edge')
        if not full: p[..., 3] = np.pad(a, PAD)
        s.layers[-1][y - PAD:y + h + PAD, x - PAD:x + w + PAD] = p
        e = 1.5 if full else 0
        # rect: u0, vBottom, u1, vTop
        s.cells[k] = dict(layer=len(s.layers) - 1, rect=[(x + e) / LW, (y + h - e) / LH, (x + w - e) / LW, (y + e) / LH], aspect=w / h, piv=piv, fill=float(a.mean()), solid=bool(full))
        s.x += w + 2 * PAD; s.row = max(s.row, h + 2 * PAD)




# ---------------- geometry ----------------
def nrm(v):
    v = np.asarray(v, float); return v / (np.linalg.norm(v) + 1e-9)


UP = np.array([0., 1, 0])


class Mesh:
    def __init__(s, A, seed, lod=0):
        s.A, s.r, s.lod = A, np.random.default_rng(seed), lod
        s.P, s.N, s.UV, s.C, s.I, s.G = [], [], [], [], [], []
        s.ph = s.r.uniform(0, 6); s.n = 0; s.ctr = np.zeros(3); s.vol = .5

    def u(s, a, b): return s.r.uniform(a, b)

    def grid(s, k, P, N, col=(1, 1, 1), flip=False, vol=None, g=(.1, 1.)):
        """P, N: rows (base to tip) x cols x 3."""
        c = s.A.cells[k]; R, Cn = P.shape[:2]
        u0, vb, u1, vt = c['rect']
        uu = np.linspace(u0, u1, Cn); vv = np.linspace(vb, vt, R)
        if flip: uu = uu[::-1]
        U, V = np.meshgrid(uu, vv)
        P = P.reshape(-1, 3); N = N.reshape(-1, 3)
        vol = s.vol if vol is None else vol
        O = P - s.ctr + UP * .15; O /= np.linalg.norm(O, axis=1, keepdims=True) + 1e-9
        N = N / (np.linalg.norm(N, axis=1, keepdims=True) + 1e-9)
        N = N * (1 - vol) + O * vol
        N /= np.linalg.norm(N, axis=1, keepdims=True) + 1e-9
        s.P.append(P); s.N.append(N); s.UV.append(np.stack([U.ravel(), V.ravel(), np.full(R * Cn, c['layer'])], 1))
        s.C.append(np.tile(col, (R * Cn, 1)))
        i = (np.arange(R - 1)[:, None] * Cn + np.arange(Cn - 1)[None]).ravel() + s.n
        s.I.append(np.stack([i, i + 1, i + Cn + 1, i, i + Cn + 1, i + Cn], 1).ravel())
        s.G.append(np.repeat(np.linspace(g[0], g[1], R), Cn))
        s.n += R * Cn

    def done(s):
        return dict(P=np.concatenate(s.P), N=np.concatenate(s.N), UV=np.concatenate(s.UV), C=np.concatenate(s.C), I=np.concatenate(s.I), G=np.concatenate(s.G))



def tint(m, k=1, warm=0):
    g = k * m.u(.85, 1.15); w = warm + m.u(-.05, .05)
    return np.array((g * (1 + w), g, g * (1 - w)))


def shell(m, k, c, az, H, W, col, bow=.22, lean=.1, rows=3, cols=3, g=(.1, 1.)):
    """A bowed sheet standing on c, its face turned toward azimuth az."""
    if m.lod: rows, cols = 2, 2
    n = np.array([math.cos(az), 0, math.sin(az)]); sd = np.array([-n[2], 0, n[0]])
    P = np.zeros((rows, cols, 3)); N = np.zeros_like(P)
    for j in range(rows):
        t = j / (rows - 1)
        for i in range(cols):
            e = i / (cols - 1) - .5
            o = bow * W * (1 - 4 * e * e) * (.5 + .5 * math.sin(t * math.pi)) - lean * H * t * t
            P[j, i] = c + sd * e * W + n * o + UP * t * H
            N[j, i] = n * (1 - .5 * t) + sd * e * 1.8 + UP * (.15 + .9 * t)
    m.grid(k, P, N, tuple(col), m.r.random() < .5, g=g)


def plant(m, k, x, z, h, y=0, wide=1, col=None, n=3, sink=.06, g=None, turn=.5):
    """One plant as crossed bowed sheets, the first turned toward the path."""
    asp = m.A.cells[k]['aspect']; col = tint(m) if col is None else np.asarray(col)
    c = np.array([x, y - h * sink, z]); m.ctr = c + UP * h * .35 + [0, 0, .25 * h]; m.vol = .45
    N = min(n, 2) if m.lod else n
    a0 = -math.pi / 2 + m.u(-turn, turn)
    g = g or ((.4, 1.) if y > .2 else (.1, 1.))
    for i in range(N):
        shell(m, k, c, a0 + i * math.pi / N, h * (1 + sink), h * (1 + sink) * asp * wide, col, .16 if i % 2 == 0 else -.12, .06, g=g)


def row(m, k, x, z, h, y=0, col=None, turn=.6, cross=True, wide=1, g=(.1, 1.)):
    """A piece of planting strip facing the path, with a cross piece for depth."""
    asp = m.A.cells[k]['aspect']; col = tint(m) if col is None else np.asarray(col)
    c = np.array([x, y - .05, z]); m.ctr = c + UP * h * .2 + [0, 0, .5]; m.vol = .3
    a = -math.pi / 2 + m.u(-turn, turn)
    shell(m, k, c, a, h + .05, h * asp * wide, col, .12, .25, 3, 4, g)
    if cross: shell(m, k, c + [0, 0, .1], a + 1.2 * (1 if m.r.random() < .5 else -1), h * .95, h * asp * .8, col * .9, .1, .15, 2, 3, g)


def core(m, k, L, D, H, col=.7, z=0):
    """A low rounded body that closes the gaps under the plants."""
    rows, cols = (4, 5) if not m.lod else (3, 3)
    P = np.zeros((rows, cols, 3)); N = np.zeros_like(P); m.ctr = np.array([0, 0, z]); m.vol = .2
    ph = m.u(0, 6)
    for i in range(cols):
        u = i / (cols - 1) * 2 - 1
        for j in range(rows):
            t = j / (rows - 1); a = t * math.pi
            hh = H * (1 - .55 * abs(u) ** 3) * (1 + .15 * math.sin(u * 4 + ph))
            P[j, i] = [u * L / 2, math.sin(a) * hh - .05, z - math.cos(a) * D / 2 * (1 - .3 * abs(u) ** 2)]
            N[j, i] = [u * .5, math.sin(a) + .3, -math.cos(a)]
    m.grid(k, P, N, (col, col, col), g=(.15, .35))



def pick(m, ks): return ks[int(m.r.integers(len(ks)))] if isinstance(ks, (list, tuple)) else ks


def along(m, L, n, j=.3): return [((i + .5 + m.u(-j, j)) / n - .5) * L for i in range(n)]


def skirt(m, L, D, h, ks, n=3, z=-.38, k=1., y=0, g=(.1, 1.)):
    w = h * m.A.cells[ks[0]]['aspect']
    n = max(n, math.ceil(L / (w * (.62 if not m.lod else .9))))
    for x in along(m, L, n): row(m, pick(m, ks), x, z * D + m.u(-.1, .1), h * m.u(.88, 1.12), y, tint(m, k), wide=1.2 if m.lod else 1, g=g)


def scatter(m, L, z0, z1, h, ks, per=1.6, wide=1.15, warm=0, y=0, k=1., g=None):
    n = int(L * (z1 - z0) * per * (.6 if m.lod else 1)) + 1
    for i in range(n):
        x = ((i + m.r.random()) / n - .5) * L
        plant(m, pick(m, ks), x, m.u(z0, z1), h * m.u(.85, 1.15) * (1.08 if m.lod else 1), y, wide * (1.2 if m.lod else 1), tint(m, k, warm), 2, g=g)


def blade(m, o, az, el, L, W, droop, col, g=(.5, 1.)):
    """One modelled leaf arching out from o."""
    d = np.array([math.cos(az), 0, math.sin(az)]); sd = np.array([-d[2], 0, d[0]])
    roll = m.u(-.6, .6); sd = nrm(sd + UP * roll)
    rows = 4; P = np.zeros((rows, 2, 3)); N = np.zeros_like(P); p = np.array(o, float)
    for j in range(rows):
        t = j / (rows - 1); e = el - droop * t
        f = d * math.cos(e) + UP * math.sin(e)
        n = nrm(np.cross(sd, f)); n = n if n[1] > 0 else -n
        for i, s in enumerate((-.5, .5)):
            P[j, i] = p + sd * s * W; N[j, i] = n * .6 + UP * .6 + d * .4
        p = p + f * L / (rows - 1)
    m.grid('blade', P, N, tuple(col), m.r.random() < .5, vol=.25, g=g)


def box(m, k, L, D, H, col=.8, top='top', z=0, round_=.22, wob=.03):
    """The solid body of a clipped hedge with rounded shoulders. Its ends overlap the neighbours."""
    cols = 7 if not m.lod else 3
    r = min(round_, D * .3, H * .3); w = D / 2
    prof = [(-w * .94, -.05), (-w, H * .5), (-w, H - r), (-w + r * .35, H - r * .3), (-w + r, H), (w - r, H), (w - r * .35, H - r * .3), (w, H - r), (w * .94, -.05)]
    if m.lod: prof = [(-w, -.05), (-w, H - r * .6), (-w + r, H), (w - r, H), (w, H - r * .6), (w, -.05)]
    ph = m.u(0, 6); m.ctr = np.array([0, H * .3, z]); m.vol = .1
    # Split into pieces no longer than the tile, so leaves keep their size.
    segs = max(1, round(L / 1.6))
    for sgi in range(segs):
        P = np.zeros((len(prof), 3, 3)); N = np.zeros_like(P)
        for i in range(3):
            u = (sgi + i / 2) / segs; x = (u - .5) * L
            dh = wob * math.sin(u * 7 + ph) + wob * .6 * math.sin(u * 17 + ph * 2)
            for j, (zz, yy) in enumerate(prof):
                P[j, i] = [x, yy + dh * max(0, yy / H), z + zz + dh * .5 * math.copysign(1, zz)]
                N[j, i] = [0, max(.1, (yy - H * .45) / H * 1.6) + .15, zz / w * (1.2 if yy < H - r * .5 else .4)]
        # Front and back take the side tile, the crown the top tile.
        cut = 3 if not m.lod else 2; cut2 = len(prof) - cut - 1
        m.grid(k, P[:cut + 1], N[:cut + 1], (col, col, col), g=(.25, .85))
        m.grid(top, P[cut:cut2 + 1], N[cut:cut2 + 1], (col * 1.05,) * 3, g=(.9, .9))
        m.grid(k, P[cut2:][::-1], N[cut2:][::-1], (col, col, col), g=(.25, .85))
    for e in (-1, 1):
        P = np.zeros((2, 2, 3)); N = np.zeros_like(P)
        for j in range(2):
            for i in range(2):
                P[j, i] = [e * L * .48, (H - r * .4) * j - .05, z + (i * 2 - 1) * w * (.95 - .1 * j)]; N[j, i] = [e, .3 + .5 * j, (i * 2 - 1) * .4]
        m.grid(k, P, N, (col, col, col), g=(.25, .85))


def clipped(face, sprigs, body='core', top='top'):
    """A clipped hedge: a solid body under a skin of sprigs that softens its outline."""
    def f(m, L, D, H, v):
        box(m, body, L * 1.12, D * .82, H * .94)
        n = 3 if not m.lod else 2
        tiers = 2 if H > 1.6 and not m.lod else 1
        for t in range(tiers):
            hh = H / tiers * (1.25 if tiers > 1 else 1); y0 = t * (H - hh)
            for x in along(m, L, n, .1):
                k = pick(m, face); c = np.array([x, y0 - .03, -D * .43 - t * .02]); m.ctr = np.array([x, H * .4, 0]); m.vol = .15
                shell(m, k, c, -math.pi / 2 + m.u(-.12, .12), hh, L / n * 1.3, tint(m, 1.0), .05, .02, 3, 3, (.3 + .3 * t, 1. - .3 * (tiers - 1 - t)))
        # Sprigs break the top edge, turned every way so the crown stays ragged from along the road.
        for x in along(m, L * 1.08, 12 if not m.lod else 5, .4):
            k = pick(m, sprigs); h = m.u(.28, .4); c = np.array([x, H - h * .78, m.u(-.4, .3) * D]); m.ctr = np.array([x, H * .5, 0]); m.vol = .3
            shell(m, k, c, m.u(0, TAU), h, h * 1.8, tint(m, 1.05, .03), .1, .3, 2, 2, (.75, 1.))
        for e in (-1, 1):
            k = pick(m, face); hh = min(H, 1.3); c = np.array([e * L * .5, H - hh, 0]); m.ctr = np.array([0, H * .4, 0]); m.vol = .15
            shell(m, k, c, 0 if e > 0 else math.pi, hh, D * 1.05, tint(m, .95), .05, .02, 2, 3, (.4, 1.))
        if not m.lod:
            for x in along(m, L, 6, .4):
                k = pick(m, sprigs); h = m.u(.35, .5); c = np.array([x, m.u(.4, .7) * H, -D * .5]); m.ctr = np.array([x, H * .4, 0]); m.vol = .3
                shell(m, k, c, -math.pi / 2 + m.u(-.9, .9), h, h * 1.6, tint(m, m.u(.9, 1.15)), .15, .1, 2, 3, (.6, 1.))
    return f


def tufts(m, L, D, H, v):
    """A deep mass of parrot's heliconia in overlapping tufts of uneven height, orange bracts over the leaves."""
    core(m, 'core', L * 1.12, D * .85, H * .58, .55)
    gs, hs = ['ginger0', 'ginger1', 'ginger2'], ['heli0', 'heli1', 'heli2']
    h = 1.4; y = H - h
    skirt(m, L, D, 1.3, gs, 2, -.3, .8)
    skirt(m, L, D, h * 1.0, gs, 2, .3, .9, y, (.3, 1.))
    skirt(m, L, D, h * .95, gs, 2, 0, 1.0, y - .05, (.3, 1.))
    skirt(m, L, D, h * .88, gs, 2, -.36, 1.0, y - .05, (.3, 1.))
    skirt(m, L, D, h * .6, hs, 3, -.42, 1.0, y + h * .4, (.55, 1.))
    prof = [[1.0, 1.1, .94, 1.04], [1.08, .95, 1.02, 1.1], [.95, 1.03, 1.1, .97], [1.04, .96, 1.0, 1.08]][v % 4]
    for i, x in enumerate(along(m, L, 4, .25)):
        top = H * prof[i] + .06; hh = .95; z = m.u(-.25, .25) * D
        col = tint(m, 1.05, m.u(-.05, .12))
        plant(m, ['helif0', 'helif1'][(i + v) % 2], x, z, hh, top - hh, 1.15, col, 3, g=(.45, 1.), turn=.7)
        if m.lod: continue
        m.ctr = np.array([x, top - .8, z])
        for q in range(14):
            az = q / 14 * TAU + m.u(-.3, .3); r = m.u(.05, .3)
            o = [x + math.cos(az) * r, top - m.u(.4, .7), z + math.sin(az) * r]
            blade(m, o, az, m.u(.85, 1.4), m.u(.45, .65), m.u(.14, .19), m.u(.3, 1.0), col * m.u(.85, 1.15), (.45, 1.))


def redbed(m, L, D, H, v):
    """A band of burgundy shrubs, loosely trimmed, each with its own crown and shade of red."""
    box(m, 'rcore', L * 1.1, D * .7, H * .8, .85, 'rcore', round_=.35, wob=.08)
    h = 1.2; y = H - h
    skirt(m, L, D, 1.2, ['redl0', 'redm0'], 2, -.3, .8)
    skirt(m, L, D, h, ['redl0', 'redl1', 'redm1'], 3, .15, 1.0, y - .05, (.3, 1.))
    skirt(m, L, D, h * .9, ['redf0', 'redf1', 'redm0'], 3, -.38, 1.05, y - .1, (.35, 1.))
    tops = [['redb', 'plum', 'redb2', 'redb'], ['plum', 'redb', 'redw', 'redb2'], ['redb2', 'redb', 'plum', 'redb'], ['redw', 'redb2', 'redb', 'plum']][v % 4]
    for i, x in enumerate(along(m, L, 5, .25)):
        top = H * m.u(.95, 1.1); hh = m.u(.8, 1.0)
        plant(m, tops[i % 4], x, m.u(-.15, .15) * D, hh, top - hh, 1.35, tint(m, 1.1), 3, g=(.55, 1.), turn=.8)


def group(m, k, x, z, h, n=3, spread=.6, **kw):
    plant(m, k, x, z, h, **kw)
    for i in range(n - 1):
        s = 1 if i % 2 == 0 else -1
        plant(m, k, x + s * spread * (1 + i // 2 * .8) * m.u(.8, 1.2), z + m.u(-.3, .1), h * m.u(.7, .85), **kw)


def mass(ks, tops, fill='core', lead=None, front=None, k=1.):
    """A loose continuous shrub mass with an uneven crown."""
    def f(m, L, D, H, v):
        core(m, fill, L * 1.12, D * .85, H * .62, .6)
        prof = [[.9, 1.1, 1.0], [1.08, .92, 1.05], [1.0, 1.05, .88], [.95, 1.0, 1.12]][v % 4]
        a = ks[v % len(ks)]
        skirt(m, L, D, H * .85, [a, ks[(v + 1) % len(ks)]], 2, .25, .9 * k)
        skirt(m, L, D, H * .8, front or [a, ks[(v + 2) % len(ks)]], 2, -.36, k)
        skirt(m, L, D, H * .95, [a], 2, -.05, k)
        for i, x in enumerate(along(m, L, 3, .25)):
            top = H * prof[i]; h = H * .62
            plant(m, tops[(v + (i == 2)) % len(tops)], x, m.u(-.15, .15) * D, h, top - h, 1.25, tint(m, 1.05 * k), 3, g=(.55, 1.), turn=.8)
        if not m.lod: scatter(m, L, -D * .45, -D * .2, H * .45, tops, 2.5, 1.2, 0, H * .3, k, (.5, 1.))
        if lead:
            q, s = lead[v % len(lead)]
            if q: group(m, q, (-.25, .25, 0, .1)[v % 4] * L, 0, H * s, 2, .55, g=(.4, 1.))
    return f


def straps(m, L, D, H, v):
    """Strap-leaved ground cover and pandan in a dense drift."""
    core(m, 'core', L * 1.12, D * .85, H * .4, .6)
    ks = ['strap0', 'pan0', 'strap1', 'pan1']
    for j in range(3): skirt(m, L, D, H * (.8 + .12 * j), ks[v % 2::2] + [ks[(v + 1) % 4]], 3, -.38 + .36 * j, g=(.3, 1.))
    scatter(m, L, -D * .45, D * .4, H * 1.05, ['pandan', 'pandan', 'broad' if v == 1 else 'pandan'], 2.6, 1.25, .04, g=(.35, 1.))


def stack(m, ks, x, z, top, h, n=3, k=1.):
    """One tall plant built from sprays at their true leaf size."""
    for i in range(n):
        t = i / max(1, n - 1)
        plant(m, pick(m, ks), x + m.u(-.35, .35), z + m.u(-.15, .15), h, top - h - (1 - t) * h * .8, 1.5 - .25 * t, tint(m, k), 3, g=(.4 + .3 * t, 1.), turn=.8)


def palms(m, L, D, H, v):
    """Clumps of small palms and cycads over shrubs, as planted against podiums."""
    core(m, 'core', L * 1.1, D * .8, H * .4, .6)
    skirt(m, L, D, H * .55, ['deep0', 'wall0', 'lush0'], 2, .2, .9)
    skirt(m, L, D, H * .45, ['strap0', 'lush1', 'pan1'], 2, -.38)
    A, B = ['fan0', 'fan1'], ['fanb0', 'fanb1']
    lay = [[(A, -.32, 1.02), (A, -.1, .95), (B, .12, .88), ('cycad', .34, .8)], [('cycad', -.3, .82), (B, -.02, .95), (B, .2, 1.05), (A, .4, .92)], [(B, -.35, .95), (A, -.12, 1.06), (A, .12, 1.0), (B, .35, .92)]][v]
    for k, x, s in lay:
        if k == 'cycad': plant(m, k, x * L, -D * .1, H * s, 0, 1.05, tint(m, 1.05), 3, g=(.45, 1.))
        else: stack(m, k, x * L, D * m.u(-.1, .15), H * s, H * .4, 3)
    scatter(m, L, -D * .3, D * .3, H * .38, ['fan0', 'fan1', 'broad'], 2.4, 1.3, 0, H * .35, 1, (.4, 1.))


def trimmed(face, tops, body='core'):
    """A hedge kept roughly in shape: a full body whose crown breaks into separate bushes."""
    def f(m, L, D, H, v):
        box(m, body, L * 1.1, D * .7, H * .78, .7, 'top' if body == 'core' else body, round_=.3, wob=.06)
        skirt(m, L, D, min(H, 1.3), face, 3, -.38, 1.0, max(0, H - 1.3) - .05, (.3, 1.))
        if H > 1.5: skirt(m, L, D, 1.2, face, 2, -.36, .8)
        skirt(m, L, D, min(H, 1.2), face, 2, .3, .85, max(0, H - 1.2), (.3, .95))
        for i, x in enumerate(along(m, L * 1.02, 5, .3)):
            top = H * m.u(.94, 1.1); hh = m.u(.6, .8)
            plant(m, tops[(i + v) % len(tops)], x, m.u(-.2, .15) * D, hh, top - hh, 1.5, tint(m, 1.05, m.u(-.05, .08)), 2, g=(.5, 1.), turn=.9)
    return f


def lush(m, L, D, H, v):
    """Mixed tropical shrubs in two or three greens, as along shaded city kerbs."""
    core(m, 'core', L * 1.12, D * .85, H * .62, .55)
    h = min(H, 1.4); y = H - h
    if y > .2: skirt(m, L, D, 1.2, ['deep0', 'wall1'], 2, -.3, .8)
    A = [['deep0', 'leafy0'], ['lush0', 'deep1'], ['wall0', 'lush1'], ['leafy1', 'deep1']][v % 4]
    T = [['loose', 'broad', 'loose'], ['wide', 'loose', 'galangal'], ['loose', 'wide', 'fern'], ['broad', 'loose', 'wide']][v % 4]
    warm = (0, .1, -.05, .05)[v % 4]
    skirt(m, L, D, h * .95, A, 2, .28, .85, y, (.25, .95))
    skirt(m, L, D, h * .85, A[::-1], 2, -.36, 1.0, y - .05, (.3, 1.))
    for i, x in enumerate(along(m, L, 4, .25)):
        top = H * m.u(.88, 1.1); hh = m.u(.8, 1.05)
        plant(m, T[i % 3], x, m.u(-.2, .15) * D, hh, top - hh, 1.3, tint(m, 1.05, warm), 3, g=(.45, 1.), turn=.8)


def accent(ks, under, fill='core'):
    """One specimen plant rising out of a bed."""
    def f(m, L, D, H, v):
        core(m, fill, L, D * .8, H * .45, .55)
        skirt(m, L, D, H * .6, under, 2, -.1, .85)
        k, s = ks[v % len(ks)]
        hh = H * s
        plant(m, k, 0, 0, hh, H - hh, 1.1, tint(m, 1.05), 3, g=(.5, 1.), turn=.6)
        if not m.lod: plant(m, k, .35, .1, hh * .7, H * .82 - hh * .7, 1.1, tint(m, .95), 2, g=(.45, 1.), turn=.9)
    return f


# family: (length, depth, height, variants, builder)
FAM = {
    'hedge': (3.2, 1.3, 1.4, 3, clipped(['clip0', 'clip1'], ['clipt0', 'clipt1'])),
    'tall': (3.2, 1.4, 1.9, 2, clipped(['clip0', 'clip1'], ['clipt0', 'clipt1'])),
    'gold': (3.2, 1.3, 1.6, 2, clipped(['fine0', 'fine1'], ['edge0', 'edge1'], 'gcore', 'gcore')),
    'pink': (3.2, 1.3, 1.5, 2, clipped(['pink0', 'clip0'], ['clipt0', 'pink0'])),
    'trim': (3.2, 1.4, 1.5, 3, trimmed(['trim0', 'trim1', 'leafy0'], ['wide', 'clipt0', 'wide', 'broad'])),
    'heli': (3.2, 1.8, 1.8, 4, tufts),
    'red': (3.2, 1.6, 2.0, 4, redbed),
    'shrub': (3.2, 1.8, 1.9, 4, lush),
    'ixora': (3.2, 1.8, 1.6, 3, mass(['ixr0', 'ixo0', 'ixr1'], ['ixora', 'gold', 'bloom'])),
    'strap': (3.2, 1.8, 1.6, 3, straps),
    'palm': (3.2, 2.0, 2.2, 3, palms),
    'spear': (1.4, 1.4, 2.5, 3, accent([('lady', .62), ('cane', .68), ('cycad', .5)], ['deep0', 'lush0'])),
}


def compose(A, fam, v, lod):
    L, D, H, _, f = FAM[fam]
    m = Mesh(A, sum(map(ord, fam)) * 31 + v, lod); f(m, L, D, H, v)
    return m.done()



# ---------------- baking ----------------
def samples(M, per_m2, rng, cap=400):
    T = M['I'].reshape(-1, 3); P = M['P'][T]
    area = .5 * np.linalg.norm(np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]), axis=1)
    n = np.minimum(cap, np.ceil(area * per_m2).astype(int) + 1)
    t = np.repeat(np.arange(len(T)), n)
    a, b = rng.random(len(t)), rng.random(len(t)); f = a + b > 1; a[f], b[f] = 1 - a[f], 1 - b[f]
    w = np.stack([1 - a - b, a, b], 1)
    return T[t], w, t, (area / n)[t]


def interp(X, T, w): return (X[T] * w[..., None]).sum(1)


def tex(A, uv):
    L = A[uv[:, 2].astype(int), np.clip((uv[:, 1] * LH).astype(int), 0, LH - 1), np.clip((uv[:, 0] * LW).astype(int), 0, LW - 1)]
    return L


def occlude(M, A, L, D, rng):
    """Sky visibility per vertex through a voxel grid of leaf area, with neighbours assumed alongside."""
    vs = .08
    T, w, t, ar = samples(M, 1500, rng)
    uv = interp(M['UV'], T, w); keep = tex(A, uv)[:, 3] > .5
    Q = interp(M['P'], T, w)[keep]; ar = ar[keep]
    Q = np.concatenate([Q, Q + [L, 0, 0], Q - [L, 0, 0]]); ar = np.tile(ar, 3)
    lo = np.array([-L - .5, 0, -D - .8]); hi = np.array([L + .5, M['P'][:, 1].max() + .3, D + .8])
    dim = np.ceil((hi - lo) / vs).astype(int)
    g = np.zeros(dim, np.float32)
    ijk = np.clip(((Q - lo) / vs).astype(int), 0, dim - 1)
    np.add.at(g, tuple(ijk.T), ar / vs ** 2)
    g = nd.gaussian_filter(g, .7)
    dirs = []
    for i in range(20):
        y = .08 + .92 * (i + .5) / 20; a = i * 2.4; r = math.sqrt(1 - y * y); dirs.append([r * math.cos(a), y, r * math.sin(a)])
    dirs = np.array(dirs)
    P, N = M['P'], M['N']; vis = np.zeros(len(P)); wsum = np.zeros(len(P))
    for d in dirs:
        acc = np.zeros(len(P))
        for s in range(2, 18):
            q = P + N * .04 + d * s * vs
            ijk = ((q - lo) / vs).astype(int); ok = ((ijk >= 0) & (ijk < dim)).all(1)
            acc[ok] += g[tuple(ijk[ok].T)]
        wt = np.clip(N @ d * .6 + .5, .1, 1.2)
        vis += np.exp(-acc * 1.1) * wt; wsum += wt
    vis /= wsum
    return vis


def render(M, A, vis, right, up, size, rng, box=None, shade=None):
    """Orthographic splatting render. Returns linear colour, alpha and visibility."""
    right, up = nrm(right), nrm(up); fwd = np.cross(up, right)
    X, Y = M['P'] @ right, M['P'] @ up
    if box is None: box = (X.min(), Y.min(), X.max(), Y.max())
    w, h = size; sx, sy = w / (box[2] - box[0]), h / (box[3] - box[1])
    T, wt, t, _ = samples(M, sx * sy * 2.2, rng, 1500)
    uv = interp(M['UV'], T, wt); c = tex(A, uv); k = c[:, 3] > .5
    T, wt, c = T[k], wt[k], c[k]
    P = interp(M['P'], T, wt); col = c[:, :3] * interp(M['C'], T, wt); v = (vis[T] * wt).sum(1)
    if shade is not None:
        N = interp(M['N'], T, wt); col = col * (.35 + .9 * np.clip(N @ nrm(shade), 0, 1))[:, None] * (.15 + .85 * v)[:, None]
    px = ((P @ right - box[0]) * sx).astype(int); py = ((box[3] - P @ up) * sy).astype(int)
    ok = (px >= 0) & (px < w) & (py >= 0) & (py < h)
    idx = (py * w + px)[ok]; z = (P @ fwd)[ok]
    o = np.argsort(-z); img = np.zeros((w * h, 5), np.float32)
    img[idx[o]] = np.column_stack([col[ok], v[ok], np.ones(ok.sum())])[o]
    return img.reshape(h, w, 5), box


def main(src, kit, lay, out, preview=None):
    P = Photos(src, kit); T = textures(P); A = Atlas()
    # Whole layers that repeat, for the ground and the bodies under the plants.
    A.layers = []
    for k, s in (('mulch', 't_soil'), ('core', 't_leaf'), ('top', 't_top'), ('rcore', 't_leaf'), ('gcore', 't_top')):
        c, a = P.kit(s)
        if k == 'mulch':
            # Calm the bright flecks of the soil.
            mean = c.reshape(-1, 3).mean(0); c = (mean + (np.minimum(c, mean * 1.8) - mean) * .6) * .8
        if k == 'rcore': c = hue(c, a, BURG, .036, .08, 1.1)
        if k == 'gcore': c = hue(c, a, (.85, 1, .3), .078, .3)
        A.layers.append(np.dstack([c, np.ones_like(a)]).astype(np.float32))
        A.cells[k] = dict(layer=len(A.layers) - 1, rect=[0, 1, 1, 0], aspect=2, piv=0, fill=1., solid=True)
    A.new()
    for k in sorted(T, key=lambda k: -T[k][1].shape[0]): A.add(k, *T[k])
    tex_layers = np.array(A.layers)
    rng = np.random.default_rng(1)
    meshes, man, prev = [], {}, []
    blob = bytearray()

    def put(a):
        while len(blob) % 4: blob.append(0)
        o = len(blob); blob.extend(a.tobytes()); return o

    def store(M, vis):
        n = len(M['P']); assert n < 65535
        rec = np.zeros(n, dtype=[('p', '<i2', 3), ('l', 'u1'), ('pad', 'u1'), ('n', 'i1', 4), ('uv', '<u2', 2), ('c', 'u1', 4)])
        rec['p'] = np.round(M['P'] * 4096); rec['l'] = M['UV'][:, 2]
        rec['n'][:, :3] = np.round(M['N'] * 127); rec['uv'] = np.round(M['UV'][:, :2] * 65535)
        rec['c'][:, :3] = np.round(np.clip(M['C'] / 2, 0, 1) * 255); rec['c'][:, 3] = np.round(np.clip(vis, 0, 1) * 255)
        return [put(rec), n, put(M['I'].astype('<u2')), len(M['I'])]

    imps = []
    only = os.environ.get('ONLY')
    for fam, (L, D, H, vs, _) in FAM.items():
        if only and fam not in only.split(','): continue
        man[fam] = dict(size=[L, D, H], v=[])
        for v in range(vs):
            M0 = compose(A, fam, v, 0); v0 = occlude(M0, tex_layers, L, D, rng)
            lo, hi = np.percentile(v0, [5, 95]); f = lambda q: np.clip((q - lo) / max(hi - lo, 1e-3), 0, 1)
            # Each plant darkens toward its foot, and the group shades whatever sits inside it.
            mixv = lambda M, q: np.clip(M['G'] * (.45 + .75 * f(q)), 0, 1)
            M1 = compose(A, fam, v, 1); v1 = mixv(M1, occlude(M1, tex_layers, L, D, rng) * .8); v0 = mixv(M0, v0)
            e = dict(lods=[store(M0, v0), store(M1, v1)], top=float(np.percentile(M0['P'][:, 1], 98)))
            # Two views for the distance: from the front and from the end, both a little from above.
            for name, az in (('f', 0), ('s', math.pi / 2)):
                el = .15; right = np.array([math.cos(az), 0, math.sin(az)]); up = np.array([-math.sin(az) * math.sin(el), math.cos(el), math.cos(az) * math.sin(el)])
                X, Y = M0['P'] @ right, M0['P'] @ up
                box = (np.percentile(X, .5), np.percentile(Y, .5), np.percentile(X, 99.5), np.percentile(Y, 99.7))
                bw, bh = box[2] - box[0], box[3] - box[1]; sc = min(200 / bw, 120 / bh) if name == 'f' else min(130 / bw, 120 / bh)
                sz = (max(16, int(bw * sc)), max(16, int(bh * sc)))
                img, _ = render(M0, tex_layers, v0, right, up, (sz[0] * 2, sz[1] * 2), rng, box)
                img = img.reshape(sz[1], 2, sz[0], 2, 5).sum((1, 3))
                a = img[..., 4]; c = img[..., :3] / np.maximum(a, 1)[..., None]; vv = img[..., 3] / np.maximum(a, 1)
                # Occlusion goes into the colour of the distant card.
                c = c * (.45 + .75 * vv)[..., None]
                key = f'i_{fam}{v}{name}'; imps.append((key, c, np.clip(a / 4 * 1.5, 0, 1)))
                e[name] = dict(cell=key, box=[float(q) for q in box], vis=float(vv[a > 0].mean()))
            man[fam]['v'].append(e)
            print(fam, v, len(M0['I']) // 3, len(M1['I']) // 3, f"top {e['top']:.2f}", flush=True)
            if preview and v == 0:
                az, el = .6, .2; right = np.array([math.cos(az), 0, math.sin(az)]); up = np.array([-math.sin(az) * math.sin(el), math.cos(el), math.cos(az) * math.sin(el)])
                cx, cy = 0, H * .5; s_ = max(2.0, H * 1.1)
                img, _ = render(M0, tex_layers, v0, right, up, (400, 260), rng, (-s_, cy - s_ * .65, s_, cy + s_ * .65), shade=[-.4, .8, -.5])
                bg = np.where(img[..., 4:] > 0, img[..., :3] * 2.2, .12)
                prev.append(Image.fromarray((srgb(bg) * 255).astype(np.uint8)))
    A.new()
    for k, c, a in sorted(imps, key=lambda q: -q[2].shape[0]): A.add(k, c, a)
    arr = np.concatenate(A.layers)
    with tempfile.TemporaryDirectory() as tmp:
        Image.fromarray((srgb(arr[..., :3]) * 255 + .5).astype(np.uint8)).save(f'{tmp}/color.webp', quality=85, method=4)
        Image.fromarray((arr[..., 3] * 255 + .5).astype(np.uint8)).save(f'{tmp}/mask.webp', quality=85, method=4)
        cells = {k: dict(layer=c['layer'], rect=c['rect'], aspect=c['aspect'], body=1, fill=c['fill']) for k, c in A.cells.items()}
        json.dump(dict(size=[LW, LH], layers=len(A.layers), cells=cells, clumps=man), open(f'{tmp}/kit.json', 'w'))
        open(f'{tmp}/clumps.bin', 'wb').write(blob)
        for f in os.listdir(lay):
            if f.endswith('.json'): open(f'{tmp}/{f}', 'wb').write(open(f'{lay}/{f}', 'rb').read())
        os.makedirs(out, exist_ok=True)
        subprocess.run(['node', 'scripts/assets/pack.mjs', 'create', tmp, f'{os.path.abspath(out)}/verges.pack.bin', '--mount=none', '--mode=whole', '--max-mb=32'], check=True)
    print(len(A.layers), 'layers', len(blob) / 1e6, 'MB geometry')
    if preview:
        S_ = Image.new('RGB', (1600, 260 * math.ceil(len(prev) / 4)))
        for i, p in enumerate(prev):
            ImageDraw.Draw(p).text((4, 4), list(man)[i], fill='white'); S_.paste(p, (i % 4 * 400, i // 4 * 260))
        S_.save(preview, quality=90)


if __name__ == '__main__':
    main(*sys.argv[1:])