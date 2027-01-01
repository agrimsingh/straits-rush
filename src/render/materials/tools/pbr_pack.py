#!/usr/bin/env python3
"""Build the shared scanned-PBR texture array from CC0 Poly Haven and ambientCG scans.

  python3 pbr_pack.py --out public/__cursor/assets/render/pbr --cache /tmp/pbr-cache

Needs pillow, numpy and basisu.
  albedo-lo.ktx2, albedo-hi-*.ktx2  sRGB albedo per scan (512 chain, then the 1024 level), followed by the
                                    decal atlas: 2 x 2 cells per layer holding coverage, tone and relief
  data.ktx2                         per scan: normal x, normal y, roughness, height; last layer: macro masks
Writes ../pbr/table.ts. --hero DIR also exports the hero buildings manifest.
"""
import argparse, glob, io, json, os, shutil, subprocess, sys, zipfile, zlib, concurrent.futures as cf
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pack as P
import synth as S

N = 1024
HERE = os.path.dirname(os.path.abspath(__file__))
CACHE = '/tmp/pbr-cache'
USED = []


def is_acg(src):
    return src[0].isupper()


def fetch(src):
    if not is_acg(src):
        return P.fetch(src, os.path.join(CACHE, 'ph'))
    d = os.path.join(CACHE, 'acg', src)
    if not glob.glob(d + '/*_Color.jpg'):
        os.makedirs(d, exist_ok=True)
        z = zipfile.ZipFile(io.BytesIO(P.get(f'https://ambientcg.com/get?file={src}_1K-JPG.zip')))
        for n in z.namelist():
            if n.endswith('.jpg'):
                z.extract(n, d)
    names = {'Diffuse': 'Color', 'nor_gl': 'NormalGL', 'Rough': 'Roughness', 'AO': 'AmbientOcclusion', 'Displacement': 'Displacement', 'Opacity': 'Opacity'}
    out = {}
    for k, v in names.items():
        g = glob.glob(f'{d}/*_{v}.jpg')
        if g:
            out[k] = g[0]
    return out


def use(src):
    if src not in USED:
        USED.append(src)
    return fetch(src)


def scan(src, res=N):
    f = use(src)
    c = P.lin(P.load(f['Diffuse'], res))
    n = P.load(f['nor_gl'], res)[..., :2] * 2 - 1
    r = P.load(f['Rough'], res, 'L')
    h = P.load(f['Displacement'], res, 'L') if 'Displacement' in f else P.lum(c)
    ao = P.load(f['AO'], res, 'L') if 'AO' in f else np.ones_like(h)
    return c, n, r, h, ao


def tile(a, k):
    if k == 1:
        return a
    s = N // k
    return np.tile(S.resize(a, s, s), (k, k) + ((1,) if a.ndim == 3 else ()))


class Maps:
    def __init__(self, col, n, r, h, ao):
        self.col, self.n, self.r, self.h, self.ao = col, n, r, h, ao


def organic(src, target, con, rough, rstd=.05, nrm=1., sat=.5, flat=.6, ao=.5, rep=1, soft=2.6, turn=False):
    """Continuous scan. `con` is the standard deviation of log luminance."""
    c, n, r, h, occ = (tile(a, rep) for a in scan(src))
    if turn:
        c, r, h, occ = map(S.rot90, (c, r, h, occ)); n = S.rot90n(n)
    L = P.lum(c) + 1e-4
    lg = np.log(L)
    lg = lg - P.blur(lg, .12) * flat
    t = S.soften(P.norm_map(lg), soft)
    ch = c / L[..., None]
    ch = ch / ch.reshape(-1, 3).mean(0)
    ch = 1 + (np.clip(ch, .4, 2.2) - 1) * sat
    hn = P.norm_map(S.highpass(P.norm_map(h), .05))
    cav = 1 - (1 - np.minimum(occ, 1 - np.clip(-hn - .3, 0, 3) * .1)) * ao
    col = P.hexc(target) * np.exp(t * con)[..., None] * ch
    rr = rough + S.soften(P.norm_map(S.highpass(P.norm_map(r), .1)), 2.5) * rstd
    return Maps(P.calibrate(col, P.hexc(target)), n * nrm, rr, .5 + S.soften(hn, 2.4) * .2, cav)


class Grain:
    def __init__(self, src, hp=.15, rep=1, turn=False):
        c, n, r, h, _ = (tile(a, rep) for a in scan(src))
        L = P.lum(c) + 1e-4
        self.t = P.norm_map(S.highpass(np.log(L), hp))
        self.ch = P.norm_map(S.highpass((c[..., 0] - c[..., 2]) / L, hp))
        self.n, self.h = n, P.norm_map(S.highpass(P.norm_map(h), hp))
        self.r = P.norm_map(S.highpass(P.norm_map(r), hp))
        if turn:
            self.t, self.ch, self.h, self.r = map(S.rot90, (self.t, self.ch, self.h, self.r))
            self.n = S.rot90n(self.n)


