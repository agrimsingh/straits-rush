"""Draws the small set of baked tiles for Manulife Tower and packs them with sculpt/pack.py.

usage: python tiles.py <outDir> [prefix]
"""
import json, os, sys, tempfile
import numpy as np
from PIL import Image

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../sculpt'))
import pack

rng = np.random.default_rng(8)
meta = {}
src = tempfile.mkdtemp()


def lin(h):
    c = np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)])
    return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)


def grid(w, h):
    y, x = np.mgrid[0:h, 0:w]
    return (x + .5) / w, 1 - (y + .5) / h


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def noise(h, w, n):
    a = rng.random((n, n)).astype(np.float32)
    return np.asarray(Image.fromarray(a).resize((w, h), Image.BICUBIC))


def normals(height, k):
    gy, gx = np.gradient(height)
    return np.dstack([-gx * k, gy * k]).clip(-.9, .9)


def put(name, color, alpha, height, ao=1., k=2., **o):
    meta[name] = o
    pack.save_tile(src, name, color, alpha, normals(height, k), np.ones_like(height) * ao, height)


def deck(w, h):
    """Back of a carpark deck: soffit and downstand beam above, columns, and pools of light under the fittings."""
    x, y = grid(w, h)
    col = np.ones((h, w)) * .5
    beam = smooth(.70, .73, y)
    col = col * (1 - .45 * beam)
    pillar = np.zeros((h, w))
    for c in (.18, .68):
        pillar = np.maximum(pillar, 1 - smooth(.035, .045, abs(x - c)))
    col = col * (1 - .5 * pillar)
    col *= .85 + .3 * noise(h, w, 8)
    glow = .35 + .65 * np.exp(-((y - .55) / .32) ** 2)
    for c in (.43, .93, -.07):
        glow = glow + .5 * np.exp(-((x - c) / .16) ** 2 - ((y - .62) / .2) ** 2)
    glow = glow * (1 - .55 * beam) * (1 - .7 * pillar)
    return x, y, col, np.clip(glow / 1.3, 0, 1)


# deck interior, used behind modelled openings and on its own at LOD1
x, y, col, glow = deck(360, 180)
put('deck', col[..., None] * lin('#4a5652') * 2, glow, np.ones_like(x), glowMask='lit', rough=.9, size=[6, 3], mode='color', far=True)

# the same deck behind full-height bars and a rail
x, y, col, glow = deck(360, 180)
bar = (np.mod(x * 24, 1) < .3) | (abs(y - .37) < .02)
c = np.where(bar[..., None], lin('#3a5a56'), col[..., None] * lin('#4a5652') * 2)
put('bars', c, np.where(bar, .08, glow), bar * 1., k=1., glowMask='lit', rough=.8, size=[6, 3], mode='color', far=True)

# angled teal fins over the deck
x, y, col, glow = deck(360, 180)
p = np.mod(x * 13, 1)
fin = p < .68
shade = .7 + .5 * (p / .68)
c = np.where(fin[..., None], lin('#2f6a66') * shade[..., None], col[..., None] * lin('#34403c') * 2)
put('fins', c, np.where(fin, .12, glow), np.where(fin, p / .68, 0.), ao=np.where(fin, 1., .6), k=3., glowMask='lit', rough=.5, size=[6, 3], mode='color', far=True)

# light patterned screen of the transfer floor
x, y = grid(180, 180)
cx, cy = np.mod(x * 8, 1) - .5, np.mod(y * 10, 1) - .5
hole = 1 - smooth(.22, .3, np.maximum(abs(cx), abs(cy)))
edge = smooth(0, .04, np.minimum(np.minimum(x, 1 - x), np.minimum(y, 1 - y)))
v = (.5 - .22 * hole) * (.8 + .2 * edge)
put('screen', np.repeat(v[..., None], 3, 2), .6, 1 - hole, ao=1 - .3 * hole, k=1.5, size=[3, 3.4], far=True)

json.dump(meta, open(f'{src}/tiles.json', 'w'))
out = sys.argv[1]
pack.main(src, out, 512)
if len(sys.argv) > 2:
    m = json.load(open(f'{out}/sculpt.json'))
    for k in ('albedo', 'normal', 'orm'): m[k] = f'{sys.argv[2]}/{m[k]}'
    json.dump(m, open(f'{out}/sculpt.json', 'w'), indent=1)
