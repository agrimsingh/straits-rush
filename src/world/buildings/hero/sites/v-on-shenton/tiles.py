"""Procedural facade tiles for V on Shenton. usage: python tiles.py <sculpt dir> <out dir> <prefix> [fin gain]"""
import json, sys, tempfile
import numpy as np
from scipy.ndimage import gaussian_filter, zoom
sys.path.insert(0, sys.argv[1])
import pack
import street_tiles

R = np.random.default_rng(7)
FIN_GAIN = float(sys.argv[4]) if len(sys.argv) > 4 else 1.0
D = tempfile.mkdtemp(); meta = {}

def noise(h, w, sy, sx):
    a = gaussian_filter(R.standard_normal((h, w)).astype(np.float32), (sy, sx), mode='wrap')
    return a / (a.std() + 1e-6)

def normals(hgt, px, depth):
    gy, gx = np.gradient(hgt * depth, px)
    n = np.dstack([-gx, gy, np.ones_like(gx)]); n /= np.linalg.norm(n, axis=2, keepdims=True)
    return n[..., :2]

def panels(name, size, cols, rows, pxm, spread, stagger=0., streak=.05, rough=.5, joint=.012, tilt=.02, ao_edge=None, wrap=True, **o):
    W, H = int(size[0] * pxm), int(size[1] * pxm)
    y, x = np.mgrid[0:H, 0:W].astype(np.float32)
    u = (x + .5) / W * cols; v = (y + .5) / H * rows
    if stagger: u = u + (np.floor(v) % 2) * stagger
    ci = np.floor(u).astype(int) % cols; ri = np.floor(v).astype(int) % rows
    fu, fv = u % 1, v % 1
    cw, ch = size[0] / cols, size[1] / rows
    du = np.minimum(fu, 1 - fu) * cw; dv = np.minimum(fv, 1 - fv) * ch; d = np.minimum(du, dv)
    t = R.normal(0, spread, (rows, cols)).clip(-2.2 * spread, 2.2 * spread)
    warm = R.normal(0, .008, (rows, cols))
    rr = R.normal(0, .05, (rows, cols))
    tx, ty = R.normal(0, tilt, (2, rows, cols))
    c = .46 * (1 + t[ri, ci])
    # faint rain streaking from each panel head and broad mottling
    st = noise(H, W, pxm * .8, pxm * .05) * .6 + noise(H, W, pxm * .3, pxm * .015) * .4
    c = c * (1 - streak * np.clip(st, 0, 3) * (1 - fv * .7)) * (1 + .015 * noise(H, W, pxm * .6, pxm * .6))
    j = np.clip((d - joint) / (1.2 / pxm), 0, 1)
    c = c * (.55 + .45 * j)
    col = np.dstack([c * (1 + warm[ri, ci]), c, c * (1 - warm[ri, ci])])
    hgt = np.clip(d / (joint * 2.5), 0, 1)
    n = normals(hgt, 1 / pxm, .003)
    bow = .5
    n[..., 0] += tx[ri, ci] + (fu - .5) * tilt * bow
    n[..., 1] += ty[ri, ci] - (fv - .5) * tilt * bow
    ao = .85 + .15 * np.clip(d / .05, 0, 1)
    if ao_edge:
        top, side, bot = ao_edge
        X, Y = (x + .5) / pxm, (y + .5) / pxm
        e = 1 - top[1] * np.exp(-Y / top[0])
        e *= 1 - side[1] * np.exp(-np.minimum(X, size[0] - X) / side[0])
        e *= 1 - bot[1] * np.exp(-(size[1] - Y) / bot[0])
        ao = ao * e
        # sky falls off under the head of the recess and beside the piers
        col = col * (.5 + .5 * e)[..., None] * 1.08
    r = np.clip(rough + rr[ri, ci] + .03 * noise(H, W, pxm * .2, pxm * .2) + (1 - j) * .2, .1, 1)
    pack.save_tile(D, name, col, r, n, ao, hgt)
    meta[name] = dict(size=list(size), **({'repeat': True} if wrap else {'map': 'uv'}), **o)