def laid(rng, g, lat, target, joint, con, var, rough, jw=1.6, bevel=3., depth=1.8, nrm=1., zoom=1., warm=.012,
         chroma=.02, rstd=.04, jr=.12, edge=0., tilt=0., extra=None, occ=.35):
    cols, rows, bond = lat
    L = S.Layout(N, cols, rows, bond)
    L.ch = np.zeros((N, N), np.float32)
    L.rr = np.zeros((N, N), np.float32)
    L.tl = np.zeros((N, N, 2), np.float32)

    def make(k, W, H):
        w, h = max(4, int(W * zoom)), max(4, int(H * zoom))
        y, x = rng.integers(0, N, 2)
        f = lambda a: S.resize(S.crop(a, y, x, h, w), W, H)
        t = f(g.t)
        return dict(t=S.soften(t - .5 * t.mean(), 2.6) * con, n=f(g.n) * nrm, h=S.soften(f(g.h), 2), ch=f(g.ch), rr=f(g.r),
                    tint=S.tinted(rng, var, warm), var=rng.standard_normal(), tl=rng.standard_normal(2) * tilt)
    L.fill(make)
    d = L.d + (P.noise(N, 70, 70, 21) * edge if edge else 0)
    face = np.clip((d - jw) / bevel, 0, 1)
    face = face * face * (3 - 2 * face)
    core = np.clip((d - jw) / 1.2 + .5, 0, 1)
    w = L.ch * chroma
    body = L.tint * np.exp(L.t)[..., None] * np.stack([1 + w, np.ones_like(w), 1 - w], -1)
    body = body / body[core > .5].mean(0) * P.hexc(target)
    mort = P.hexc(joint) * np.maximum(1 + P.noise(N, 200, 200, 5) * .15, .2)[..., None]
    ao = 1 - occ * (1 - np.clip((d - jw * .5) / (bevel + 3), 0, 1))
    col = body * core[..., None] + mort * (1 - core[..., None])
    nrmap = P.h2n(face + L.h * .06 * face, depth)[..., :2] + (L.n + L.tl) * core[..., None]
    rr = rough + (1 - core) * jr + (L.var * .6 + L.rr) * rstd
    m = Maps(col, nrmap, rr, .15 + .6 * face + L.h * .05 * face, ao)
    if extra:
        extra(L, m)
    return m


def precast_extra(L, m):
    # Form-tie holes on each panel.
    px, py = L.fx * L.cw, L.fy * L.chh
    dist = np.hypot(np.abs(np.abs(px - L.cw / 2) - L.cw * .3), np.abs(np.abs(py - L.chh / 2) - L.chh * .28))
    hole = np.clip((7 - dist) / 2.5, 0, 1)
    m.col = m.col * (1 - .4 * hole)[..., None]
    m.n = m.n + P.h2n(-hole, 2.5)[..., :2]
    m.h = m.h - .4 * hole; m.ao = m.ao - .3 * hole


def from_synth(res, *srcs):
    for s in srcs: use(s)
    col, n, data, _ = res
    return Maps(col, n, data[..., 1], data[..., 2], data[..., 0])


def terracotta(rng):
    return from_synth(S.terracotta(os.path.join(CACHE, 'ph'), rng), 'seaside_rock')


def clay_tile(rng):
    # Scanned barrel tiles, turned so the courses run along u.
    return organic('clay_roof_tiles_02', '#a5603f', .22, .72, .07, 1.3, sat=.6, flat=.5, ao=1, turn=True)


def board(rng):
    return from_synth(S.concrete_board(os.path.join(CACHE, 'ph'), rng), 'wood_textured_concrete', 'concrete_wall_008')


def brick(rng):
    return from_synth(S.masonry(os.path.join(CACHE, 'ph'), rng, 'red_brick', 6, 20, 8, 24, .5, '#8f5a46', '#9c9488', 1.8, inner=1.6, spread=.7,
                                jw=2.1, bevel=3, depth=2.4, rough=.86, inner_rough=.08, edge_noise=.5, chroma=.5, grain=.05), 'red_brick')


def blend(a, b, k, target):
    k3 = k[..., None]
    mix = lambda x, y, w: x * (1 - w) + y * w
    return Maps(P.calibrate(mix(a.col, b.col, k3), P.hexc(target)), mix(a.n, b.n, k3), mix(a.r, b.r, k), mix(a.h, b.h, k), mix(a.ao, b.ao, k))


def grass(rng):
    a = organic('Grass007', '#56682f', .30, .88, .04, 1.0, sat=.8, flat=.5, ao=1)
    b = organic('leafy_grass', '#5a6832', .32, .88, .04, 1.0, sat=.7, flat=.7, ao=1)
    m = blend(a, b, np.clip(P.noise(N, 5, 5, 51) * .8 + .3, 0, 1) * .6, '#56682f')
    clump = P.noise(N, 12, 12, 52)
    m.col = P.calibrate(m.col * np.exp(clump * .1)[..., None], P.hexc('#56682f'))
    m.n = m.n + P.h2n(clump, 1.2)[..., :2]
    m.h = m.h + clump * .08
    return m


def soil(rng):
    a = organic('farm_soil', '#5c4634', .30, .93, .04, 1.3, sat=.8, ao=1)
    b = organic('wood_chips', '#5e4a36', .34, .93, .04, 1.2, sat=.7, ao=1)
    return blend(a, b, np.clip(P.noise(N, 6, 6, 71) + .2, 0, 1) * .6, '#5c4634')


def membrane(rng):
    m = organic('concrete_wall_009', '#9d9c98', .08, .78, .05, .6, sat=0)
    x = (np.mgrid[0:N, 0:N][1].astype(np.float32) + .5) / N
    d = np.abs((x * 4 + .5) % 1 - .5) * N / 4
    seam = np.exp(-(d / 3) ** 2)
    m.col = m.col * (1 - .15 * seam)[..., None]; m.h = m.h * .6 + .2 + seam * .25
    m.n = m.n + P.h2n(seam, 1.5)[..., :2]
    return m


