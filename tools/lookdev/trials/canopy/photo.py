"""Composes the Hokien canopy shadow mask from photographs of tree shadows.

python3 photo.py trees.json SRC OUT [--sun x,y,z] [--res 0.03] [--reach 1.4] [--dapple 1.0]
SRC holds dapple-tree*.jpg (one whole tree shadow on plain ground, trunk at the bottom) and
dapple-a.jpg, dapple-b.jpg (dapple filling the frame). OUT.png holds sunlight on the ground; OUT.json describes its frame.
"""
import sys, json, math, argparse, glob, os
import numpy as np
from PIL import Image
from scipy import ndimage as nd

ap = argparse.ArgumentParser()
ap.add_argument('trees'); ap.add_argument('src'); ap.add_argument('out')
ap.add_argument('--sun')
ap.add_argument('--res', type=float, default=0.03)
ap.add_argument('--range', default='292,512')
ap.add_argument('--half', type=float, default=16)
ap.add_argument('--reach', type=float, default=1.4)
ap.add_argument('--dapple', type=float, default=1.0)
ap.add_argument('--scale', type=float, default=1.0, help='size of the dapple photographs')
A = ap.parse_args()

J = json.load(open(A.trees))
sun = np.array([float(x) for x in A.sun.split(',')] if A.sun else J['sun']); sun /= np.linalg.norm(sun)
ax = J['axis']; F = np.array([ax['fx'], ax['fz']]); Lf = np.array([F[1], -F[0]])
GROUND = 4.0
S0, S1 = [float(x) for x in A.range.split(',')]
BOX = (295.0, 490.0, -20.0, 20.0)
L = np.array([sun[0] * F[0] + sun[2] * F[1], sun[0] * Lf[0] + sun[2] * Lf[1], sun[1]])
slope = L[:2] / L[2]; run = np.linalg.norm(slope)
down = -slope / run; side = np.array([-down[1], down[0]])
W, H = int(round((S1 - S0) / A.res)), int(round(2 * A.half / A.res))
ppm = W / (S1 - S0)

def sstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)

def grey(f): return np.asarray(Image.open(f).convert('L'), np.float32) / 255

def silhouette(f):
    """Opacity of a tree shadow, with its crown box and trunk column in pixels."""
    g = nd.gaussian_filter(grey(f), 1.2)
    lo, hi = np.percentile(g, 8), np.percentile(g, 90)
    o = sstep(.15, .65, (hi - g) / (hi - lo))
    # Close the finest speckle inside the crown, which only aliases on the road.
    o = np.maximum(o, sstep(.55, .8, nd.gaussian_filter(o, 7)))
    width = (o > .5).sum(1); rows = np.where(width > width.max() * .25)[0]
    cols = np.where((o[rows[0]:rows[-1]] > .5).sum(0) > 8)[0]
    base = np.where(o[-5] > .5)[0].mean()
    return o, (cols[0], cols[-1], rows[0], rows[-1]), base

def rank(f):
    """Dapple as an even rank field: 0 in the deepest shade, 1 in the brightest flecks."""
    g = nd.gaussian_filter(grey(f), 1.5)
    g = g - .5 * nd.gaussian_filter(g, 80)
    return (np.argsort(np.argsort(g.ravel())) / g.size).reshape(g.shape).astype(np.float32)

trees = [silhouette(f) for f in sorted(glob.glob(os.path.join(A.src, 'dapple-tree*.jpg')))]
dA, dB = rank(os.path.join(A.src, 'dapple-a.jpg')), rank(os.path.join(A.src, 'dapple-b.jpg'))

def crown(t):
    m = J['models'][t['model']]; P = np.array(m['leaf']).reshape(-1, 4)[:, :3]
    sc = t['scale']; sx = sc * t['spread']; c, s = t['rot']
    x, y, z = P[:, 0] * sx, P[:, 1] * sc, P[:, 2] * sx
    rx, rz = x * c + z * s, -x * s + z * c
    u, v = rx * F[0] + rz * F[1], rx * Lf[0] + rz * Lf[1]
    if abs(t['l']) <= 13:
        sg = -np.sign(t['l']); reach = A.reach * (.6 + .8 * ((t['seed'] * 7.7) % 1))
        v = v + sg * reach * sstep(0, 3.5, np.maximum(v * sg, 0))
    return np.stack([u, v], 1), y + t['pos'][1] - GROUND

