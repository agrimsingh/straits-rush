"""Builds the graded, tileable PBR layers for every HERO_MATS entry."""
import json, os
import cv2
import numpy as np
from scipy import ndimage
import fetch, shared
from common import WORK, HIGH, lin, srgb, lum, hexc, load, resize, blur, norm01, height_normal, save, mean3

N = 2048 if HIGH else 1024
NN = int(os.environ.get('HERO_NORMAL_RES', N))
NO = N // 2
K = N / 1024  # pixel constants below are given at 1024


def M(name, src, size, color, rough, metal=0.0, detile=2, grime=1.0, **o):
    return dict(name=name, src=src, size=size, color=color, rough=rough, metal=metal, detile=detile, grime=grime, **o)


# size: metres per tile. color: mean sRGB albedo. rough: mean roughness. rstd: roughness spread.
# flat: share of low-frequency variation removed. con: albedo contrast. nrm: normal strength. ao: occlusion strength.
MATS = [
    M('concrete', 'concrete_wall_008', 2.7, '#a29e96', .86, detile=1, sat=.5, con=1.6, flat=.7),
    M('concrete-board', 'concrete_slab_wall', 2.3, '#9c988f', .85, detile=0, sat=.5, con=1.1, flat=.5),
    M('granite', 'granite_tile_03', 1.8, '#8e8b86', .6, detile=0, sat=.5, con=1.3, flat=.5),
    M('granite-polished', 'Granite002A', 1.0, '#4a4643', .1, grime=.3, sat=.5, con=1.1, nrm=.1, rstd=.02),
    M('limestone', 'Concrete034', 2.4, '#c6bba6', .72, detile=0, sat=.5, con=1.0, flat=.8, nrm=1.0, lay=(2, 4, .5), tone=.04, joint=.55),
    M('marble', 'Marble012', 1.6, '#d3d0ca', .14, grime=.3, sat=.3, con=.85, nrm=.2, rstd=.025),
    M('plaster', 'painted_plaster_wall', 2.0, '#cdc8be', .88, sat=.5, con=1.0, flat=.75),
    M('tile', 'long_white_tiles', 1.27, '#c8c4ba', .3, detile=0, grime=.7, sat=.6, con=1.0, flat=.5, rstd=.1),
    M('aluminium', 'Metal011', 1.0, '#b3b7ba', .38, .9, grime=.4, sat=.2, con=.35, nrm=.25, rstd=.04, flat=.8),
    M('steel-brushed', 'Metal009', 0.8, '#b8b9b8', .3, 1.0, detile=1, grime=.3, sat=.2, con=.6, nrm=.4, rstd=.05),
    M('steel-dark', 'Metal046B', 1.0, '#3b3d40', .45, .7, grime=.4, sat=.3, con=.5, nrm=.4, rstd=.06, flat=.7),
    M('bronze', 'Metal008', 1.0, '#8c6a48', .34, 1.0, grime=.3, sat=.8, con=.45, nrm=.3, rstd=.05, flat=.7),
    M('paint', 'painted_concrete_02', 2.0, '#b9b8b3', .45, grime=.7, sat=0, con=.4, nrm=.35, rstd=.04, flat=.8),
    M('louvre', 'Metal011', 1.2, '#6e7174', .48, .5, detile=0, grime=.6, sat=.2, con=.4, rstd=.04, gen='louvre'),
    M('perforated', 'SheetMetal002', 0.6, '#8e9092', .45, .6, detile=0, grime=.5, sat=.2, con=.5, rstd=.04, gen='perf', rep=2),
    M('timber', 'teak_veneer', 1.0, '#8a5e3c', .5, detile=0, grime=.6, sat=.95, con=1.1, flat=.5, rot=1, lay=(8, 1, 0), tone=.12, joint=.15, jw=5),
    M('roof', 'gravel_floor_02', 2.0, '#8b8984', .92, sat=.4, con=1.2, flat=.6),
    M('paving', 'granite_tile_04', 2.0, '#8f8b85', .75, detile=0, sat=.5, con=.85, flat=.5),
    M('foliage', 'LeafSet024', 1.2, '#3d5528', .55, grime=0, sat=.9, rstd=.08, gen='leaves'),
    M('soil', 'wood_chips', 2.0, '#4f3b2b', .93, grime=0, sat=.9, flat=.5),
    M('fabric', 'rough_linen', 0.5, '#8c877e', .93, detile=1, grime=.6, sat=.2, con=1.6, flat=.6, rep=2, nrm=1.2),
    M('spandrel', 'Metal049A', 1.5, '#2f3539', .12, .3, grime=.2, sat=.3, con=.3, nrm=.08, rstd=.02, extra='Smear004'),
    M('emissive', 'plastered_wall_04', 1.0, '#e8e4dc', .5, grime=0, sat=0, con=.15, nrm=.05, rstd=.02, flat=1),
    M('glass-clear', 'Smear004', 2.0, '#c8d4d4', .06, grime=0, sat=0, con=0, nrm=0, rstd=.025, flat=.3),
    # Marseille-pattern clay tiles; courses run along u and the eave is at the bottom of the image
    M('clay-roof', 'clay_roof_tiles_03', 2.6, '#9c5e45', .74, detile=0, grime=.9, sat=.9, con=1.15, flat=.6, nrm=1.6),
    M('brick', 'red_brick', 1.4, '#905f52', .87, detile=0, grime=.8, sat=1.1, con=1.2, flat=.5),
    M('plaster-rough', 'plastered_wall_03', 4.0, '#c0bbae', .9, detile=1, sat=.5, con=1.0, flat=.4, nrm=2.0),
    M('terracotta-floor', 'terracotta_floor_tiles', 2.08, '#93604a', .62, detile=0, grime=.7, sat=.6, con=.8, flat=.6, nrm=1.3),
    M('timber-painted', 'brown_planks_05', 1.0, '#bdb8ab', .5, detile=0, grime=.6, sat=.2, con=1.0, flat=.6, rot=1, ao=.4),
    M('corrugated', 'corrugated_iron_02', 2.7, '#9a9c9b', .45, .6, detile=0, grime=.8, sat=.2, con=.8, flat=.6, nrm=2.0),
    # smooth coated cladding: no joints, scratches or weathering
    M('panel', 'Metal011', 2.0, '#c4c5c3', .35, grime=0, sat=0, con=.08, nrm=.03, rstd=.01, flat=1, ao=0),
]