def louvre(rng):
    g = organic('green_metal_rust', '#8a8d90', .04, .45, .05, .4, sat=0)
    v = 1 - (np.mgrid[0:N, 0:N][0].astype(np.float32) + .5) / N
    f = (v * 12) % 1
    gap = np.clip((f - .78) / .06, 0, 1)
    h = np.where(f < .8, 1 - f, 0).astype(np.float32)
    h = P.blur(h, .0015)
    shade = (.75 + .3 * (1 - f)) * (1 - .8 * gap)
    return Maps(g.col * shade[..., None], P.h2n(h, 30)[..., :2] * .8 + g.n, g.r + gap * .3, h, 1 - .7 * gap - .2 * f)


def perforated(rng):
    g = organic('green_metal_rust', '#9a9c9e', .04, .45, .05, .4, sat=0)
    y, x = (np.mgrid[0:N, 0:N].astype(np.float32) + .5) / N * 24
    row = np.floor(y)
    d = np.hypot((x + (row % 2) * .5) % 1 - .5, y % 1 - .5)
    hole = np.clip((.3 - d) / .04, 0, 1)
    return Maps(g.col * (1 - .9 * hole)[..., None], P.h2n(1 - hole, 1.5)[..., :2] + g.n, g.r + hole * .4, .8 - .7 * hole, 1 - .8 * hole)


