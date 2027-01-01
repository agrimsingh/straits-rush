"""Bakes the river shore beside river-run s 960-1850 into src/world/trackside/it/riverbank/shore.json.
Inputs: /tmp/dump.json (dump.ts) and /tmp/probe (probe.ts: occupancy of built geometry, trees)."""
import json, math, numpy as np
from PIL import Image, ImageDraw
X0, Z0, W, H = -860, -830, 760, 560
D = json.load(open('/tmp/dump.json')); S = json.load(open('/tmp/probe/survey.json'))
hi = np.fromfile('/tmp/probe/hi.bin', np.uint8).reshape(H, W); cat = np.fromfile('/tmp/probe/cat.bin', np.uint8).reshape(H, W)
bm = Image.new('L', (W, H)); d = ImageDraw.Draw(bm)
for b in D['bld']: d.polygon([(b['r'][i] - X0, b['r'][i + 1] - Z0) for i in range(0, len(b['r']), 2)], fill=255)
for e in D['edges']:
    p = e['p']; d.line([(p[i] - X0, p[i + 2] - Z0) for i in range(0, len(p), 3)], fill=128, width=max(1, int(e['w'])))
bm = np.array(bm)
T = json.load(open('src/tracks/river-run/track.json'))['meta']['river']
def bridge(x, z, m=3):
    for b in T['bridges']:
        dx, dz = b['d']; rx, rz = x - b['c'][0], z - b['c'][1]
        across = rz * dx - rx * dz; along = rx * dx + rz * dz - b.get('skew', 0) * across
        if abs(across) < b['width'] / 2 + m and abs(along) < b['half'] + 20: return True
    return False
def cell(x, z):
    i, j = int(x - X0), int(z - Z0)
    if 0 <= i < W and 0 <= j < H: return hi[j, i] / 50, cat[j, i], bm[j, i]
    return 9, 9, 255
def free(o, start):
    l = math.hypot(o['nx'], o['nz']); nx, nz = o['nx'] / l, o['nz'] / l
    r = start
    while r < 24:
        h, c, b = cell(o['x'] + nx * r, o['z'] + nz * r)
        if b == 255 or (c in (2, 3, 5) and h > 0.6) or (c == 1 and h > 2.0 and r > 2.5): return r
        if b == 128 and r > start + 2: return r
        r += 0.5
    return 24
def front(o):
    l = math.hypot(o['nx'], o['nz']); r = 0.0
    while r < 16:
        h, c, b = cell(o['x'] + o['nx'] / l * r, o['z'] + o['nz'] / l * r)
        if c in (2, 3) and h > 2.5: return r
        r += 0.25
    return 16
K = {'quay': 0, 'lowwalk': 1, 'steps': 2}
out = []
for ri, (i0, i1) in enumerate([(3330, 3578), (418, 616)]):
    r = D['runs'][ri]; st = [o for o in r['st'] if i0 <= o['i'] <= i1]
    s0 = st[0]['s']; rows = []
    for o in st:
        k = K[o['kind']]
        f = free(o, (o['d'] + 0.5) if k else 1.5)
        gap = 1 if (o['under'] or not o['open'] or bridge(o['x'], o['z']) or o['out'] < 2.5) else 0
        rows.append([round(o['x'], 2), round(o['z'], 2), round(o['nx'], 3), round(o['nz'], 3), k, round(o['d'], 2), gap, round(min(o['out'], 60), 1), f, front(o)])
    stairs = [[round(f['s'] - s0, 1), f['dir']] for f in r['stairs'] if i0 <= f['i'] <= i1]
    out.append({'s0': round(s0, 2), 'st': rows, 'stairs': stairs})
pts = [(o[0], o[1]) for r in out for o in r['st']]
trees = [[round(t[0], 1), round(t[1], 1)] for t in S['trees'] if min(math.hypot(t[0] - x, t[1] - z) for x, z in pts) < 18]
json.dump({'top': 3.95, 'banks': out, 'trees': trees}, open('src/world/trackside/it/riverbank/shore.json', 'w'), separators=(',', ':'))
for ri, r in enumerate(out):
    print('bank', ri, r['stairs'])
    for o in r['st'][::2]: print(f"  {o[0]:.0f},{o[1]:.0f} k{o[4]} gap{o[6]} out{o[7]} free{o[8]}")
print(len(trees))
