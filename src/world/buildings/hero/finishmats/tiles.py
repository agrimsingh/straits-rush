"""Surface tiles for the buildings at the end of skyline-glide, laid out from CC0 scans and packed with sculpt/pack.py.

usage: python tiles.py <link|hongleong> <outDir> [prefix] [json overrides]
Scans come from ambientCG and Poly Haven through mats/fetch.py (see attribution/buildings-hero-finish-mats.md).
"""
import json, os, sys, tempfile
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [os.path.join(HERE, '../sculpt'), os.path.join(HERE, '../mats')]
import pack, fetch

O = json.loads(sys.argv[4]) if len(sys.argv) > 4 else {}
opt = lambda k, v: O.get(k, v)
rng = np.random.default_rng(4300)
src = tempfile.mkdtemp()
meta = {}
cache = {}


def lin(c):
    return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)


def hexlin(h):
    return lin(np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]))


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def load(i, m='diff'):
    k = (i, m)
    if k not in cache:
        f = fetch.texture(i, '1k')
        if m == 'rough' and 'rough' not in f: a = np.asarray(Image.open(f['arm']).convert('RGB'), np.float32)[..., 1] / 255
        elif m == 'diff': a = lin(np.asarray(Image.open(f[m]).convert('RGB'), np.float32) / 255) @ np.array([.2126, .7152, .0722], np.float32)
        elif m == 'nor': a = np.asarray(Image.open(f[m]).convert('RGB'), np.float32)[..., :2] / 127.5 - 1
        else: a = np.asarray(Image.open(f[m]).convert('L'), np.float32) / 255
        cache[k] = a.astype(np.float32)
    return cache[k]


def resize(a, w, h):
    if a.ndim == 3: return np.dstack([resize(a[..., i], w, h) for i in range(a.shape[2])])
    return np.asarray(Image.fromarray(a.astype(np.float32)).resize((w, h), Image.LANCZOS if w < a.shape[1] else Image.BICUBIC))


