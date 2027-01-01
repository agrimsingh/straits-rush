"""Composes large mixed planting clumps offline, bakes their occlusion and packs them for the dense beds.

python3 clumps.py PLANTS_DIR KIT_DIR OUT_DIR [preview.jpg]
Run from the repository root. PLANTS_DIR holds the generated plant photographs (atlas.json and plants.webp of the
photo-verge trial). KIT_DIR holds the dense hedge kit, extracted with `node scripts/assets/pack.mjs extract`.
Writes OUT_DIR/clumps.pack.bin: kit.json, color.webp, mask.webp and clumps.bin.

A clump lies with x along the bed, y up and z running from the path (front, -z) into the bed.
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


LIME = (1.15, 1.06, .78)


def textures(P):
    T = {}
    def plant(k, src, h=300, lum=.075, tint=(1, 1, 1), cut=0, kit=False):
        c, a = P.kit(src) if kit else P.get(src)
        if cut:
            # Drop bare canes, keeping a ragged lower edge.
            H, W = a.shape; v, u = np.mgrid[0:H, 0:W]; x = u / W * 2 - 1
            lim = (1 - cut) - .12 * x ** 2 + .04 * nz((H, W), 10, 3)
            a = a * np.clip((lim - v / H) / .03, 0, 1)
        c, a = fit(*trim(c, a), h, 480)
        T[k] = (keepcol(c, a, lum, tint), a, 0)
    def pieces(k, src, n=2, h=200, lum=.075, tint=(1, 1, 1), span=.55, kit=False, **kw):
        c, a = P.kit(src) if kit else P.get(src)
        for i in range(n):
            x0 = i * (1 - span) / max(1, n - 1)
            cc, aa = fit(*patch(c, a, x0, x0 + span, i + len(k), **kw), h, 480)
            T[f'{k}{i}'] = (keepcol(cc, aa, lum, tint), aa, 0)
    plant('pandan', 'b_pandan', 260); plant('galangal', 'b_galangal', 280, .07); plant('broad', 'b_broad', 200)
    plant('loose', 'b_loose', 300); plant('mound', 'b_mound', 220); plant('moundg', 'b_lime', 220, .1)
    plant('ladyc', 'b_lady', 340, .08, cut=.28); plant('ladyc2', 'b_palm2', 320, .078, cut=.36); plant('canec', 'b_cane', 320, .08, cut=.4)
    plant('cycad', 'b_cycad', 380, .085); plant('fern', 'b_fern', 280);
    plant('lily', 'b_strap', 240); plant('bronze', 'b_bronze', 240, .04, (.9, .8, .8))
    plant('heart', 'b_heart', 220, .085)
    plant('tuft', 'b_tuft', 200, .085, kit=True); plant('wine', 'b_wine', 200, .036, kit=True); plant('plum', 'b_plum', 200, .036, kit=True)
    plant('nest', 'b_lime', 200, .095, kit=True); plant('gold', 'b_gold', 200, kit=True); plant('white', 'b_bloom', 200, kit=True)
    plant('songb', 'b_loose', 260, .1, LIME)
    pieces('song', 's_lush', 3, 240, .085, (1.1, 1.04, .85), span=.5, bottom=.05, power=3.0)
    pieces('songt', 's_lush', 3, 220, .092, (1.12, 1.05, .82), span=.28, bottom=.3, power=2.0)
    plant('songl', 'b_loose', 300, .09, (1.15, 1.06, .8))
    # Sprays of a few fans each, so stacked lady palms keep their true leaf size.
    pieces('fan', 'b_lady', 3, 240, .078, (.95, 1, 1.05), span=.5, bottom=.3, power=2.2)
    pieces('fanb', 'b_palm2', 2, 240, .075, (.95, 1, 1.05), span=.6, bottom=.38, power=2.2)
    pieces('wall', 's_mass', 2, 260, .07, span=.6, power=4)
    pieces('deep', 's_loose', 2, 260, .072, span=.6, power=4)
    pieces('lirio', 's_liriope', 2, 170, .085, (1.08, 1.03, .9), span=.4)
    pieces('strap', 's_strap', 2, 190, .08, span=.45)
    pieces('pan', 's_pandan', 2, 190, .08, (1.08, 1.03, .9), span=.45)
    pieces('edge', 's_edge', 2, 150, .1, span=.45)
    pieces('leafy', 's_leafy', 2, 180, .075, span=.5)
    pieces('ferns', 's_fern', 2, 220, .075, span=.6, kit=True)
    pieces('lush', 's_lush', 2, 220, .085, span=.55)
    pieces('ginger', 's_ginger', 2, 220, .068, span=.55)
    pieces('fine', 's_fine', 2, 170, .1, span=.5)
    pieces('silver', 's_liriope', 1, 170, .11, (.95, .95, 1.6), span=.45)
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


def skirt(m, L, D, h, ks, n=3, z=-.38):
    w = h * m.A.cells[ks[0]]['aspect']
    n = max(n, math.ceil(L / (w * (.6 if not m.lod else .85))))
    for x in along(m, L, n): row(m, pick(m, ks), x, z * D + m.u(-.12, .12), h * m.u(.85, 1.15), wide=1.2 if m.lod else 1)


def scatter(m, L, z0, z1, h, ks, per=1.6, wide=1.15, warm=0):
    n = int(L * (z1 - z0) * per * (.45 if m.lod else 1)) + 1
    for i in range(n):
        x = ((i + m.r.random()) / n - .5) * L
        plant(m, pick(m, ks), x, m.u(z0, z1), h * m.u(.85, 1.15) * (1.1 if m.lod else 1), 0, wide * (1.2 if m.lod else 1), tint(m, 1, warm), 2)


# Palms whose canes would stand bare keep only their heads, set into the foliage below.
HEADS = {'lady': ('ladyc', .28), 'lady2': ('ladyc2', .36), 'cane': ('canec', .4)}


def lead(m, k, x, z, h, **kw):
    if k in HEADS:
        k, cut = HEADS[k]; plant(m, k, x, z, h * (1 - cut), h * cut, **kw)
    else: plant(m, k, x, z, h, **kw)


def group(m, k, x, z, h, n=3, spread=.6, **kw):
    """A lead plant with smaller companions of its kind."""
    lead(m, k, x, z, h, **kw)
    for i in range(n - 1):
        s = 1 if i % 2 == 0 else -1
        lead(m, k, x + s * spread * (1 + i // 2 * .8) * m.u(.8, 1.2), z + m.u(-.3, .1), h * m.u(.68, .85), **kw)


# ---------------- compositions ----------------
def body(m, L, D, H, ks, k=.8, z=.1, tiers=2):
    """A closed, darker body of foliage behind the signature plants."""
    core(m, 'core', L * 1.1, D * .7, H * .45, .55, z * D)
    for t in range(tiers):
        h = H * .62; y = t * H * .4
        for x in along(m, L, 2, .2): row(m, pick(m, ks), x, z * D + t * .2, h * m.u(.9, 1.1), y, tint(m, k), .5, True, 1.1, (.2 + .3 * t, .7 + .3 * t))


def song(m, L, D, H, v):
    """A tall, loose mass of song of India: uneven columns with bright yellow-green heads over darker shrubs."""
    body(m, L, D, H * .62, ['deep0', 'deep1', 'wall0'], .8, .2)
    cols = [[(-.36, .72), (-.12, 1.12), (.16, .82), (.38, 1.0)], [(-.34, 1.1), (-.06, .7), (.2, 1.02), (.4, .78)], [(-.3, .9), (0, 1.15), (.3, .75)]][v]
    tops = ['songt0', 'songt1', 'songt2']
    for n, (lx, k) in enumerate(cols):
        top = H * k; tiers = 3 if not m.lod else 2; z0 = m.u(-.3, .1) * D; lean = m.u(-.25, .25)
        bright = m.u(.7, 1.15)
        for t in range(tiers):
            f = t / (tiers - 1); h = top / tiers * 1.6; y = f * (top - h)
            x = lx * L + lean * f + m.u(-.1, .1)
            if t == tiers - 1:
                plant(m, 'songl', x, z0, h * 1.05, y, .8, tint(m, bright * 1.05, .06), 3, g=(.5, 1.))
                plant(m, pick(m, tops), x + m.u(-.15, .15), z0 - .3, h * .75, y + h * .2, 1.0, tint(m, bright * 1.1, .08), 2, g=(.6, 1.))
            else:
                plant(m, pick(m, ['song0', 'song1', 'song2', 'deep0']), x, z0, h, y, .8 - .15 * f, tint(m, bright * (.6 + .4 * f), .04 * f), 3, g=(.15 + .4 * f, .55 + .35 * f))
                if not m.lod and t: plant(m, pick(m, tops), x + m.u(-.3, .3), z0 - .45, h * .65, y + h * .3, 1.0, tint(m, bright, .08), 2, g=(.55, 1.))
    scatter(m, L, -D * .5, -D * .2, 1.1, ['pandan', 'fern', 'pandan', 'fern'], 3)
    # A different species in front of each clump breaks the run of one shrub.
    plant(m, ['galangal', 'cycad', 'fan0'][v], (.25, -.3, .1)[v] * L, -D * .4, (1.5, 1.3, 1.1)[v], (0, 0, .4)[v], 1, tint(m, .9), 3, g=(.3, .9))
    skirt(m, L, D, 1.2, ['lush0', 'lush1'], 2, -.3)
    skirt(m, L, D, .65, ['strap0', 'strap1', 'pan0'], 3, -.5)


def ladies(m, L, D, H, v):
    """A dense mass of lady palms at true leaf size, with an uneven top and other species set into it."""
    body(m, L, D, H * .85, ['deep0', 'wall1'], .75, .2)
    fans = ['fan0', 'fan1', 'fan2', 'fanb0', 'fan1', 'fanb1', 'fan2']
    # Height of the mass along the clump.
    prof = [[.8, 1.15, 1.05, .85], [1.0, .85, .95, 1.2], [.9, 1.0, 1.2, .95], [1.15, 1.0, .8, 1.0]][v]
    n = 4 if not m.lod else 3
    for i, x in enumerate(along(m, L, n, .2)):
        top = H * prof[round(i * 3 / (n - 1))] * m.u(.95, 1.05); bright = m.u(.8, 1.1); z0 = m.u(-.1, .15) * D
        tiers = 3 if not m.lod else 2
        for t in range(tiers):
            f = t / (tiers - 1); h = (.95 if not m.lod else 1.25) * m.u(.9, 1.1)
            y = f * max(0, top - h)
            plant(m, pick(m, fans), x + m.u(-.2, .2), z0 - .25 * (1 - f) + m.u(-.15, .15), h, y, 1.2, tint(m, bright * (.8 + .35 * f)), 2, g=(.2 + .4 * f, .65 + .35 * f), turn=.7)
        if not m.lod:
            plant(m, pick(m, fans), x + m.u(-.3, .3), z0 - .55, .8, top * m.u(.15, .4), 1.15, tint(m, bright * 1.05), 2, g=(.35, .95), turn=.9)
    other = [('galangal', .3, .85), ('cycad', -.1, .7), ('fern', -.3, .6), ('galangal', .15, .8)][v]
    plant(m, other[0], other[1] * L, -D * .38, H * other[2], 0, 1.05, tint(m, .9), 3, g=(.2, .9))
    scatter(m, L, -D * .5, -D * .25, H * .36, ['fern', 'fern', 'pandan', 'broad'], 2.4)
    skirt(m, L, D, H * .28, ['ferns0', 'strap1'], 3, -.48)


def cycads(m, L, D, H, v):
    """Cycads rising clear of low bromeliads and ferns."""
    core(m, 'core', L, D * .45, .35, .6, D * .28)
    skirt(m, L, D, .9, ['ferns0', 'ferns1', 'leafy0'], 2, .4)
    scatter(m, L, D * .15, D * .5, .8, ['fern', 'fern', 'broad'], 1.8)
    lay = [[(-.18, 0, 1.1), (.34, .25, .8)], [(.12, .05, 1.15), (-.36, .3, .7)], [(-.3, .2, .85), (.2, -.02, 1.05)]][v]
    for x, z, k in lay: plant(m, 'cycad', x * L, z * D, H * k, 0, 1.05, tint(m, 1.2), 3, .03, g=(.55, 1.), turn=.9)
    for g in range(2):
        cx = (g - .5) * L * .5
        for i in range(4 if not m.lod else 2): plant(m, 'nest', cx + m.u(-.4, .4), -D * m.u(.3, .48), m.u(.3, .42), 0, 1.4, tint(m, 1.05, .15), 2)


def screen(m, L, D, H, v):
    """A tall backdrop of palms and leafy shrubs that closes the view behind lower planting."""
    body(m, L, D, H * .6, ['wall0', 'wall1', 'deep1'], .85, .1)
    for x in along(m, L, 3): plant(m, pick(m, ['loose', 'galangal', 'fern']), x, -D * .2, H * m.u(.4, .55), 0, 1.1, tint(m, .9), 2)
    ks = [('cane', 'lady2', 'cycad'), ('lady', 'cane', 'lady2'), ('cycad', 'cane', 'lady')][v]
    for i, x in enumerate(along(m, L, 3, .25)):
        k = ks[i]; h = H * m.u(.85, 1.15)
        if k == 'cycad': plant(m, k, x, 0, h * .7, h * .2, 1.05, tint(m, 1.1), g=(.5, 1.))
        else: lead(m, k, x, m.u(-.1, .3) * D, h * 1.1, g=(.4, 1.))


def broms(m, L, D, H, v):
    for g in range(3):
        cx = (g - 1) * L * .33 + m.u(-.2, .2); cz = m.u(-.2, .2) * D
        blade = (g + v) % 3 == 2; warm = (.1, .3, .2)[(g + v) % 3]
        for i in range(6 if not m.lod else 2):
            a = i * 2.4; r = .25 * math.sqrt(i)
            if blade: plant(m, 'galangal', cx + math.cos(a) * r, cz + math.sin(a) * r * .7, H * 1.4, 0, .7, tint(m, 1.05, .08), 2)
            else: plant(m, 'nest', cx + math.cos(a) * r * 1.5, cz + math.sin(a) * r, H * m.u(.7, 1.0), 0, 1.45, tint(m, 1.1, warm), 2)


def carpet(m, L, D, H, v, ks=('lirio0', 'pan0', 'lirio1', 'pan1'), t=('pandan', 'pandan', 'tuft'), warm=.06):
    core(m, 'cover', L * 1.15, D, H * .6, .9)
    for j in range(4 if not m.lod else 3):
        skirt(m, L, D, H * (.95 + .1 * j), list(ks), 3, -.42 + (.28 if not m.lod else .4) * j)
    scatter(m, L, -D * .45, D * .45, H * 1.05, list(t), 2.6, 1.5, warm)


def band(m, L, D, H, v):
    core(m, 'cover', L * 1.15, D, H * .5, .8)
    skirt(m, L, D, H, ['pan0', 'strap1', 'pan1', 'strap0'], 3, -.25)
    skirt(m, L, D, H * 1.2, ['pan1', 'pan0', 'strap0'], 3, .25)
    scatter(m, L, -D * .35, D * .35, H * 1.2, ['pandan', 'pandan', 'lily', 'tuft'], 4, 1.25, .05)


def bed(front, mid, back, lead, fill='core', acc=None, hk=(.5, .85, 1.1, 1.4)):
    """A layered group: low skirt, a drift of one middle species, a back row and one lead group."""
    def f(m, L, D, H, v):
        core(m, fill, L * 1.1, D * .9, H * .45, .7)
        skirt(m, L, D, H * hk[0], front, 3, -.42)
        a = mid[v % len(mid)]; b = mid[(v + 1) % len(mid)]
        skirt(m, L, D, H * hk[1] * .85, [a[0]], 2, -.12)
        scatter(m, L, -D * .45, -D * .2, H * hk[0] * 1.2, [a[1]], 3, 1.3)
        skirt(m, L, D, H * hk[1], [a[0], b[0]], 2, .1)
        scatter(m, L, -D * .25, D * .15, H * hk[1], [a[1], a[1], a[1], b[1]], 3.2)
        c = back[v % len(back)]
        skirt(m, L, D, H * hk[2] * .9, [c[0]], 2, .35)
        scatter(m, L, D * .1, D * .45, H * hk[2], [c[1]], 2.4)
        if lead:
            k, s = lead[v % len(lead)]
            group(m, k, (-.25, .2, 0)[v % 3] * L, D * .15, H * hk[3] * s, 2 if s < 1.2 else 1, .7, g=(.35, 1.))
        if acc: group(m, acc, (.3, -.3, .35)[v % 3] * L, -D * .1, H * 1.0, 2, .4)
    return f


def mounds(m, L, D, H, v):
    core(m, 'cover', L * 1.1, D, H * .25, .8)
    skirt(m, L, D, H * .4, ['leafy0', 'lirio1'], 3, -.4)
    scatter(m, L, -D * .45, D * .45, H * .42, ['tuft', 'pandan', 'broad'], 2, 1.4)
    plant(m, 'moundg' if v % 2 else 'mound', -.2 * L, 0, H * 1.05, 0, 1, None, 4)
    plant(m, 'mound' if v % 2 else 'moundg', .28 * L, D * .2, H * .8, 0, 1, None, 4)
    if v == 2: plant(m, 'cycad', .3 * L, -D * .1, H * 1.5, 0, 1, None, 3)


def tufts(m, L, D, H, v):
    for x in along(m, L, 4): plant(m, pick(m, ['tuft', 'pandan']), x, m.u(-.2, .2) * D, H * m.u(1, 1.3), 0, 1.3)


F0, F1, L0, L1 = ('ferns0', 'fern'), ('ferns1', 'fern'), ('leafy0', 'loose'), ('leafy1', 'broad')
G0, G1, U0, U1 = ('ginger0', 'galangal'), ('ginger1', 'heart'), ('lush0', 'pandan'), ('lush1', 'broad')
S0, S1, P0 = ('strap0', 'pandan'), ('strap1', 'lily'), ('pan0', 'pandan')
E0 = ('fine0', 'songb')

# family: (length, depth, height, variants, builder)
FAM = {
    'lily': (3.2, 2.2, .6, 3, bed(['lirio0', 'lirio1'], [S1, P0, S0], [S0, P0], None, 'cover', 'bronze')),
    'crinum': (3.2, 2.0, .55, 2, lambda m, L, D, H, v: carpet(m, L, D, H, v, ('strap0', 'pan1', 'strap1'), ('pandan', 'lily', 'tuft'))),
    'band': (3.2, 1.2, .55, 2, band),
    'carpet': (3.2, 2.2, .48, 3, carpet),
    'silver': (3.2, 2.2, .65, 2, bed(['silver0'], [L0, L1], [L1, L0], None)),
    'fern': (3.2, 2.4, .75, 3, bed(['ferns0', 'leafy0'], [F0, F1, L1], [F1, L0, U1], [('fern', 1), ('heart', .9), ('loose', 1)])),
    'under': (3.2, 2.4, .8, 3, bed(['ferns0', 'ferns1'], [F0, F1, ('ferns0', 'broad')], [F1, L1, F0], [('broad', 1), ('fern', 1.1), ('lady', 1.1)], acc='wine')),
    'gold': (3.2, 2.4, .7, 3, bed(['edge0', 'edge1', 'fine0'], [F0, F1, E0], [F1, U0, L0], [('fern', 1), ('pandan', 1), ('galangal', 1)])),
    'lush': (3.2, 2.4, .9, 3, bed(['edge0', 'edge1'], [U0, G1, S0], [G0, U1, L0], [('lady', 1.15), ('cane', 1.3), ('cycad', 1.1)], acc='bronze')),
    'back': (3.2, 2.4, 1.1, 3, bed(['ferns1', 'lush0'], [U1, G0, F0], [G1, U0, L0], [('cane', 1.25), ('lady2', 1.2), ('galangal', 1.1)], hk=(.6, .9, 1.1, 1.35))),
    'palms': (3.2, 2.4, 1.3, 3, bed(['ferns0', 'strap0'], [F0, U0, F1], [F1, G0, U1], [('lady', 1.5), ('cane', 1.7), ('cycad', 1.3)], hk=(.4, .6, .75, 1.2))),
    'shrub': (3.2, 2.2, .7, 2, bed(['leafy0', 'leafy1'], [L0, E0], [L1, L0], None)),
    'drac': (3.2, 2.2, 2.5, 3, song),
    'lady': (3.2, 2.0, 1.7, 4, ladies),
    'cycads': (3.4, 2.4, 1.7, 3, cycads),
    'screen': (3.4, 2.4, 2.8, 3, screen),
    'reed': (3.2, 2.2, 1.2, 2, bed(['pan0', 'pan1'], [P0, ('pan1', 'pandan')], [('pan1', 'pandan'), P0], [('pandan', 1.1)], 'cover')),
    'brom': (3.2, 1.8, .45, 3, broms),
    'flower': (3.2, 2.2, .65, 2, bed(['edge0', 'leafy0'], [('leafy0', 'gold'), ('fine1', 'gold')], [L0, ('leafy1', 'gold')], None)),
    'blossom': (3.2, 2.2, .6, 2, bed(['lirio0'], [('leafy0', 'white'), ('leafy1', 'white')], [L0, ('leafy0', 'white')], None, acc='plum')),
    'mound': (3.2, 2.2, .8, 3, mounds),
    'tufts': (3.0, 1.4, .5, 2, tufts),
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


def main(src, kit, out, preview=None):
    P = Photos(src, kit); T = textures(P); A = Atlas()
    # Whole layers that repeat, for the ground and the bodies under the plants.
    A.layers = []
    for k, s in (('mulch', 't_soil'), ('cover', 't_cover'), ('core', 't_leaf')):
        c, a = P.kit(s)
        if k == 'mulch':
            # Calm the bright flecks of the soil.
            mean = c.reshape(-1, 3).mean(0); c = (mean + (np.minimum(c, mean * 1.8) - mean) * .6) * .8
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
                el = .3; right = np.array([math.cos(az), 0, math.sin(az)]); up = np.array([-math.sin(az) * math.sin(el), math.cos(el), math.cos(az) * math.sin(el)])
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
                az, el = .5, .35; right = np.array([math.cos(az), 0, math.sin(az)]); up = np.array([-math.sin(az) * math.sin(el), math.cos(el), math.cos(az) * math.sin(el)])
                cx, cy = 0, H * .5; s_ = max(1.7, H * 1.1)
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
        os.makedirs(out, exist_ok=True)
        subprocess.run(['node', 'scripts/assets/pack.mjs', 'create', tmp, f'{os.path.abspath(out)}/clumps.pack.bin', '--mount=none', '--mode=whole', '--max-mb=32'], check=True)
    print(len(A.layers), 'layers', len(blob) / 1e6, 'MB geometry')
    if preview:
        S_ = Image.new('RGB', (1600, 260 * math.ceil(len(prev) / 4)))
        for i, p in enumerate(prev):
            ImageDraw.Draw(p).text((4, 4), list(man)[i], fill='white'); S_.paste(p, (i % 4 * 400, i // 4 * 260))
        S_.save(preview, quality=90)


if __name__ == '__main__':
    main(*sys.argv[1:])