# car-park cladding: 1.5 x 2 m panels, courses offset
panels('clad', (12, 8.4), 8, 6, 64, .035, stagger=.5, streak=.02, tilt=.005, joint=.012, far=True)
# recessed bay infill: tall narrow strips with occlusion toward the frame
panels('bay', (7.8, 2.8), 6, 1, 64, .04, streak=.04, tilt=.006, joint=.014, wrap=False, ao_edge=((.7, .35), (1.3, .25), (.3, .1)))
panels('bay2', (7.8, 2.8), 6, 1, 64, .04, streak=.04, tilt=.006, joint=.014, wrap=False, ao_edge=((.7, .35), (1.3, .25), (.3, .1)))

def hextiles(name, size=(6, 4.8), pxm=60):
    W, H = int(size[0] * pxm), int(size[1] * pxm)
    y, x = np.mgrid[0:H, 0:W].astype(np.float32)
    X, Y = (x + .5) / pxm, (y + .5) / pxm
    a, b, c = .4, .3, .2; p = 4 * a - 2 * c
    nc, nr = int(round(size[0] / p)), int(round(size[1] / b))
    best = np.full((H, W), 9.); idx = np.zeros((H, W), int)
    r0 = np.floor(Y / b).astype(int)
    for dr in (-1, 0, 1, 2):
        r = r0 + dr; off = (r % 2) * p / 2
        k = np.round((X - off) / p)
        dx, dy = np.abs(X - off - k * p), np.abs(Y - r * b)
        dist = np.minimum(b - dy, ((a - dx) * b - dy * c) / np.hypot(b, c))
        m = (dist > 0) | ((dist > -1e-3) & (best > 8))
        best[m] = dist[m]; idx[m] = ((r % nr) * nc + (k.astype(int) % nc))[m]
    best[best > 8] = 0
    t = R.choice([.85, .92, .97, 1, 1.05, 1.12], nr * nc)
    col = .4 * t[idx] * (.8 + .2 * np.clip(best / .012, 0, 1)) * (1 + .03 * noise(H, W, 20, 20))
    hgt = np.clip(best / .02, 0, 1)
    pack.save_tile(D, name, np.dstack([col] * 3), .55 + .1 * (t[idx] - 1), normals(hgt, 1 / pxm, .005), .9 + .1 * hgt, hgt)
    meta[name] = dict(size=list(size), repeat=True)
hextiles('hexwall')


def lin(h):
    c = np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)], np.float32)
    return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)

def grid(W, H):
    y, x = np.mgrid[0:H, 0:W].astype(np.float32)
    return (x + .5) / W, 1 - (y + .5) / H

def soft(a, s): return gaussian_filter(a, s, mode='wrap')

# Blue fin band over the colonnade. Seen along the street the fins overlap into a dense blue field
# with a paler upstand behind their feet. Stripes stay a few texels wide so they filter cleanly.
def fins(name, n=32, per=8, H=96, pitch=.3, wd=3.4, upstand=.08, g=1.):
    W = n * per; u, v = grid(W, H)
    f = (u * n) % 1; k = np.floor(u * n).astype(int)
    jit = R.normal(0, .06, n)[k]
    fin = np.clip(1 - np.abs(f - .5) / .4, 0, 1); fin = np.clip(fin * 2.0, 0, 1)
    face = lin('#2858a0') * FIN_GAIN * g; gap = lin('#132c58') * FIN_GAIN * g; up = lin('#3e5a88') * FIN_GAIN * g
    back = np.where((v < upstand)[..., None], up, gap)
    shade = (1 + jit + .25 * (f - .5))[..., None]
    col = back * (1 - fin[..., None]) + face * shade * fin[..., None]
    ao = (1 - .35 * np.exp(-(1 - v) / .08)) * (.8 + .2 * fin)
    glow = (.25 + .75 * (1 - fin)) * (.55 + .45 * np.sin(np.pi * v)) * (v > upstand * .8)
    nrm = np.dstack([(f - .5) * .5 * fin, np.zeros_like(f)])
    pack.save_tile(D, name, soft(col, (.6, .6, 0)), soft(glow.astype(np.float32), .6), nrm, ao, fin)
    meta[name] = dict(size=[n * pitch, wd], repeat='u', mode='color', glowMask=True, rough=.6, far=True)