occ = np.zeros((H, W), np.float32); wood = np.zeros((H, W), np.float32)
used = []
rng = np.random.default_rng(11)
for n, t in enumerate(J['trees']):
    if not (BOX[0] < t['s'] < BOX[1] and BOX[2] < t['l'] < BOX[3]): continue
    used.append(t)
    o, (c0, c1, r0, r1), base = trees[rng.integers(len(trees))]
    flip = rng.random() < .5
    Q, y = crown(t)
    G = Q - np.outer(y, slope)
    a, b = G @ down, G @ side
    a0, a1 = np.percentile(a, [.5, 99.5]); b0, b1 = np.percentile(b, [.5, 99.5])
    # The outline of a photograph is rounder than its box.
    ea, eb = .08 * (a1 - a0), .1 * (b1 - b0); a0 -= ea; a1 += ea; b0 -= eb; b1 += eb
    root = np.array([t['s'] - S0, t['l'] + A.half])
    R = a1 + 12
    i0, i1 = max(0, int((root[0] - R) * ppm)), min(W, int((root[0] + R) * ppm))
    j0, j1 = max(0, int((root[1] - R) * ppm)), min(H, int((root[1] + R) * ppm))
    if i1 <= i0 or j1 <= j0: continue
    jj, ii = np.mgrid[j0:j1, i0:i1].astype(np.float32)
    du, dv = (ii + .5) / ppm - root[0], (jj + .5) / ppm - root[1]
    ga, gb = du * down[0] + dv * down[1], du * side[0] + dv * side[1]
    # The crown of the photograph fills the projected crown; its trunk runs back to the root.
    fb = (gb - b0) / (b1 - b0)
    if flip: fb = 1 - fb
    px = c0 + fb * (c1 - c0); py = r1 - (ga - a0) / (a1 - a0) * (r1 - r0)
    s = nd.map_coordinates(o, [py, px], order=1, cval=0) * (ga > a0 - .3)
    occ[j0:j1, i0:i1] = np.maximum(occ[j0:j1, i0:i1], s)
    tr = .2 * t['scale']
    k = (1 - sstep(tr * .7, tr * 1.2, np.abs(gb))) * ((ga > -.2) & (ga < (a0 + a1) / 2))
    wood[j0:j1, i0:i1] = np.maximum(wood[j0:j1, i0:i1], k)

# Depth inside the combined canopy, in metres.
small = occ[::4, ::4]
inside = nd.gaussian_filter(small, 1.0) > .45
depth = nd.distance_transform_edt(inside) * 4 / ppm
depth = nd.zoom(nd.gaussian_filter(depth, 2), (H / small.shape[0], W / small.shape[1]), order=1)[:H, :W]

def tile(d, metres, stretch, seed):
    """Lays a dapple photograph over the mask in overlapping patches, each turned and shifted."""
    r = np.random.default_rng(seed); out = np.zeros((H, W), np.float32)
    n = d.shape[0]; cell = int(metres * ppm * .6)
    for j in range(0, H, cell):
        for i in range(0, W, int(cell * stretch)):
            jj, ii = np.mgrid[j:min(H, j + cell), i:min(W, i + int(cell * stretch))].astype(np.float32)
            ang = r.uniform(-.5, .5); ca, sa = math.cos(ang), math.sin(ang)
            u, v = (ii - i) / ppm / stretch, (jj - j) / ppm
            k = n / metres
            out[j:j + jj.shape[0], i:i + jj.shape[1]] = nd.map_coordinates(d, [(u * ca - v * sa) * k + r.uniform(0, n), (u * sa + v * ca) * k + r.uniform(0, n)], order=1, mode='mirror')
    return out

# Flecks are drawn out along the sun, as on real ground under a low sun.
st = 1 + .5 * (1 / L[2] - 1)
fa = tile(dA, 13 * A.scale, st, 1); fb = tile(dB, 14 * A.scale, st, 2)
nz = np.random.default_rng(5).standard_normal((H // 16 + 1, W // 16 + 1)).astype(np.float32)
nz = nd.gaussian_filter(nz, 5); nz = nd.zoom(nz / nz.std(), 16, order=1)[:H, :W]
mix = sstep(-.4, .4, nz)
f = fa * (1 - mix) + fb * mix
f = np.clip(.5 + (f - .5) / np.sqrt(mix ** 2 + (1 - mix) ** 2), 0, 1)
share = A.dapple * (.03 + .24 * (1 - sstep(.0, 2.0, depth))) * np.clip(1 + .5 * nz, .3, 1.8)
holes = sstep(1 - share - .03, 1 - share + .03, f)
vis = 1 - np.maximum(occ * (1 - holes), wood)
vis = nd.gaussian_filter(vis, .6)

Image.fromarray((np.clip(vis[::-1], 0, 1) * 255 + .5).astype(np.uint8)).save(A.out + '.png')
o = np.array([ax['x'], ax['z']]) + F * (S0 - J['axisS']) - Lf * A.half
json.dump(dict(hour=J['hour'], sun=[float(x) for x in sun], origin=o.tolist(), dir=F.tolist(), size=[S1 - S0, 2 * A.half], ground=GROUND,
               trees=[round(c, 2) for t in used for c in (t['pos'][0], t['pos'][2])]), open(A.out + '.json', 'w'))
print(A.out, W, H, len(used))