def scan(i, rep=1):
    f = fetch.texture(i)
    n = N // rep
    g = lambda k: load(f[k], n, True) if k in f else None
    a = lin(load(f['diff'], n))
    nrm = load(f['nor'], n)[..., :2] * 2 - 1 if 'nor' in f else np.zeros((n, n, 2), np.float32)
    if 'arm' in f:
        arm = load(f['arm'], n); ao, r = arm[..., 0], arm[..., 1]
    else:
        ao, r = g('ao'), g('rough')
    if r is None: r = 1 - lum(a)
    h = g('disp')
    h = norm01(h if h is not None else lum(a))
    if ao is None:
        cav = np.minimum(h - blur(h, 6 * K), 0) + .5 * np.minimum(h - blur(h, 24 * K), 0)
        ao = np.clip(1 + cav * 1.2, .4, 1)
    m = dict(a=a, n=nrm, ao=ao, r=r, h=h)
    if 'alpha' in f: m['alpha'] = g('alpha')
    if rep > 1: m = {k: np.tile(v, (rep, rep) + (1,) * (v.ndim - 2)) for k, v in m.items()}
    return m


def leaves(m, rng, more=(), count=2200, scale=1.):
    """Layer scanned leaves into a seamless clipped hedge."""
    src = []
    for q in (m, *more):
        lab, cnt = ndimage.label(q['alpha'] > .5)
        gain = m['a'][m['alpha'] > .5].mean(0) / q['a'][q['alpha'] > .5].mean(0) if more else 1
        for k, sl in enumerate(ndimage.find_objects(lab), 1):
            if (sl[0].stop - sl[0].start) * (sl[1].stop - sl[1].start) < 4000 * K * K: continue
            al = np.where(lab[sl] == k, q['alpha'][sl], 0)
            src.append(np.dstack([q['a'][sl] * gain, q['n'][sl], q['r'][sl], al]).astype(np.float32))
    out = np.zeros((N, N, 7), np.float32)
    out[..., :3] = m['a'][m['alpha'] > .5].mean(0) * .12
    out[..., 5] = .6
    for k in range(count):
        t = src[rng.integers(len(src))]
        s = rng.uniform(70, 115) * K * scale / max(t.shape[:2])
        ang = rng.uniform(0, 360)
        S = int(128 * K * scale)
        mat = cv2.getRotationMatrix2D((t.shape[1] / 2, t.shape[0] / 2), ang, s)
        mat[:, 2] += [S / 2 - t.shape[1] / 2, S / 2 - t.shape[0] / 2]
        w = np.dstack([cv2.warpAffine(np.ascontiguousarray(t[..., i:i + 4]), mat, (S, S)) for i in (0, 4)])
        c, sn = np.cos(np.radians(ang)), np.sin(np.radians(ang))
        nx, ny = w[..., 3].copy(), w[..., 4].copy()
        tilt = rng.uniform(-.35, .35, 2)
        w[..., 3] = c * nx - sn * ny + tilt[0]
        w[..., 4] = sn * nx + c * ny + tilt[1]
        d = k / count
        w[..., :3] *= (.08 + 1.2 * d ** 5) * rng.uniform(.75, 1.2) * np.array([rng.uniform(.85, 1.15), 1, rng.uniform(.8, 1.15)], np.float32)
        al = w[..., 6:7].copy()
        w[..., 6] = .1 + .9 * d
        x, y = rng.integers(0, N, 2)
        iy, ix = (np.arange(S) + y) % N, (np.arange(S) + x) % N
        patch = out[np.ix_(iy, ix)]
        # soft contact shadow of each leaf on those beneath
        sh = cv2.GaussianBlur(al[..., 0], (0, 0), 5 * K * scale)[..., None]
        patch[..., :3] *= 1 - .7 * sh
        out[np.ix_(iy, ix)] = patch * (1 - al) + w * al
    h = out[..., 6]
    ao = np.clip(1 + 4 * np.minimum(h - blur(h, 10 * K * scale), 0) - 3 * (1 - h), .25, 1)
    return dict(a=out[..., :3], n=np.clip(out[..., 3:5], -.7, .7), ao=ao, r=out[..., 5], h=h)