O = lambda *a, **k: (lambda g: organic(*a, **k))
# mode: 0 rotate+offset, 1 offset only, 2 lattice, 3 lattice without vertical flips
# name, metres, mode, lattice, metal, macro, builder. Append only.
SCANS = [
    ('asphalt-race', 2.0, 0, None, 0, 1.0, O('asphalt_pit_lane', '#525252', .20, .84, .05, 1.2, sat=.2, flat=.8)),
    ('asphalt-city', 2.5, 0, None, 0, 1.0, O('asphalt_04', '#5c5b59', .22, .86, .05, 1.2, sat=.3, flat=.6)),
    ('asphalt-worn', 2.0, 0, None, 0, 1.0, O('worn_asphalt', '#66635e', .28, .88, .06, 1.3, sat=.35, flat=.6)),
    ('concrete-barrier', 2.4, 1, None, 0, 1.0, O('Concrete031', '#a6a299', .13, .86, .05, 1.3, sat=.4, flat=.75)),
    ('concrete-floor', 2.4, 0, None, 0, 1.0, O('Concrete044D', '#918d86', .13, .84, .06, 1.3, sat=.4, flat=.8)),
    ('concrete', 2.7, 1, None, 0, .8, O('concrete_wall_008', '#a3a09a', .08, .86, .05, 1.0, sat=.4, flat=.7)),
    ('concrete-white', 2.5, 0, None, 0, .6, O('plastered_wall_04', '#d3d1cb', .04, .78, .05, .8, sat=.2, flat=.8, ao=.3)),
    ('concrete-board', 1.8, 2, (1, 12, 0), 0, .8, board),
    ('precast', 4.8, 2, (2, 2, 0), 0, .8, lambda g: laid(g, Grain('Concrete046', .2), (2, 2, 0), '#aeaaa1', '#5a5752', .09, .035, .84, jw=1.8, bevel=4, depth=2.2, nrm=1.2, extra=precast_extra, tilt=.01)),
    ('grc-panel', 4.8, 2, (4, 2, 0), 0, .6, lambda g: laid(g, Grain('concrete_wall_008', .15), (4, 2, 0), '#cfccc5', '#6a6864', .05, .025, .72, jw=1.3, bevel=2.5, depth=1.8, nrm=.6, tilt=.012, warm=.005)),
    ('kerb', 1.6, 0, None, 0, .8, O('Concrete040', '#9a978f', .17, .78, .07, 1.4, sat=.4, flat=.7)),
    ('granite-grain', 1.0, 0, None, 0, .5, O('Granite002A', '#8f8e8b', .24, .62, .06, 1.0, sat=.4, flat=.9, ao=.2)),
    ('granite', 2.4, 2, (4, 8, .5), 0, .7, lambda g: laid(g, Grain('Granite002A', rep=2), (4, 8, .5), '#92908c', '#4f4d4a', .2, .05, .64, jw=1.6, bevel=3, depth=2.0, nrm=.8, tilt=.015)),
    ('granite-polished', 2.4, 2, (2, 4, 0), 0, .3, lambda g: laid(g, Grain('Granite005B', rep=2), (2, 4, 0), '#8a8582', '#3a3836', .22, .03, .14, jw=1.0, bevel=1.5, depth=.8, nrm=.05, rstd=.02, jr=.4, tilt=.004, occ=.15)),
    ('stone', 2.4, 2, (3, 6, .5), 0, .8, lambda g: laid(g, Grain('seaside_rock', .12), (3, 6, .5), '#bfb6a4', '#8f887a', .11, .05, .8, jw=1.8, bevel=5, depth=2.2, nrm=.8, zoom=.8, edge=.4, chroma=.03, tilt=.015)),
    ('limestone', 2.4, 2, (2, 4, .5), 0, .6, lambda g: laid(g, Grain('Travertine009', .15), (2, 4, .5), '#cfc5b0', '#9a9282', .09, .03, .7, jw=1.3, bevel=3, depth=1.6, nrm=.7, chroma=.03, tilt=.008)),
    ('marble', 2.4, 2, (2, 4, 0), 0, .3, lambda g: laid(g, Grain('Marble012', .2), (2, 4, 0), '#d0ccc4', '#8a867e', .12, .02, .16, jw=1.0, bevel=1.5, depth=.8, nrm=.05, rstd=.02, jr=.4, chroma=.03, occ=.15)),
    ('tile', 1.2, 2, (12, 6, 0), 0, .5, lambda g: laid(g, Grain('plastered_wall', .1), (12, 6, 0), '#c9c6bd', '#8e8b84', .03, .035, .24, jw=1.6, bevel=2.5, depth=1.4, nrm=.2, rstd=.03, jr=.55, tilt=.012)),
    ('paving', 1.6, 2, (8, 16, .5), 0, 1.0, lambda g: laid(g, Grain('Concrete040'), (8, 16, .5), '#8f8a84', '#4e4a44', .14, .07, .84, jw=1.8, bevel=5, depth=2.4, nrm=.8, edge=.4, tilt=.03, warm=.015)),
    ('plaster', 2.0, 0, None, 0, .6, O('painted_plaster_wall', '#d2cfc7', .05, .88, .04, 1.0, sat=.4, flat=.6, ao=.3)),
    ('plaster-weathered', 4.0, 1, None, 0, 1.0, O('plastered_wall_03', '#c0bbae', .10, .9, .04, 1.0, sat=.5, flat=.4)),
    ('painted-metal', 1.5, 1, None, 0, .4, O('green_metal_rust', '#b4b6b8', .05, .45, .07, .6, sat=0, flat=.7, ao=.2, soft=3)),
    ('brushed-metal', 1.0, 1, None, 1, .2, O('Metal009', '#b6b6b4', .05, .34, .06, .6, sat=0, flat=.8, ao=0)),
    ('aluminium', 1.5, 0, None, 1, .3, O('Metal011', '#b4b9bd', .03, .4, .04, .4, sat=0, flat=.8, ao=0)),
    ('grass', 1.8, 0, None, 0, 1.0, grass),
    ('soil', 2.0, 0, None, 0, 1.0, soil),
    ('brick', 1.8, 2, (8, 24, .5), 0, .8, brick),
    ('timber', 1.6, 2, (1, 12, 0), 0, .8, lambda g: laid(g, Grain('oak_veneer_01', .08, turn=True), (1, 12, 0), '#806b58', '#231c17', .2, .08, .72, jw=2.2, bevel=4, depth=2.2, nrm=1.5, warm=.03, chroma=.05, rstd=.06)),
    ('terracotta', 1.76, 3, (8, 8, 0), 0, .8, terracotta),
    ('bark', 1.0, 1, None, 0, .6, O('bark_brown_02', '#5c5044', .32, .93, .04, 1.3, sat=.6, flat=.6, ao=.8)),
    ('roof', 4.0, 1, None, 0, 1.0, membrane),
    ('fabric', .5, 1, None, 0, .3, O('rough_linen', '#808080', .12, .95, .03, 1.0, sat=0, flat=.8)),
    ('louvre', 1.2, 3, (1, 12, 0), .5, .3, louvre),
    ('perforated', .6, 3, (1, 1, 0), .5, .3, perforated),
]
# Layers added after the first release. Their entries follow LOOKS so earlier indices stay put.
LATER = [
    ('shanghai-plaster', 1.2, 0, None, 0, .8, O('Concrete049', '#bdb3a2', .16, .8, .06, 1.2, sat=.4, flat=.8, ao=.4)),
    ('clay-tile', 2.5, 3, (1, 1, 0), 0, .8, clay_tile),
    ('timber-grain', 1.5, 1, None, 0, .6, O('sapele_veneer', '#8a6448', .12, .6, .05, 1.2, sat=.6, flat=.9, ao=.2)),
    ('cast-stone', 2.5, 0, None, 0, .8, O('Concrete047A', '#b9b0a0', .10, .8, .05, 1.1, sat=.4, flat=.7, ao=.3)),
    ('marble-grain', 1.6, 0, None, 0, .3, O('Marble012', '#d0ccc4', .12, .16, .02, .1, sat=.5, flat=.3, ao=0)),
    ('gravel', 2.0, 0, None, 0, .8, O('gravel_floor_02', '#8a8883', .26, .92, .04, 1.2, sat=.4, flat=.8, ao=.8)),
]

# Looks that reuse a layer: name, base, colour, rough, metal, metres
LOOKS = [
    ('steel-brushed', 'brushed-metal', '#b6b6b4', .34, 1, 1.0),
    ('steel-dark', 'brushed-metal', '#4a4c4f', .42, .8, 1.0),
    ('bronze', 'brushed-metal', '#9a7650', .36, 1, 1.0),
    ('paint', 'painted-metal', '#c8c8c4', .5, 0, 1.5),
    ('foliage', 'grass', '#41602a', .78, 0, 3.0),
    ('spandrel', 'aluminium', '#3c4448', .15, .3, 3.0),
    ('emissive', 'aluminium', '#d8d4cc', .4, 0, 2.0),
    ('glass-clear', 'aluminium', '#8fa6a6', .06, 0, 3.0),
]
LATER_LOOKS = [('granite-honed', 'granite-grain', '#4a4746', .14, 0, 1.2)]