def tiled(i, w, h, nx=1, ny=1, m='diff', shift=None):
    """A scan repeated nx by ny times over w by h pixels."""
    a = resize(load(i, m), -(-w // nx), -(-h // ny))
    a = np.tile(a, (ny, nx) + ((1,) if a.ndim == 3 else ()))[:h, :w]
    if shift is None: shift = rng.integers(0, 4096, 2)
    return np.roll(a, (int(shift[0]) % h, int(shift[1]) % w), (0, 1))


def norm(a):
    """Relative detail around 0 with unit deviation."""
    return (a - a.mean()) / (a.std() + 1e-6)


def blur(a, r, wrap=True):
    if r <= 0: return a
    pad = int(r * 3) + 1
    b = np.pad(a, pad, mode='wrap' if wrap else 'edge')
    f = np.fft.rfft2(b); fy = np.fft.fftfreq(b.shape[0])[:, None]; fx = np.fft.rfftfreq(b.shape[1])[None]
    return np.fft.irfft2(f * np.exp(-2 * (np.pi * r) ** 2 * (fx ** 2 + fy ** 2)), b.shape)[pad:-pad, pad:-pad].astype(np.float32)


def noise(w, h, r):
    return norm(blur(rng.standard_normal((h, w)).astype(np.float32), r))


def grid(w, h):
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    return (x + .5) / w, 1 - (y + .5) / h


def normal(hgt, k):
    gx = (np.roll(hgt, -1, 1) - np.roll(hgt, 1, 1)) * .5; gy = (np.roll(hgt, -1, 0) - np.roll(hgt, 1, 0)) * .5
    return np.dstack([-gx * k, gy * k])


def put(name, col, alpha, nrm, ao, hgt, **o):
    if col.ndim == 2: col = np.repeat(col[..., None], 3, 2)
    if o.get('mode') != 'color': col = np.clip(col, 0, .526)
    n = np.linalg.norm(nrm, axis=2, keepdims=True); nrm = nrm / np.maximum(n / .95, 1)
    pack.save_tile(src, name, col, np.clip(alpha, 0, 1), nrm, np.clip(ao, 0, 1), np.clip(hgt, 0, 1))
    meta[name] = o


def panels(w, h, cols, rows, scan, rep, joint, tone, grain, bond=0., flat=0):
    """Jointed panels, each cut from its own part of a scan. Returns tone, joint mask, cell ids and cell coords."""
    u, v = grid(w, h)
    cy = np.floor(v * rows).astype(int) % rows
    uu = (u * cols + bond * (cy % 2)) % cols
    cx = np.floor(uu).astype(int) % cols
    fx, fy = uu % 1, (v * rows) % 1
    dx = np.minimum(fx, 1 - fx) * w / cols; dy = np.minimum(fy, 1 - fy) * h / rows
    d = np.minimum(dx, dy)
    J = 1 - smooth(joint * .5 - .5, joint * .5 + .7, d)
    base = norm(tiled(scan, w, h, rep, rep))
    if flat: base = norm(base - blur(base, flat))
    det = np.zeros((h, w), np.float32); cid = cy * cols + cx
    for c in range(cols * rows):
        m = cid == c; s = rng.integers(0, 4096, 2)
        det[m] = np.roll(base, (s[0] % h, s[1] % w), (0, 1))[m]
    T = rng.normal(0, tone, cols * rows)[cid]
    return 1 + T + grain * det, J, cid, fx, fy, d


def satin(name, W, H, wm, hm, cols, rows, across, k=1., **o):
    """Satin aluminium cassettes: fine joints, broad soft reflections that break at each joint, a little road grime."""
    T, J, cid, fx, fy, d = panels(W, H, cols, rows, 'Metal011', 2, 1.3, opt('ptone', .025) * min(1, k + .3), .015, flat=12)
    n = cols * rows; u, v = grid(W, H)
    smudge = norm(tiled('Smear004', W, H, max(1, cols // 3), max(1, rows // 2), 'rough'))
    streak = tiled('SurfaceImperfections003', W, H, max(1, cols // 4), 1, 'alpha')
    grime = smooth(.0, .5, blur(streak, 2.5)) * opt('grime', .08) + (1 - smooth(0, 8, d)) * .04
    # reflections of the street run across the deck in broad bands; each sheet catches them a little differently
    a = opt('sheen', .22) * k
    wave = sum(g * np.sin(2 * np.pi * (f * u + ph) + .9 * v) for f, g, ph in ((1, .25, .1), (2, .45, .55), (3, .4, .3), (5, .25, .8)))
    sx = rng.normal(0, .18, n)[cid]; sy = rng.normal(0, .18, n)[cid]; so = rng.normal(0, .1, n)[cid]
    sheen = 1 + a * (wave + so + sx * (fx - .5) + sy * (fy - .5))
    col = .3 * T * np.maximum(sheen, .4) * across(v) * (1 - grime) * (1 - opt('joint', .38) * J)
    hue = .03 * wave + rng.normal(0, .012, n)[cid]
    warm = np.dstack([col * (1 + grime * .15 + hue), col, col * (1 - grime * .3 - hue)])
    rough = opt('rough', .36) + rng.normal(0, .05, n)[cid] + .04 * smudge + grime + J * .5
    bow = rng.normal(0, .025, n)[cid] * k; tx = rng.normal(0, .02, n)[cid] * k; ty = rng.normal(0, .02, n)[cid] * k
    nrm = normal(blur(1 - J, 1.0), .7) + np.dstack([tx + bow * (fx - .5) * 2, ty + bow * (fy - .5) * 2])
    put(name, warm, rough, nrm, 1 - .3 * J - .04 * (1 - smooth(0, 5, d)), 1 - J, size=[wm, hm], repeat='u', **o)


def link():
    # Soffit: ten cassettes along the span and three across, a little darker down the middle.
    satin('soffit', 1000, 360, 15, 5.4, 10, 3, lambda v: .86 + .22 * abs(v - .5) * 2, depth=.01)
    # Sloped fascia under the lip, brighter toward the lip where it catches the sky.
    satin('fascia', 1000, 96, 15, 1.2, 10, 1, lambda v: .78 + .45 * v ** 1.3)
    # Roof eave: one even course, a little darker along its lower edge.
    satin('eave', 1000, 64, 15, .8, 10, 1, lambda v: .88 + .2 * v, k=.35)

    # Ceiling inside the walkway: wide metal planks with a recessed light slot.
    W, H = 320, 320
    T, J, cid, fx, fy, d = panels(W, H, 2, 4, 'Metal011', 2, 1.8, .03, .03)
    u, v = grid(W, H)
    slot = (1 - smooth(.014, .02, abs(v - .5))) * (1 - smooth(.36, .37, abs(u - .5)))
    col = .42 * T * (1 - .45 * J)
    col = np.where(slot > .5, .52, col)
    put('ceiling', col, np.maximum(slot, .12 * (1 - J)), normal(blur(1 - J, 1), 1.0), 1 - .4 * J, 1 - J, size=[3, 3], repeat=True, glowMask='lit', rough=.5)

    # Walkway floor: granite slabs worn down the middle.
    T, J, cid, fx, fy, d = panels(256, 256, 5, 5, 'Granite002A', 3, 1.6, .05, .16)
    put('floor', .42 * T * (1 - .5 * J), .5 + .08 * noise(256, 256, 24), normal(blur(1 - J, .8), 1), 1 - .4 * J, 1 - J, size=[3, 3], repeat=True)

    # Height limit sign.
    S = 256; im = Image.new('RGB', (S, S), (196, 198, 200)); g = ImageDraw.Draw(im)
    g.ellipse((6, 6, S - 6, S - 6), fill=(178, 32, 36)); g.ellipse((34, 34, S - 34, S - 34), fill=(236, 236, 232))
    g.polygon([(108, 40), (148, 40), (128, 74)], fill=(20, 20, 22)); g.polygon([(108, 216), (148, 216), (128, 182)], fill=(20, 20, 22))
    k = (20, 20, 22)
    g.line([(92, 96), (66, 140), (104, 140)], fill=k, width=11); g.line([(94, 96), (94, 162)], fill=k, width=11)
    g.ellipse((110, 150, 123, 163), fill=k)
    g.line([(170, 101), (138, 101), (136, 126)], fill=k, width=11); g.arc((130, 118, 176, 164), -140, 150, fill=k, width=11)
    c = lin(np.asarray(im, np.float32) / 255) * .8
    put('sign', c, np.full((S, S), .4), np.zeros((S, S, 2)), np.ones((S, S)), np.ones((S, S)), size=[.7, .7], mode='color')


# Night glow up one screen band, from foot to head, fitted to the glow measured on commons-174571454 (CC0).
GLOW = [.302, .209, .122, .075, .05, .038, .033, .031, .03, .034, .041, .053, .073, .107, .138]


def lattice(X, Y, W, px, py, r, half, dens, g, shift=.5, jit=0.):
    """Upright slots on a staggered lattice; `dens` gives the share kept at each height (0..1)."""
    ncol = int(round(W / px)); nrow = int(round(3.05 / py)); px, py = W / ncol, 3.05 / nrow
    row = np.floor(Y / py); off = (row % 4) * shift
    col = np.floor(X / px + off)
    R = g.random((nrow + 1, ncol)); Q = g.random((nrow + 1, ncol)); S = g.random((nrow + 1, ncol))
    ri, ci = row.astype(int) % nrow, col.astype(int) % ncol
    dx = abs(np.mod(X / px + off, 1) - .5 - (S[ri, ci] - .5) * jit) * px
    dy = abs(np.mod(Y / py, 1) - .5 - (Q[ri, ci] - .5) * jit) * py
    d = np.hypot(dx, np.maximum(dy - half, 0))
    return (1 - smooth(r * .8, r * 1.2, d)) * (R[ri, ci] < dens((row + .5) / nrow)) * (row < nrow)


def daylight(W, H, NC, CW, HM):
    """Daylight tone up one screen band, after commons-195575784: fine mesh and staggered slots below the seam,
    plain sheet with thinning slots above it, shaded under the overhang of the band above.
    Returns the tone relative to the plain sheet, and the masks of slots, mesh and joints."""
    g = np.random.default_rng(16)
    u, v = grid(W, H); X, Y = u * NC * CW, v * HM
    seam = opt('seam', .56); mp = opt('pitch', .11); mr = opt('dot', .36)
    a, b = (X + Y) / mp, (X - Y) / mp
    dot = 1 - smooth(mr - .07, mr + .07, np.maximum(abs(np.mod(a, 1) - .5), abs(np.mod(b, 1) - .5)))
    cover = np.where(v < seam, 1 - opt('thin', .15) * smooth(.2, seam, v), .5 * (1 - smooth(seam, seam + .14, v)))
    mesh = dot * cover
    big = lattice(X, Y, NC * CW, .34, .305, opt('sr', .045), opt('sh', .06), lambda c: np.where(c < seam, opt('sd', .75) - .4 * c / seam, 0.), g, .37, opt('sj', .5))
    small = lattice(X, Y, NC * CW, .2125, .254, .024, .045, lambda c: np.where(c > seam, .6 * np.clip(1 - (c - seam) / .36, 0, 1), 0.), g, .5, .4)
    slot = np.maximum(big, small)
    fx = np.mod(X, CW); cid = np.minimum((X / CW).astype(int), NC - 1) + NC * (v > seam)
    e = np.minimum(np.minimum(fx, CW - fx), abs(Y - seam * HM))
    joint = 1 - smooth(.008, .022, e)
    sheet = 1 + g.normal(0, .025, 2 * NC)[cid]
    top = opt('top', .22)
    shade = top + (1 - top) * (1 - smooth(opt('fall', .7), 1.0, v)) ** 1.3
    shade = shade * (.8 + .2 * smooth(0, .12, v))
    # the perforated lower cassette reads as an even mid grey from the street
    low = np.where(v < seam, opt('low', .62) + .12 * v / seam, 1 - opt('soft', .15) * (1 - smooth(seam, seam + .12, v)))
    tone = sheet * shade * low * (1 - (1 - opt('mesh', .35)) * mesh)
    tone = tone * (1 - slot) + .04 * slot
    tone = tone * (1 - .45 * joint)
    # dark reveal where one band meets the next
    tone = tone * (.35 + .65 * smooth(.02, .09, Y))
    return tone, shade, slot, mesh, joint


def hongleong():
    # Perforated aluminium screen, after the pattern photographed on the Cross Street face:
    # cassettes 1.7 m wide split by a seam; dense staggered slots below it thinning upward, larger slots scattered through.
    NC, CW, HM = 6, 1.7, 3.05
    W, H = 880, 264; SS = 2; ppm = H * SS / HM
    SEAM = .58
    small = Image.new('L', (W * SS, H * SS)); big = Image.new('L', (W * SS, H * SS))
    ds, db = ImageDraw.Draw(small), ImageDraw.Draw(big)
    def slot(dr, x, y, w, h):
        X, Y, a, b = x * ppm, (HM - y) * ppm, w * ppm / 2, h * ppm / 2
        dr.rounded_rectangle((X - a, Y - b, X + a, Y + b), radius=a, fill=255)
    per = 14; px = CW / per; py = .14
    for c in range(NC):
        x0 = c * CW
        bigs = []
        for i in range(11):
            for _ in range(20):
                x = x0 + rng.uniform(.16, CW - .16); y = .18 + (HM * SEAM - .36) * rng.random() ** 1.2
                if all(abs(x - a) > .3 or abs(y - b) > .36 for a, b in bigs): bigs.append((x, y)); break
        for x, y in bigs: slot(db, x, y, .12, .23)
        for r in range(int(HM / py)):
            y = (r + .7) * py; v = y / HM
            if abs(v - SEAM) < .025 or v > .94: continue
            p = 1.0 if v < .32 else (.95 - (v - .32) / .26 * .45) if v < SEAM else .3 * (1 - (v - SEAM) / .36) ** 1.5 + .02
            for j in range(per):
                x = x0 + (j + (.25 if r % 2 else .75)) * px
                if x < x0 + .07 or x > x0 + CW - .07 or rng.random() > p * opt('dens', 1): continue
                if any(abs(x - a) < .11 and abs(y - b) < .17 for a, b in bigs): continue
                slot(ds, x, y, .065, .115)
    sm = np.asarray(small.resize((W, H), Image.BOX), np.float32) / 255
    bg = np.asarray(big.resize((W, H), Image.BOX), np.float32) / 255
    hole = np.maximum(sm, bg)
    u, v = grid(W, H)
    fx = (u * NC) % 1; cid = np.floor(u * NC).astype(int) + NC * (v > SEAM)
    dx = np.minimum(fx, 1 - fx) * W / NC; dy = np.minimum(np.minimum(v, 1 - v), abs(v - SEAM)) * H
    d = np.minimum(dx, dy); J = 1 - smooth(.4, 1.6, d)
    sheet = 1 + rng.normal(0, .03, 2 * NC)[cid] + .03 * norm(tiled('Metal011', W, H, 4, 1))
    leak = resize(load('Leaking004', 'alpha'), W, H)
    sheet = sheet * (1 - .12 * leak * (v > SEAM))
    vv = v[:, 0]; at = (np.arange(15) + .5) / 15

    def fit(mask, prof, k=1.):
        """Scale each row of a mask so that its mean follows `prof`."""
        mean = np.convolve(np.pad(mask.mean(1), 12, mode='edge'), np.ones(25) / 25, 'valid')
        return mask * (np.interp(vv, at, prof) * k / np.maximum(mean, .05))[:, None]

    # uplights at the foot, weaker downlights under the head
    along = 1 + .1 * np.cos(u * 2 * np.pi * NC * 2) + .06 * rng.normal(0, 1, NC)[np.floor(u * NC).astype(int)]
    gl = np.array(GLOW); gl = gl.mean() + (gl - gl.mean()) * opt('gcon', 1.)
    M = fit(along * (1 - .45 * sm) * (1 - .75 * bg) * (1 - .4 * J), gl)
    top = float(np.percentile(M, 99.5)); M = M / top
    print('glow for the fitted level', round(top, 3))
    # The glow keeps the fitted pattern above; only the daylight tone is redrawn.
    tone, shade, slot, mesh, joint = daylight(W, H, NC, CW, HM)
    nrm = normal(blur(1 - slot - .3 * mesh - joint, .8), .8)
    ao = 1 - .45 * slot - .12 * mesh - .3 * joint - .3 * (1 - shade)
    for name, k, gamma in (('screen', opt('alb', .3), opt('gam', 1.)), ('screen2', opt('alb2', .2), opt('gam2', 2.1))):
        A = np.minimum(k * tone ** gamma, .95)
        col = A[..., None] * np.dstack([np.ones_like(A), 1.005 - .01 * (1 - shade), 1.02 - .04 * (1 - shade)])
        put(name, col, M, nrm, ao, 1 - slot - .3 * mesh, size=[NC * CW, HM], mode='color', glowMask=True, rough=.7, repeat='u', far=True)

    # Polished grey granite cladding: upright slabs in courses of 1.525 m, a few replaced slabs of another tone.
    N = 448
    T, J, cid, fx, fy, d = panels(N, N, 6, 4, 'Granite002A', 4, 1.6, opt('gtone', .04), opt('grain', .12), flat=10)
    T = T * np.where(rng.random(24) < .08, .9, 1)[cid]
    leak = tiled('Leaking004', N, N, 1, 1, 'alpha', (0, 0))
    T = T * (1 - .1 * blur(leak, 1))
    col = .36 * T * (1 - .5 * J)
    tx = rng.normal(0, .012, 24)[cid]; ty = rng.normal(0, .012, 24)[cid]
    nrm = normal(blur(1 - J, .8), .7) + np.dstack([tx, ty])
    put('granite', col, opt('grough', .55) + rng.normal(0, .04, 24)[cid] + .04 * norm(tiled('Smear004', N, N, 2, 2, 'rough')) + J * .3, nrm, 1 - .3 * J, 1 - J, size=[6.0, 6.1], map='world', far=True)

    # Soffit panels over the shopfronts.
    N = 192
    T, J, cid, fx, fy, d = panels(N, N, 3, 3, 'Metal011', 2, 2.4, .04, .05)
    put('soffit', .42 * T * (1 - .7 * J), .5 + J, normal(blur(1 - J, 1), 1.2), 1 - .5 * J, 1 - J, size=[3.6, 3.6], map='world')


{'link': link, 'hongleong': hongleong}[sys.argv[1]]()
json.dump(meta, open(f'{src}/tiles.json', 'w'))
out = sys.argv[2]
pack.main(src, out, opt('N', 1024))
if len(sys.argv) > 3 and sys.argv[3]:
    m = json.load(open(f'{out}/sculpt.json'))
    for k in ('albedo', 'normal', 'orm'): m[k] = f'{sys.argv[3]}/{m[k]}'
    json.dump(m, open(f'{out}/sculpt.json', 'w'), indent=1)