def grade(a, s):
    l = lum(a)[..., None]
    a = l + (a - l) * s.get('sat', 1)
    mean = a.reshape(-1, 3).mean(0)
    flat = s.get('flat', .6)
    low = blur(a, N / 10)
    a = a / np.maximum(low, 1e-4) * (low * (1 - flat) + mean * flat)
    mean = a.reshape(-1, 3).mean(0)
    a = np.maximum(mean + (a - mean) * s.get('con', 1), mean * .05)
    return a * (hexc(s['color']) / np.maximum(a.reshape(-1, 3).mean(0), 1e-6))


def louvre(m, blades=12):
    f = ((np.arange(N, dtype=np.float32) + .5) / N * blades) % 1  # 0 at the top of each blade
    f = np.repeat(f[:, None], N, 1)
    face = f < .74
    t = np.clip(f / .74, 0, 1)
    lip = np.exp(-((f - .71) / .02) ** 2)
    shade = np.where(face, .45 + .75 * t ** .8 + .5 * lip, .1)
    m['a'] = m['a'] * blur(shade, .8 * K * 12 / blades)[..., None]
    ny = np.where(face, .5 - .25 * t, -.5) - .6 * lip
    m['n'] = np.dstack([m['n'][..., 0] * .5, blur(ny, .8 * K * 12 / blades) + m['n'][..., 1] * .5])
    m['ao'] = blur(np.where(face, .45 + .55 * t, .15), .8 * K * 12 / blades)
    m['h'] = blur(np.where(face, .3 + .7 * t, 0), .8 * K * 12 / blades)
    m['r'] = np.where(face, m['r'], .9)
    return m


def perf(m):
    al = m['alpha']
    on = al > .5
    m['a'] = m['a'] * al[..., None] + m['a'][on].mean(0) * .07 * (1 - al[..., None])
    m['ao'] = .2 + .8 * al
    m['h'] = blur(al, .7 * K)
    m['r'] = np.where(on, m['r'], .95)
    return m


def lay(m, s, rng):
    """Lay the scan out as jointed units (cols, rows, bond offset), each with its own cut and tone."""
    C, R, bond = s['lay']; w, h = N // C, N // R
    yy, xx = np.mgrid[0:N, 0:N]
    row = yy // h
    xs = (xx + (row % 2 * bond * w).astype(int)) % N
    cell = row * C + xs // w
    U = C * R
    oy, ox = rng.integers(0, N, U)[cell], rng.integers(0, N, U)[cell]
    sy, sx = (yy + oy) % N, (xx + ox) % N
    for k in ('a', 'n', 'ao', 'r', 'h'): m[k] = m[k][sy, sx]
    t = s.get('tone', .05)
    m['a'] = m['a'] * rng.uniform(1 - t, 1 + t, U).astype(np.float32)[cell][..., None]
    fx, fy = xs % w + .5, yy % h + .5
    e = np.minimum(fx, w - fx)
    if R > 1: e = np.minimum(e, np.minimum(fy, h - fy))
    px = K * s.get('px', 1)
    jw = s.get('jw', 3) * px
    g = np.clip((e - px) / jw, 0, 1).astype(np.float32)
    j = s.get('joint', .5)
    m['a'] = m['a'] * (j + (1 - j) * g)[..., None]
    m['n'] = m['n'] + height_normal(g, 2.5 * px)
    m['ao'] = m['ao'] * (.4 + .6 * g)
    m['h'] = g * (.75 + .25 * m['h'])
    m['r'] = m['r'] * g + .9 * (1 - g)
    if HIGH: m['cell'] = cell
    return m