# ---------------- decals ----------------
D = 512
yy, xx = (np.mgrid[0:D, 0:D].astype(np.float32) + .5) / D
up = 1 - yy  # 0 at the bottom of the cell


def nz(sx, sy, seed):
    return P.noise(D, sx, sy, seed)


def fbm(s, seed, o=4):
    return P.norm_map(sum(nz(s * 2 ** i, s * 2 ** i, seed + i) * .55 ** i for i in range(o)))


def ss(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def border(m=.06, sides='lrtb'):
    o = np.ones((D, D), np.float32)
    for s, v in zip('lrtb', (xx, 1 - xx, yy, up)):
        if s in sides:
            o = o * ss(.01, .01 + m, v)
    return o


def raw(src, key='Diffuse', box=None, size=(D, D)):
    im = Image.open(use(src)[key]).convert('L')
    if box:
        W, H = im.size
        im = im.crop((int(box[0] * W), int(box[1] * H), int(box[2] * W), int(box[3] * H)))
    return np.asarray(im.resize(size, Image.LANCZOS), np.float32) / 255


def tone(a, k=.18):
    return np.clip(.5 + P.norm_map(a) * k, 0, 1)


def d_rubber():
    # Two wheel tracks running along v.
    bend = .06 * np.sin(up * 3.0) - .03
    fib = nz(90, 3, 101) * .6 + nz(30, 2, 102) * .5
    grain = tone(raw('asphalt_pit_lane'), .2)
    cov = 0
    for c in (.27, .73):
        w = np.abs(xx - c - bend)
        cov = cov + ss(.085, .06, w) * np.clip(.65 + fib * .3, 0, 1)
    cov = cov * ss(.02, .3, up) * ss(.02, .2, yy) * (.6 + .8 * grain)
    return cov, grain, np.full_like(cov, .5)


def d_racing():
    # Broad rubbered line.
    fib = nz(60, 1.5, 111) * .6 + nz(14, 1.5, 112) * .6
    w = np.abs(xx - .5 + .04 * np.sin(up * 4))
    prof = ss(.46, .1, w) * (.75 + .35 * np.exp(-((w - .16) / .08) ** 2))
    cov = np.clip(prof * (.7 + fib * .25), 0, 1) * ss(0, .25, up) * ss(0, .25, yy)
    return cov, tone(fib), np.full_like(cov, .5)


def d_oil():
    f = fbm(4, 121)
    r = np.hypot(xx - .5, yy - .5) * 2
    cov = ss(.75, .45, r + f * .18) * (.55 + .45 * ss(.6, .1, r))
    drops = ss(2.0, 2.6, nz(40, 40, 125)) * ss(.95, .6, r)
    return np.maximum(cov, drops * .8) * border(), tone(fbm(10, 126)), np.full_like(r, .45)


def d_patch():
    e = np.minimum(np.minimum(xx - .08, .92 - xx), np.minimum(yy - .08, .92 - yy)) + nz(40, 40, 131) * .004
    cov = ss(0, .006, e)
    seal = ss(.03, .018, e)
    g = tone(raw('asphalt_pit_lane'), .16)
    return cov, g * (1 - seal) + .08 * seal, .55 - .15 * seal + (g - .5) * .3


def d_crack():
    # One meandering hairline with short side branches.
    rng = np.random.default_rng(141)
    im = Image.new('L', (D * 2, D * 2))
    dr = ImageDraw.Draw(im)

    def walk(x, y, a, n, w, depth=0):
        a0, drift = a, 0.
        for i in range(n):
            drift = drift * .85 + rng.normal(0, .12)
            a = a * .8 + a0 * .2 + drift * .6 + rng.normal(0, .25)
            nx, ny = x + np.cos(a) * 6, y + np.sin(a) * 6
            taper = np.sin(np.pi * (i + 1) / (n + 1)) if depth == 0 else 1 - i / n
            dr.line([x, y, nx, ny], fill=int(150 + 105 * taper), width=max(1, int(round(w * (.35 + .65 * taper)))))
            x, y = nx, ny
            if depth < 2 and w > 2.5 and rng.random() < .025:
                walk(x, y, a0 + rng.choice([-1, 1]) * rng.uniform(.5, 1.1), n // 3, w * .6, depth + 1)
    walk(90, 560, -.08, 150, 5)
    c = np.asarray(im.resize((D, D), Image.LANCZOS), np.float32) / 255
    halo = np.asarray(im.filter(ImageFilter.GaussianBlur(10)).resize((D, D)), np.float32) / 255
    cov = np.clip(c * 1.4 + halo * .8 * np.clip(.6 + .4 * fbm(20, 142), 0, 1), 0, 1) * border()
    return cov, .6 - .5 * np.clip(c, 0, 1), .5 - .5 * c


def d_stain():
    # Soft water mark with a faint tide line.
    f = fbm(2.5, 151, 4)
    r = np.hypot(xx - .5, (yy - .5) * 1.2) * 2
    v = r + f * .12
    rim = np.exp(-((v - .6) / .07) ** 2)
    cov = (ss(.75, .3, v) * .55 + rim * .15) * np.clip(.8 + fbm(14, 157) * .25, 0, 1.3)
    return cov * border(.12), tone(f), np.full_like(v, .5)


def d_leak():
    o = raw('Leaking003', 'Opacity', (0, 0, .5, 1))
    return np.clip(o * 1.3, 0, 1) * border(.12, 'lrb'), tone(raw('Leaking003', 'Diffuse', (0, 0, .5, 1))), np.full_like(o, .5)


def d_leak2():
    o = raw('Leaking001', 'Opacity', (.3, 0, .8, 1))
    return np.clip(o * 1.3, 0, 1) * border(.12, 'lrb'), tone(raw('Leaking001', 'Diffuse', (.3, 0, .8, 1))), np.full_like(o, .5)


def d_grime():
    # Splash grime rising from the bottom edge.
    o = raw('Leaking007', 'Opacity', (0, 0, .4, 1))
    f = fbm(6, 161)
    base = ss(.6, .0, up + f * .08)
    cov = np.clip(base * .85 + o * .5 * ss(.9, .3, up), 0, 1) * border(.15, 'lrt')
    return cov, tone(fbm(16, 166)), np.full_like(o, .5)


def d_moss():
    f = fbm(5, 171, 5)
    m = raw('Moss002')
    r = np.hypot((xx - .5) * 1.0, (up - .3) * 1.5) * 2
    cov = ss(.85, .5, r + f * .3 + (m - m.mean()) * 2) * border()
    return cov, tone(m, .22), np.clip(.5 + cov * .2 + (m - m.mean()), 0, 1)


def d_scuff():
    s = raw('Smear001', 'Rough') if 'Rough' in use('Smear001') else raw('Smear001')
    s = np.clip((s - np.percentile(s, 20)) / (np.percentile(s, 99.5) - np.percentile(s, 20) + 1e-4), 0, 1)
    env = ss(.5, .2, np.abs(xx - .5)) * ss(.28, .08, np.abs(yy - .5 + (xx - .5) * .08))
    lines = np.clip(.35 + nz(3, 70, 181) * .6, 0, 1) * np.clip(.7 + nz(5, 8, 183) * .5, 0, 1)
    return np.clip(s * .8 + lines * .8, 0, 1) * env * border(), tone(nz(4, 80, 182)), np.full_like(s, .5)


def d_edge():
    # Chipped wear along the top edge of the cell.
    f = fbm(8, 191, 5)
    depth = .12 + .08 * f + .18 * np.clip(nz(6, 1, 197) - .3, 0, 2)
    cov = ss(depth, depth - .04, yy) * border(.1, 'lr')
    g = tone(raw('Concrete040'), .2)
    return cov, g, .5 - cov * .3


def d_gutter():
    f = fbm(6, 201, 5)
    cov = ss(.8, .0, up + f * .1) * np.clip(.8 + nz(6, 30, 207) * .2, 0, 1) * border(.15, 'lrt')
    return cov, tone(raw('farm_soil'), .2), np.full_like(f, .5)


def d_manhole():
    # Square studded cover, as on Singapore footpaths.
    q = np.maximum(np.abs(xx - .5), np.abs(yy - .5))
    cov = ss(.46, .455, q)
    gx, gy = (xx * 14) % 1 - .5, (yy * 14) % 1 - .5
    stud = ss(.3, .24, np.maximum(np.abs(gx), np.abs(gy))) * (q < .38)
    frame = (q > .41).astype(np.float32)
    gap = ((q > .395) & (q < .41)).astype(np.float32)
    g = np.clip(.45 + stud * .25 + frame * .15 - gap * .4 + fbm(8, 211) * .08, 0, 1)
    return cov, g, .5 + stud * .3 + frame * .15 - gap * .4


def d_grate():
    qx, qy = np.abs(xx - .5), np.abs(yy - .5)
    cov = ss(.46, .455, np.maximum(qx, qy))
    slot = ss(.28, .22, np.abs((yy * 10) % 1 - .5)) * (qx < .38) * (qy < .4) * (qx > .03)
    g = np.clip(.6 - slot * .6 + fbm(8, 221) * .08, 0, 1)
    return cov, g, .6 - slot * .6


def d_spall():
    o = raw('AsphaltDamageSet001', 'Opacity', (0, .5, 1, .75))
    c = raw('AsphaltDamageSet001', 'Diffuse', (0, .5, 1, .75))
    return o * border(), tone(c, .2), .5 - o * .3


# name, builder, dark colour, light colour, roughness, default size (w, h) m, blend (0 cover, 1 multiply), opacity
DECALS = [
    ('tyre-rubber', d_rubber, '#1c1c1c', '#2e2e2e', .7, (1.8, 8), 0, .6),
    ('racing-line', d_racing, '#1e1e1e', '#303030', .72, (4, 16), 0, .45),
    ('oil', d_oil, '#1a1917', '#2a2724', .45, (1.2, 1.2), 0, .6),
    ('repair-patch', d_patch, '#2c2c2c', '#5a5a5a', .8, (1.5, 2.5), 0, .85),
    ('crack', d_crack, '#141414', '#3a3a3a', .9, (2.5, 2.5), 0, .8),
    ('stain', d_stain, '#46423c', '#5a5650', .85, (1.5, 1.5), 1, .4),
    ('leak', d_leak, '#38352f', '#4c4840', .85, (2, 2), 1, .6),
    ('leak-b', d_leak2, '#38352f', '#4c4840', .85, (2, 2), 1, .6),
    ('base-grime', d_grime, '#3a3732', '#56524a', .9, (3, 1), 1, .6),
    ('moss', d_moss, '#2c3a1a', '#5d6b30', .9, (1.5, 1), 0, .8),
    ('scuff', d_scuff, '#1e1e1e', '#3a3a3a', .7, (2, .6), 0, .6),
    ('edge-wear', d_edge, '#6e6a63', '#a8a398', .9, (2, .8), 0, .8),
    ('gutter-grime', d_gutter, '#2e2a24', '#54493a', .9, (4, .6), 1, .55),
    ('manhole', d_manhole, '#1e1d1c', '#77736c', .6, (.7, .7), 0, 1),
    ('drain-grate', d_grate, '#0e0e0e', '#6a6660', .65, (.5, .8), 0, 1),
    ('spall', d_spall, '#3a3835', '#77736c', .92, (2.4, .6), 0, .8),
]


def macro(n):
    a = P.norm_map(sum(P.noise(n, s, s, 300 + i) * .6 ** i for i, s in enumerate((4, 8, 16, 32))))
    b = P.norm_map(sum(P.noise(n, s, s / 8, 310 + i) * .6 ** i for i, s in enumerate((24, 48, 96))))
    c = P.norm_map(sum(P.noise(n, s, s, 320 + i) * .6 ** i for i, s in enumerate((12, 24, 48))))
    d = P.norm_map(sum(P.noise(n, s, s, 330 + i) * .6 ** i for i, s in enumerate((3, 6, 12))))
    return np.clip(.5 + np.stack([a, b, c, d], -1) * .2, 0, 1)


def save(a, p):
    Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)).save(p, compress_level=1)
    return p