fins('fins')
fins('fins2', upstand=0)
fins('riser', upstand=0, g=.7)

# Balustrades: close vertical slats and horizontal louvres, with a pale handrail on top.
def balustrade(name, horiz, n=24, per=6, H=48, size=(4.8, 1.1)):
    W = n * per; u, v = grid(W, H)
    t = ((v * 8) if horiz else (u * n)) % 1
    bar = np.clip(1.6 - np.abs(t - .5) * 4, 0, 1)
    post = np.clip(1 - np.minimum((u * 3) % 1, 1 - (u * 3) % 1) * 60, 0, 1)
    rail = np.clip((v - .9) * 30, 0, 1)
    c = (.2 + .16 * bar) * (.85 + .15 * v)
    c = np.maximum(c, .4 * post); c = c * (1 - rail) + .48 * rail
    nrm = np.dstack([np.zeros_like(c) if horiz else (t - .5) * .4, (t - .5) * .6 if horiz else np.zeros_like(c)])
    glow = (1 - bar) * (1 - rail) * (.3 + .7 * v)
    pack.save_tile(D, name, soft(np.dstack([c] * 3), (.5, .5, 0)), glow, nrm, .85 + .15 * v, bar)
    meta[name] = dict(size=list(size), repeat='u', glowMask='lit', rough=.55)
balustrade('slats', False)
balustrade('louv', True)

# Horizontal louvres: the blue chamfers and the amber-lit vent slots. One storey tall.
def louvres(name, n=14, per=6, W=64, size=(1.6, 3.5), transom=.12, lit=(0, 1)):
    H = n * per; u, v = grid(W, H)
    t = (v * n) % 1
    blade = np.clip(1.5 - np.abs(t - .55) * 3.5, 0, 1)
    tr = (v < transom).astype(np.float32)
    c = (.2 + .3 * blade) * (1 - tr) + .14 * tr
    edge = np.clip(np.minimum(u, 1 - u) * 8, 0, 1)
    ao = .6 + .4 * edge
    glow = (1 - .6 * blade) * (1 - tr) * ((v > lit[0]) & (v < lit[1])) * (.5 + .5 * edge)
    nrm = np.dstack([np.zeros_like(c), (t - .5) * .8 * (1 - tr)])
    pack.save_tile(D, name, soft(np.dstack([c] * 3), (.5, .5, 0)), soft(glow.astype(np.float32), .5), nrm, ao, blade)
    meta[name] = dict(size=list(size), repeat='v', glowMask=True, rough=.55, far=True)
louvres('chamfer')
louvres('vent', n=12, size=(2, 3.5), transom=.3, lit=(.35, .95))

# Raked louvred apron under each block of flats.
def apron(name, W=192, H=96, size=(6, 2.6)):
    u, v = grid(W, H)
    t = (v * 16) % 1; blade = np.clip(1.5 - np.abs(t - .5) * 3.5, 0, 1)
    j = (u * 4) % 1; joint = np.clip(1 - np.minimum(j, 1 - j) * 40, 0, 1)
    c = (.36 + .14 * blade) * (1 - .3 * joint) * (.8 + .2 * v)
    nrm = np.dstack([np.zeros_like(c), (t - .5) * .6])
    pack.save_tile(D, name, soft(np.dstack([c] * 3), (.5, .5, 0)), .6, nrm, .75 + .25 * v, blade)
    meta[name] = dict(size=list(size), repeat='u')
apron('apron')

street_tiles.build(pack, D, meta)

json.dump(meta, open(D + '/tiles.json', 'w'))
out, pre = sys.argv[2], sys.argv[3]
pack.main(D, out, 2048)
m = json.load(open(out + '/sculpt.json'))
for k in ('albedo', 'normal', 'orm'): m[k] = pre + m[k]
json.dump(m, open(out + '/sculpt.json', 'w'), indent=1)