def rot90(m):
    for k in ('a', 'n', 'ao', 'r', 'h'): m[k] = np.rot90(m[k]).copy()
    m['n'] = np.dstack([-m['n'][..., 1], m['n'][..., 0]])
    return m


# Layers taken from the shared scan library when it is present; the recipe in MATS is the fallback.
SHARED = {'concrete-board': 'concrete-board', 'limestone': 'limestone', 'soil': 'soil',
          'brick': 'brick', 'plaster-rough': 'plaster-weathered'}


def uses_shared(s):
    return s['name'] in SHARED and shared.has(SHARED[s['name']])


def from_shared(k, s):
    a, n, r, h, ao, e = shared.layer(SHARED[s['name']])
    a = lin(a)
    return write(k, dict(s, size=e['size'], metal=e['metal'], detile=e['detile'], grime=e['grime'], src='shared:' + SHARED[s['name']]),
                 a, n, ao, r, h)


def build(k, fit=lambda a: a):
    s = MATS[k]
    if uses_shared(s): return from_shared(k, s)
    rng = np.random.default_rng(100 + k)
    gen = s.get('gen')
    m = scan(s['src'], s.get('rep', 1))
    if gen == 'leaves': m = leaves(m, rng); s = dict(s, flat=.3)
    if s.get('rot'): m = rot90(m)
    r = m['r'] - blur(m['r'], N / 10) * s.get('flat', .6)
    m['r'] = s['rough'] + np.clip((r - r.mean()) / (r.std() + 1e-4), -3, 3) * s.get('rstd', .06)
    if 'extra' in s:
        e = scan(s['extra'])['r']
        m['r'] = m['r'] + (e - e.mean()) / (e.std() + 1e-4) * .015
    m['n'] = m['n'] * s.get('nrm', 1)
    m['a'] = grade(m['a'], s)
    if 'ao' in s: m['ao'] = 1 - (m['ao'].max() - m['ao']) * s['ao']
    elif s['rough'] < .2 or s['metal'] > .5: m['ao'] = 1 - (1 - m['ao']) * .3
    if gen == 'louvre': m = louvre(m)
    if gen == 'perf': m = perf(m)
    if 'lay' in s: m = lay(m, s, rng)
    return write(k, s, fit(m['a']), m['n'], m['ao'], m['r'], m['h'])


def write(k, s, a, n, ao, r, h):
    a = np.clip(a, .003, .95)
    n = resize(np.ascontiguousarray(n, np.float32), NN)
    l = np.linalg.norm(n, axis=-1, keepdims=True)
    n = n / np.maximum(l / .95, 1)
    nz = np.sqrt(np.maximum(1 - (n ** 2).sum(-1, keepdims=True), 0))
    orm = resize(np.dstack([ao, np.clip(r, .03, 1), h]).astype(np.float32), NO)
    orm = np.clip(orm, 0, 1)
    base = f'{WORK}/layers/{k:02}_{s["name"]}'
    save(srgb(a), base + '_a.png'); save(np.dstack([n, nz]) * .5 + .5, base + '_n.png'); save(orm, base + '_o.png')
    print('material', s['name'], flush=True)
    return dict(name=s['name'], size=s['size'], avg=mean3(a), rough=round(float(orm[..., 1].mean()), 3),
                metal=s['metal'], detile=s['detile'], normal=1.0, grime=s['grime'], src=s['src'])


def sources():
    out = set()
    for s in MATS:
        if uses_shared(s): out |= set(shared.table()['scans'][SHARED[s['name']]]['sources'])
        else: out |= {s['src']} | ({s['extra']} if 'extra' in s else set())
    return sorted(out)


def main():
    if shared.available(): shared.prepare()
    else: print('shared scan library not found at', shared.LIB, '- using built-in recipes')
    fetch.pmap(fetch.texture, [s['src'] for s in MATS if not uses_shared(s)])
    rows = fetch.pmap(build, range(len(MATS)), 4)
    json.dump(rows, open(f'{WORK}/materials.json', 'w'), indent=1)


if __name__ == '__main__':
    main()