def down(a, n):
    f = a.shape[0] // n
    return a if f == 1 else a.reshape(n, f, n, f, a.shape[2]).mean((1, 3))


def enc(args, files, out):
    r = subprocess.run(['basisu', '-ktx2', '-tex_array', '-y_flip'] + args + ['-output_file', out] + files, capture_output=True, text=True)
    if r.returncode:
        print(r.stdout[-3000:], r.stderr); sys.exit(1)
    print(out, os.path.getsize(out), flush=True)


HERO = ['concrete', 'concrete-board', 'granite', 'granite-polished', 'limestone', 'marble', 'plaster', 'tile',
        'aluminium', 'steel-brushed', 'steel-dark', 'bronze', 'paint', 'louvre', 'perforated', 'timber',
        'roof', 'paving', 'foliage', 'soil', 'fabric', 'spandrel', 'emissive', 'glass-clear']
# Hero authors model their own joints in stone and expect ballast on roofs.
HERO_MAP = {'granite': ('granite-grain', None), 'granite-polished': ('granite-honed', None), 'marble': ('marble-grain', None),
            'roof': ('gravel', None), 'paving': ('granite', '#8f8b85')}


def main():
    global CACHE
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', required=True)
    ap.add_argument('--cache', default=CACHE)
    ap.add_argument('--q', default='140')
    ap.add_argument('--noenc', action='store_true')
    ap.add_argument('--hero', help='also write a manifest in the hero buildings format to this folder')
    ap.add_argument('--rooms', help='hero mats.json to borrow interior images from')
    ap.add_argument('--meta', default=os.path.join(HERE, '..', 'pbr', 'table.ts'))
    a = ap.parse_args()
    CACHE = a.cache
    work = os.path.join(CACHE, '_out')
    os.makedirs(work, exist_ok=True); os.makedirs(a.out, exist_ok=True); os.makedirs(os.path.dirname(a.meta), exist_ok=True)

    alb, dat, meta, keep = [], [], {}, {}
    for name, m, mode, lat, metal, mac, fn in SCANS + LATER:
        M = fn(np.random.default_rng(zlib.crc32(name.encode())))
        col = np.clip(M.col, .003, .95).astype(np.float32)
        n = (M.n / np.maximum(1, np.linalg.norm(M.n, axis=-1, keepdims=True) / .95)).astype(np.float32)
        r, h, ao = (np.clip(np.broadcast_to(v, (N, N)), lo, 1).astype(np.float32) for v, lo in ((M.r, .05), (M.h, 0), (M.ao, 0)))
        # The shared array stores height only; occlusion is rebuilt as 1 - k * max(h0 - h, 0).
        h0 = float(np.percentile(h, 70))
        x = np.maximum(h0 - h, 0)
        k = float(np.clip((x * (1 - ao)).sum() / ((x * x).sum() + 1e-3), 0, 2))
        avg = col.reshape(-1, 3).mean(0)
        meta[name] = dict(layer=len(alb), m=m, mode=mode, lat=lat or (1, 1, 0), metal=metal, mac=mac, avg=avg, r=float(r.mean()), h0=h0, k=k)
        keep[name] = (col, n, r, h, ao)
        alb.append(P.srgb(col))
        dat.append(down(np.concatenate([n * .5 + .5, r[..., None], h[..., None]], -1), 512))
        print(name, np.round(avg, 3), flush=True)
    later = {n: meta.pop(n) for n, *_ in LATER}
    look = lambda name, base, c, r, metal, m: meta.__setitem__(name, dict(meta[base], avg=P.hexc(c), r=r, metal=metal, m=m))
    for l in LOOKS: look(*l)
    meta.update(later)
    for l in LATER_LOOKS: look(*l)
    for i in range(0, len(DECALS), 4):
        sheet = np.zeros((N, N, 3), np.float32)
        for j in range(4):
            c, t, h = (np.broadcast_to(v, (D, D)) for v in DECALS[i + j][1]())
            # cell 0 is bottom-left in texture space; quiet channels outside the shape compress better
            w = ss(0, .15, c)
            y0, x0 = (1 - j // 2) * D, (j % 2) * D
            sheet[y0:y0 + D, x0:x0 + D] = np.stack([c, .5 + (t - .5) * w, .5 + (h - .5) * w], -1)
        alb.append(sheet)
    dat.append(macro(512))

    hi = [save(l, f'{work}/a{i:02}.png') for i, l in enumerate(alb)]
    lo = [save(down(l, 512), f'{work}/l{i:02}.png') for i, l in enumerate(alb)]
    df = [save(l, f'{work}/d{i:02}.png') for i, l in enumerate(dat)]
    half = len(hi) // 2
    if not a.noenc:
        srgb = ['-no_alpha', '-q', a.q]
        mip = ['-mipmap', '-mip_srgb']
        enc(srgb + mip, lo, f'{a.out}/albedo-lo.ktx2')
        enc(['-linear', '-mipmap', '-mip_linear', '-q', '160'], df, f'{a.out}/data.ktx2')
        enc(srgb, hi[:half], f'{a.out}/albedo-hi-0.ktx2')
        enc(srgb, hi[half:], f'{a.out}/albedo-hi-1.ktx2')
    if a.hero:
        os.makedirs(a.hero, exist_ok=True)
        names = list(keep)
        A, B, C, mats = [], [], [], []
        for i, name in enumerate(HERO):
            src, tint = HERO_MAP.get(name, (name, None))
            e = meta[src]; col, n, r, h, ao = keep[names[e['layer']]]
            base = meta[names[e['layer']]]
            col = np.clip(col * ((P.hexc(tint) if tint else e['avg']) / base['avg']), 0, 1); r = np.clip(r - base['r'] + e['r'], .04, 1)
            z = np.sqrt(np.maximum(1 - (n ** 2).sum(-1, keepdims=True), .05))
            A.append(save(P.srgb(col), f'{work}/ha{i:02}.png'))
            B.append(save(down(np.concatenate([n, z], -1), 512) * .5 + .5, f'{work}/hn{i:02}.png'))
            C.append(save(down(np.stack([ao, r, h], -1), 512), f'{work}/ho{i:02}.png'))
            mats.append(dict(name=name, size=e['m'], avg=[round(float(v), 4) for v in col.reshape(-1, 3).mean(0)], rough=round(float(r.mean()), 3),
                             metal=e['metal'], detile={0: 2, 1: 1}.get(e['mode'], 0) if name not in ('fabric', 'steel-brushed') else 0,
                             normal=1.0, grime=e['mac']))
        enc(['-no_alpha', '-mipmap', '-mip_srgb', '-q', '150'], A, f'{a.hero}/albedo.ktx2')
        enc(['-no_alpha', '-mipmap', '-linear', '-normal_map', '-mip_linear', '-q', '200'], B, f'{a.hero}/normal.ktx2')
        enc(['-no_alpha', '-mipmap', '-linear', '-mip_linear', '-q', '128'], C, f'{a.hero}/orm.ktx2')
        man = dict(version=1, textures={k: dict(file=k + '.ktx2') for k in ('albedo', 'normal', 'orm')}, materials=mats)
        if a.rooms:  # the hero loader also needs interior images; borrow them from another manifest
            o = json.load(open(a.rooms)); t = o['textures']['rooms']
            shutil.copy(os.path.join(os.path.dirname(a.rooms), t['file']), a.hero)
            man['textures']['rooms'] = t; man['rooms'] = o['rooms']; man['roomBack'] = o.get('roomBack', .5)
        json.dump(man, open(f'{a.hero}/mats.json', 'w'), indent=1)

    v3 = lambda c: '[' + ', '.join(f'{x:.4f}' for x in c) + ']'
    with open(a.meta, 'w') as f:
        f.write('// Generated by tools/pbr_pack.py.\n')
        f.write('export interface ScanDef { layer: number; metres: number; mode: number; lattice: [number, number, number]; metal: number; macro: number; albedo: [number, number, number]; rough: number; cavity: [number, number] }\n')
        f.write('export interface DecalDef { dark: [number, number, number]; light: [number, number, number]; rough: number; size: [number, number]; multiply: boolean; opacity: number }\n')
        f.write(f'export const SCAN_LAYERS = {len(keep)};\nexport const ALBEDO_LAYERS = {len(alb)};\nexport const ALBEDO_SPLIT = {half};\n')
        f.write('export const SCANS = {\n')
        for name, e in meta.items():
            l = e['lat']
            f.write(f"  '{name}': {{ layer: {e['layer']}, metres: {e['m']}, mode: {e['mode']}, lattice: [{l[0]}, {l[1]}, {l[2]}], metal: {e['metal']}, macro: {e['mac']}, albedo: {v3(e['avg'])}, rough: {e['r']:.3f}, cavity: [{e['h0']:.3f}, {e['k']:.3f}] }},\n")
        f.write('} satisfies Record<string, ScanDef>;\nexport const DECALS = {\n')
        for name, _, dk, lt, r, size, mul, op in DECALS:
            f.write(f"  '{name}': {{ dark: {v3(P.hexc(dk))}, light: {v3(P.hexc(lt))}, rough: {r}, size: [{size[0]}, {size[1]}], multiply: {'true' if mul else 'false'}, opacity: {op} }},\n")
        f.write('} satisfies Record<string, DecalDef>;\n')
        f.write('/** CC0 scans used by the arrays. */\nexport const PBR_SOURCES = ' + json.dumps(USED) + ';\n')


if __name__ == '__main__':
    main()
