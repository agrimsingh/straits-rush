"""Author the palm stands of the east path, the grove approach and the south carousel, and add them to the
layout of the Silver and Heritage gardens. python3 layout2.py site.json base.json out.json

`site.json` comes from tools/survey.ts. `base.json` is the output of tools/layout.py, or an earlier output of
this tool. Plants have the same columns as there, plus a boost to the dusk fill where no garden light reaches.
"""
import sys, json, math
import numpy as np
from scipy import ndimage
from scipy.spatial import cKDTree

D = json.load(open(sys.argv[1]))
BASE = json.load(open(sys.argv[2]))
G = D['grid']; X0, Z0, N, M = G['X0'], G['Z0'], G['N'], G['M']
gr = np.array(G['gr']).reshape(M, N); fl = np.array(G['fl']).reshape(M, N)
R = np.array([r[:6] for r in D['route']], float)
FW = np.array([R[min(len(R) - 1, i + 2), [1, 3]] - R[max(0, i - 2), [1, 3]] for i in range(len(R))])
FW /= np.linalg.norm(FW, axis=1, keepdims=True)
RT = cKDTree(R[:, [1, 3]])
rng = np.random.default_rng(900)
NEW = ['king', 'date', 'sago', 'cane', 'traveller', 'lowfan', 'clump', 'dracaena', 'bromeliad', 'cordyline']
KINDS = BASE['kinds'] + [k for k in NEW if k not in BASE['kinds']]
# Crown width and height each tall kind was grown at, and the lowest it may be cut to.
GROWN = {'king': (6.8, 12.5, 9.5), 'date': (7.6, 9.4, 7.0), 'cane': (4.8, 6.2, 4.8), 'traveller': (7.4, 7.2, 5.6),
         'lowfan': (3.5, 3.6, 3.0), 'ribbon': (5.0, 9.5, 7.0), 'bismarck': (6.6, 9.0, 7.0), 'young': (5.6, 5.0, 4.2), 'coconut': (8.2, 9.2, 8.0)}
TALL = set(GROWN)


def at(s, d=0.):
    i = min(len(R) - 2, max(0, int(s // 2))); t = (s - R[i, 0]) / 2
    p = R[i] * (1 - t) + R[i + 1] * t; f = FW[i] * (1 - t) + FW[i + 1] * t; f /= np.linalg.norm(f)
    return np.array([p[1] + f[1] * d, p[2], p[3] - f[0] * d])


def beside(s, side, o):
    i = min(len(R) - 1, int(s // 2)); return at(s, side * ((R[i, 4] if side > 0 else R[i, 5]) + o))


def loc(x, z):
    d, i = RT.query([x, z]); f = FW[i]
    off = (x - R[i, 1]) * f[1] - (z - R[i, 3]) * f[0]
    return R[i, 0], off, d - (R[i, 4] if off > 0 else R[i, 5])


def ij(x, z): return int(round(z - Z0)), int(round(x - X0))
def inside(x, z): j, i = ij(x, z); return 1 <= i < N - 1 and 1 <= j < M - 1
def ground(x, z): return float(ndimage.map_coordinates(gr, [[z - Z0], [x - X0]], order=1)[0])


zz, xx = np.mgrid[0:M, 0:N]; zz = zz + Z0; xx = xx + X0
P2 = np.stack([xx.ravel(), zz.ravel()], 1)
dist, idx = RT.query(P2)
dist = dist.reshape(M, N); idx = idx.reshape(M, N)
off = (xx - R[idx, 1]) * FW[idx, 1] - (zz - R[idx, 3]) * FW[idx, 0]
OUT = dist - np.where(off > 0, R[idx, 4], R[idx, 5])
for b in D['branches']:
    b = np.array(b); d2, k = cKDTree(b[:, [0, 2]]).query(P2)
    OUT = np.minimum(OUT, d2.reshape(M, N) - b[k, 3].reshape(M, N))
PAVED = (fl & 8) == 0
BLOCK = (fl & (1 | 2 | 4 | 64)) > 0
NOGO = (fl & 32) > 0
DECK = (fl & 128) > 0
EVENT = (fl & 256) > 0
VISTA = (fl & 512) > 0


def cells(keys, lo_=4., hi_=.6):
    A = np.zeros((M, N), bool)
    for k in keys:
        for key, (lo, hi) in D['occ'].get(k, {}).items():
            x, z = map(int, key.split(',')); j, i = ij(x, z)
            if 0 <= i < N and 0 <= j < M and hi - gr[j, i] > hi_ and lo - gr[j, i] < lo_: A[j, i] = True
    return A


SIGNS = cells([k for k in D['occ'] if 'sign' in k or 'prints' in k], 6, .3)
for f in D['footprints']:
    if f.get('kind') == 'sign' and inside(f['x'], f['z']): SIGNS[ij(f['x'], f['z'])] = True
SOLID = cells([k for k in D['occ'] if not k.startswith('edges')]) | SIGNS
for f in D['footprints']:
    if f.get('kind') != 'sign': SOLID |= np.hypot(xx - f['x'], zz - f['z']) < f['r']
# Banks and planters the trackside built along the edge.
EDGE = ndimage.binary_closing(cells(['edges/it-garden-edge'], 6, .15), iterations=1)
people = np.array(D['people']).reshape(-1, 3)
CROWD = np.zeros((M, N), bool)
for x, y, z in people:
    if inside(x, z): CROWD[ij(x, z)] = True
dS, dB, dP, dC, dE, dG, dN = (ndimage.distance_transform_edt(~a) for a in (SOLID, BLOCK, PAVED, CROWD, EDGE, SIGNS, NOGO))
trees = [t for l in D['dense'] for t in l['trees']]
beds = [b for l in D['dense'] for b in l['beds']]
for t in trees: t['loc'] = loc(t['pos'][0], t['pos'][2])
dV = ndimage.distance_transform_edt(~EVENT)
dD = ndimage.distance_transform_edt(~DECK)


def free(x, z, out=2., solid=1.2, pave=1., crowd=1.3, block=1.5, edge=1., sign=2., event=1., deck=0.):
    if not inside(x, z): return False
    c = ij(x, z)
    return (OUT[c] >= out and dS[c] >= solid and dP[c] >= pave and dC[c] >= crowd and dB[c] >= block and dE[c] >= edge
            and dG[c] >= sign and dV[c] >= event and dD[c] >= deck)


plants, tall, drop, swap = [], [], [], []


def room(x, z, gap): return all(math.hypot(x - a, z - b) >= (gap + g) * .5 for a, b, g in tall)


def put(kind, x, z, h, crown, light=0., lean=0., lean_to=None, yaw=None, gap=None):
    s, o, out = loc(x, z)
    c = at(s); to = np.array([c[0] - x, c[2] - z]); to /= np.linalg.norm(to) + 1e-9
    road = math.atan2(to[1], to[0])
    if lean_to is None: lean_to = road
    if yaw is None: yaw = rng.uniform(0, 6.283)
    plants.append([KINDS.index(kind), x, ground(x, z), z, h, crown, yaw, math.cos(lean_to) * lean, math.sin(lean_to) * lean, light, road, out])
    if kind in TALL: tall.append((x, z, gap or crown * .6))
    return plants[-1]


def near(x, z, test, reach=4.):
    """Closest acceptable point to an authored one."""
    for r in np.arange(0, reach + .01, .7):
        for a in np.linspace(0, 6.283, max(1, int(r * 5)), endpoint=False):
            px, pz = x + r * math.cos(a), z + r * math.sin(a)
            if test(px, pz): return px, pz
    return None


def facing(x, z, back=18.):
    """Yaw that turns a model's +Z toward a driver approaching it."""
    s, _, _ = loc(x, z); c = at(max(0, s - back))
    return math.atan2(c[0] - x, c[2] - z)


# ------------------------------------------------------------------ Sightlines
def mbs(lo=110, hi=185):
    """Points on the upper floors of Marina Bay Sands."""
    pts = []
    for s in np.linspace(20, 320, 7):
        a = math.radians(41.8) - s / 538
        for y in (lo, hi): pts.append([369.7 + math.cos(a) * 538, 4 + y, -288.9 + math.sin(a) * 538])
    return np.array(pts)


def tower(x, z, lo=150, hi=220, w=40):
    return np.array([[x, y, z + d] for y in (lo, hi) for d in (-w, 0, w)])


CBD = [tower(156, 384), tower(-30, 220), tower(60, 480)]


def supertree(x, z, h, lo=.7):
    w = h * .22
    return np.array([[x + dx, 4 + h * f, z + dz] for f in (lo, .95) for dx, dz in ((0, 0), (w, 0), (-w, 0), (0, w), (0, -w))])


def rays(s0, s1, marks, cone=35, reach=70, start=6):
    """Rays from chase cameras to each mark in view: origin, unit direction on the ground, length, rise."""
    out = []
    for s in np.arange(s0, s1, 5):
        for d in (-2, 2):
            e = at(s, d) + [0, 2.4, 0]
            look = at(s + 22) - e; look = look[[0, 2]] / np.linalg.norm(look[[0, 2]])
            for m in marks:
                for q in m:
                    w = q - e; L = math.hypot(w[0], w[2]); v = w[[0, 2]] / L
                    if v @ look < math.cos(math.radians(cone)): continue
                    out.append([e[0], e[1], e[2], v[0], v[1], L, w[1] / L, reach, start])
    return np.array(out).reshape(-1, 9)


def ceiling(R_, x, y, z, rad):
    """Tallest a crown of radius `rad` may stand here before it crosses a sightline."""
    if not len(R_): return 99.
    dx, dz = x - R_[:, 0], z - R_[:, 2]
    t = dx * R_[:, 3] + dz * R_[:, 4]
    side = np.abs(dx * R_[:, 4] - dz * R_[:, 3])
    hit = (t > R_[:, 8]) & (t < np.minimum(R_[:, 5], R_[:, 7])) & (side < rad)
    if not hit.any(): return 99.
    return float((R_[hit, 1] + R_[hit, 6] * t[hit] - y).min())


SUPER = [supertree(x, z, h) for x, z, h, c in D['supertrees'] if c == 'grove']
GOLDEN = [supertree(x, z, h) for x, z, h, c in D['supertrees'] if c == 'golden']
RAYS = np.concatenate([
    rays(330, 500, [mbs(130)], cone=28, reach=90),
    rays(290, 420, GOLDEN, cone=22, reach=60, start=20),
    rays(510, 640, SUPER, cone=28, reach=80, start=12),
    rays(840, 960, CBD, cone=22, reach=130, start=20),
    rays(900, 1010, [mbs(120)], cone=30, reach=90, start=10),
])
stats = {'lowered': 0, 'left out': 0, 'no room': 0}
LEAN = {'king': .3, 'date': .5, 'ribbon': .3, 'coconut': 1.2, 'bismarck': .15}


def palm(kind, x, z, k=1., light=0., away=None, reach=3.5, gap=None, force=False, exact=False, **ok):
    """Place one tall palm near (x, z), scaled by `k`, kept under the sightlines."""
    w0, h0, low = GROWN[kind]
    h, w = h0 * k, w0 * (k if kind in ('cane', 'traveller') else lerp(1, k, .6))
    gap = gap or w * .6
    opt = dict(out=2.6, solid=1.3, crowd=1.4, block=2., sign=2.5, deck=1.)
    opt.update(ok)
    test = lambda a, b: free(a, b, **opt) and room(a, b, gap)
    q = (x, z) if exact else near(x, z, test, reach)
    if not q: stats['no room'] += 1; return None
    cap = 99. if force else ceiling(RAYS, q[0], ground(*q), q[1], w * .3)
    if cap < h:
        if cap >= low: w *= lerp(1, cap / h, .6); h = cap; stats['lowered'] += 1
        else:
            q2 = near(q[0], q[1], lambda a, b: test(a, b) and ceiling(RAYS, a, ground(a, b), b, w * .3) >= low, 6)
            if not q2: stats['left out'] += 1; return None
            q = q2; cap = min(h, ceiling(RAYS, q[0], ground(*q), q[1], w * .3)); w *= lerp(1, cap / h, .6); h = cap; stats['lowered'] += 1
    if away is None: away = rng.uniform(0, 6.28)
    yaw = facing(*q) + rng.normal(0, .25) if kind == 'traveller' else None
    return put(kind, *q, h, w * rng.uniform(.95, 1.05), light, LEAN.get(kind, 0) * rng.uniform(.5, 1.3), away, yaw, gap)


def lerp(a, b, t): return a + (b - a) * t


TRIO = [(0, 0, 1.08), (4.5, 2.8, .92), (-3.8, 3.8, 1.0)]
PAIR = [(0, 0, 1.06), (4.2, 3.0, .92)]
ONE = [(0, 0, 1.0)]


def group(kind, s, side, o, members=TRIO, k=1., lit=1., **ok):
    """An authored group of (along, outward, scale). Trunks lean away from its centre; the first member is lit."""
    c = beside(s, side, o); got = []
    for a, b, m in members:
        p = beside(s + a, side, o + b)
        away = math.atan2(p[2] - c[2], p[0] - c[0]) + rng.normal(0, .4) if (a or b) else None
        q = palm(kind, p[0], p[2], k * m, lit if not got else 0, away, **ok)
        if q: got.append(q)
    return got


LOW = {'sago': (2.9, 3.6), 'clump': (2.4, 2.6), 'dracaena': (2.6, 2.6), 'bromeliad': (.67, 2.5), 'cordyline': (1.05, 2.5), 'strap': (.55, 2.5), 'shrub': (.75, 2.5), 'cycad': (1.4, 2.4)}
lows = []


def low(kind, x, z, k=1., light=0., reach=2., **ok):
    h, w = LOW[kind]
    mid = h > 2
    opt = dict(out=1.6 if mid else 1.3, solid=1. if mid else .7, pave=.8 if mid else .5, crowd=1.6 if mid else .9, block=1., edge=1. if mid else .8, sign=3. if mid else 1.5, event=1.)
    opt.update(ok)
    gap = w * (.75 if mid else .55)
    q = near(x, z, lambda a, b: free(a, b, **opt) and all(math.hypot(a - u, b - v) > (gap + g) / 2 for u, v, g in lows)
             and (not mid or all(math.hypot(a - u, b - v) > 1.4 for u, v, _ in tall)), reach)
    if not q: return None
    lows.append((q[0], q[1], gap))
    return put(kind, *q, h * k * rng.uniform(.92, 1.08), w * k, light)


def front(s, side, o0=1.5, o1=12, **ok):
    """First free depth beside the route at s."""
    for o in np.arange(o0, o1, .5):
        p = beside(s, side, o)
        if free(p[0], p[2], **ok): return o
    return None


def bed(s, side, kinds, n=5, spread=3., light=.9, o=None, back=0.):
    """An island of planting: the first kind in the middle, the rest around it, one spot lighting it."""
    if o is None:
        o = front(s, side, out=1.6, solid=1., crowd=1.6, sign=3.)
        if o is None: return
    o += back
    c = beside(s, side, o + 1)
    low(kinds[0], c[0], c[2], 1.05, light)
    for i in range(n):
        a = i * 2.4 + rng.uniform(0, .5); d = spread * (.45 + .55 * (i + 1) / n)
        p = beside(s + math.cos(a) * d * 1.3, side, o + 1 + math.sin(a) * d * .6)
        low(kinds[1 + i % (len(kinds) - 1)], p[0], p[2], rng.uniform(.85, 1.15))


def under(got, kinds=('bromeliad', 'strap'), n=4, light=.8):
    """Planting around the feet of a group."""
    for j, q in enumerate(got[:2]):
        for i in range(n):
            a = q[10] + (i - n / 2) * 1.1 + rng.normal(0, .2); d = rng.uniform(1.0, 1.8)
            low(kinds[i % len(kinds)], q[1] + math.cos(a) * d, q[3] + math.sin(a) * d, 1., light if i == 0 and j == 0 else 0, reach=1.)


def clear_out(s0, s1, test):
    """Withhold the kit trees `test(t, s, side, out)` picks; the rest keep their room."""
    for t in trees:
        s, o, out = t['loc']
        if not s0 <= s < s1 or t['id'] in drop: continue
        r = test(t, s, 1 if o > 0 else -1, out)
        if r:
            drop.append(t['id'])
            if r == 'swap': swap.append(t)


def keep_rest(s0, s1):
    for t in trees:
        s, o, out = t['loc']
        if s0 - 30 <= s < s1 + 30 and t['id'] not in drop and out < 60 and t['height'] > 3:
            tall.append((t['pos'][0], t['pos'][2], max(3, t['crown'] * .4)))
    for sp, kind, x, y, z, h, w in D['stock']:
        s, o, out = loc(x, z)
        if s0 - 20 <= s < s1 + 20 and out < 40: tall.append((x, z, max(2.5, w * .5)))


def is_palm(t): return 'palm' in t['form']


def hosts(s0, s1, kind='date', k=1.2):
    """Each lamp that hung in a removed crown gets a palm to hang in."""
    for f in D['fixes']:
        x, y, z = f['p']; s, o, out = loc(x, z)
        if not (s0 <= s < s1 and f['kind'] == 0): continue
        by = [t for t in trees if t['height'] > 6 and math.hypot(t['pos'][0] - x, t['pos'][2] - z) < 11]
        gone = [t for t in by if t['id'] in drop]
        if not gone or (f['dapple'] <= .28 and any(t['id'] not in drop and math.hypot(t['pos'][0] - x, t['pos'][2] - z) < 8 for t in by)): continue
        if f['dapple'] > .28 or out > 0: palm(kind, x, z, k, reach=4.5, force=True, gap=3.5, out=2.2, solid=1., crowd=1., edge=0., sign=1.5)


def refill(s0, s1, kind, beyond=12, **ok):
    """Stand-ins for removed trees that no group covers, and the removed palms further out."""
    for t in swap:
        x, _, z = t['pos']; s, o, out = t['loc']
        if s0 <= s < s1 and not any(math.hypot(x - a, z - b) < 6 for a, b, _ in tall): group(kind, s, 1 if o > 0 else -1, out, PAIR, lit=.5, **ok)
    for t in trees:
        s, o, out = t['loc']
        if t['id'] in drop and s0 <= s < s1 and out > beyond and is_palm(t) and t['height'] > 4:
            palm(STAND_IN.get(t['species'], kind), t['pos'][0], t['pos'][2], rng.uniform(.9, 1.05), reach=2.5, gap=3.6)


STAND_IN = {'alexandra': 'king', 'bismarck': 'bismarck', 'livistona': 'ribbon', 'cane': 'cane', 'traveller': 'traveller', 'oil': 'date', 'foxtail': 'date'}


def broadleaf(t): return not is_palm(t) and t['form'] != 'bamboo'


# ------------------------------------------------------------------ East path (s 300-518)
# Banks built by the trackside fill the first metres. Palms rise out of their backs and stand behind them.
E0, E1 = 300, 518
BANK = dict(edge=0., out=4., gap=3.8)


def east(t, s, side, out):
    sp = t.get('species')
    # The dense clumps on the right before the Canopy screen a bare wall.
    if side < 0 and 455 < s < 480: return False
    if sp in ('livistona', 'cane'): return out < 30
    if sp == 'cycad': return 6 < out < 20
    if broadleaf(t):
        if side > 0 and 345 < s < 480 and out < 10: return 'swap'
    return False


clear_out(E0, E1, east); keep_rest(E0, E1)
hosts(E0, E1)
# Left: feather palms and fan palms over the song of India.
for g in [('date', 352, 1, 7, PAIR), ('cane', 362, 1, 5.5, PAIR), ('ribbon', 370, 1, 6, TRIO), ('date', 382, 1, 7, PAIR),
          ('cane', 390, 1, 7, ONE), ('date', 398, 1, 7.5, TRIO), ('ribbon', 410, 1, 7.5, PAIR), ('cane', 418, 1, 7, PAIR),
          ('date', 428, 1, 7, TRIO), ('ribbon', 440, 1, 6, PAIR), ('cane', 447, 1, 5.5, ONE), ('date', 456, 1, 6.5, TRIO),
          ('cane', 467, 1, 6, PAIR), ('ribbon', 478, 1, 7, TRIO), ('date', 492, 1, 7, PAIR), ('ribbon', 506, 1, 6, TRIO),
          ('king', 366, 1, 14, TRIO), ('king', 404, 1, 15, TRIO), ('ribbon', 420, 1, 14, PAIR), ('king', 444, 1, 15, TRIO), ('ribbon', 470, 1, 14, PAIR)]:
    group(*g, **BANK)
# Right: cycads and low palms under the dome and the hotel, taller palms toward the Canopy.
for g in [('lowfan', 330, -1, 8, PAIR), ('cane', 343, -1, 7, ONE), ('lowfan', 412, -1, 7, PAIR), ('cane', 424, -1, 7, PAIR),
          ('cane', 447, -1, 6, PAIR), ('ribbon', 494, -1, 10, TRIO), ('date', 506, -1, 10, PAIR)]:
    group(*g, **BANK)
refill(E0, E1, 'date', **BANK)
for i, s in enumerate(np.arange(316, 470, 8)):
    bed(s + rng.uniform(-2, 2), -1, ['sago', 'cycad', 'bromeliad', 'sago', 'bromeliad'], n=4, spread=3, light=1. if i % 2 else 0)
for i, s in enumerate(np.arange(346, 512, 12)):
    bed(s + rng.uniform(-2, 2), 1, ['dracaena', 'strap', 'cordyline', 'cycad'], n=4, spread=3, light=.8 if i % 2 else 0, back=1.5)

# ------------------------------------------------------------------ Grove approach (s 518-760)
G0, G1 = 518, 760
GROVE = dict(out=4.5, event=1.2, pave=.8, gap=3.2)


def grove(t, s, side, out):
    sp = t.get('species')
    if sp in STAND_IN: return out < 60
    if sp in ('lady', 'cycad'): return out < 25
    # A few broad crowns on the left give way to more palms; the canopy behind stays.
    if broadleaf(t) and side > 0 and 540 < s < 630 and out < 11: return 'swap'
    return False


clear_out(G0, G1, grove); keep_rest(G0, G1)
grove_from = len(plants)
# The palms that frame the approach keep their places.
n = 0
for t in sorted(trees, key=lambda t: t['loc'][2]):
    s, o, out = t['loc']
    if t['id'] in drop and G0 <= s < G1 and t.get('species') in STAND_IN:
        kind = STAND_IN[t['species']]
        k = float(np.clip(t['height'] / GROWN[kind][1], .8, 1.2))
        lit = 1.3 if kind == 'bismarck' and out < 22 else 1. if out < 14 and n % 3 == 0 else 0
        n += out < 14
        palm(kind, t['pos'][0], t['pos'][2], k, lit, exact=True, force=True, gap=2.6)
# Fuller stands of slender king palms, with broader feather palms in front.
for g in [('king', 530, 1, 9, TRIO), ('date', 546, 1, 8, PAIR), ('king', 560, 1, 10, PAIR), ('date', 570, 1, 9, PAIR),
          ('king', 580, 1, 14, PAIR), ('date', 588, 1, 10, PAIR), ('king', 534, -1, 10, TRIO),
          ('lowfan', 627, 1, 10, PAIR), ('lowfan', 550, -1, 7, PAIR), ('lowfan', 580, -1, 5, PAIR)]:
    group(*g, **GROVE)
for g in [('bismarck', 621, 1, 9, PAIR), ('bismarck', 630, 1, 11, TRIO), ('bismarck', 640, 1, 15, PAIR), ('bismarck', 652, 1, 22, TRIO)]:
    group(*g, lit=1.4, **GROVE)
refill(G0, G1, 'date', beyond=99, **GROVE)
for i, s in enumerate(np.arange(522, 630, 6)):
    for side in (1, -1):
        q = s + rng.uniform(-1.5, 1.5)
        o = front(q, side, 2, 10, out=2, solid=1., crowd=1.6, sign=3., event=1.)
        if o is None: continue
        bed(q, side, ['clump', 'clump', 'cordyline', 'strap'] if side > 0 else ['clump', 'bromeliad', 'cycad', 'strap'], n=3, spread=2.5, light=1. if (i + (side > 0)) % 2 == 0 else 0, o=o)

grove_to = len(plants)

# ------------------------------------------------------------------ South carousel (s 852-1012)
C0, C1 = 852, 1012
CAR = dict(out=3., gap=3.8)


def carousel(t, s, side, out):
    sp = t.get('species')
    if sp in STAND_IN: return out < 40
    if sp == 'cycad': return out < 20
    if broadleaf(t) and out < (15 if side > 0 and 945 < s < 985 else 12): return 'swap'
    return False


clear_out(C0, C1, carousel); keep_rest(C0, C1)
hosts(C0, C1)
# Outside of the bend: date palms in pairs and trios, as along the path south of the grove.
for g in [('date', 860, 1, 8, PAIR), ('date', 878, 1, 4.5, TRIO), ('cane', 890, 1, 6, ONE), ('date', 900, 1, 4.5, TRIO),
          ('traveller', 912, 1, 7, ONE), ('date', 920, 1, 4.5, TRIO), ('date', 934, 1, 5, PAIR), ('date', 944, 1, 4.5, TRIO),
          ('traveller', 955, 1, 7, ONE), ('date', 965, 1, 5.5, TRIO), ('cane', 978, 1, 6.5, ONE), ('date', 988, 1, 5.5, TRIO),
          ('date', 1004, 1, 5.5, PAIR),
          ('king', 868, 1, 12, TRIO), ('king', 892, 1, 12, TRIO), ('king', 910, 1, 12, TRIO), ('date', 930, 1, 12, PAIR),
          ('king', 952, 1, 12, TRIO), ('date', 976, 1, 12, TRIO), ('king', 996, 1, 12, TRIO)]:
    got = group(*g, **CAR)
    if g[3] < 10: under(got, ('bromeliad', 'strap', 'cordyline'), 3, .9)
# Inside: traveller's palms and cane clumps framing the view to the hotel.
for g in [('date', 862, -1, 6, PAIR), ('traveller', 878, -1, 9, ONE), ('date', 890, -1, 8, PAIR), ('cane', 936, -1, 5, ONE),
          ('date', 946, -1, 4.5, TRIO), ('traveller', 966, -1, 6.5, ONE), ('date', 975, -1, 4.5, TRIO), ('cane', 990, -1, 6, ONE),
          ('date', 1000, -1, 4.5, TRIO), ('king', 870, -1, 14, TRIO), ('king', 942, -1, 12, TRIO), ('date', 968, -1, 12, PAIR), ('king', 992, -1, 12, TRIO)]:
    got = group(*g, **CAR)
    if g[3] < 10: under(got, ('bromeliad', 'strap'), 4, 1.)
refill(C0, C1, 'date', **CAR)
for i, s in enumerate(np.arange(858, 1012, 9)):
    for side in (1, -1):
        q = s + (4.5 if side < 0 else 0) + rng.uniform(-2.5, 2.5)
        kinds = [['clump', 'clump', 'bromeliad', 'strap'], ['sago', 'bromeliad', 'cordyline', 'strap'], ['clump', 'cycad', 'strap', 'cordyline']][(i + (side > 0)) % 3]
        bed(q, side, kinds, n=4, spread=3.2, light=1. if (i + (side > 0)) % 2 == 0 else 0, back=rng.uniform(0, 1.2))

# A tree whose stand-in palms found no place stays.
for t in swap:
    if not any(math.hypot(p[1] - t['pos'][0], p[3] - t['pos'][2]) < 8 for p in plants if KINDS[p[0]] in TALL): drop.remove(t['id'])
print(stats)
print({k: n for k in KINDS if (n := sum(1 for p in plants if KINDS[p[0]] == k))}, 'dropped', len(drop))
# The grove has no garden light of its own, so its palms take more of the dusk sky.
for p in plants[grove_from:grove_to]: p.append(1.7 if KINDS[p[0]] == 'bismarck' else 1.3)
out = dict(BASE, kinds=KINDS, more={'plants': [[p[0]] + [round(float(v), 2) for v in p[1:]] for p in plants], 'drop': drop})
json.dump(out, open(sys.argv[3], 'w'), separators=(',', ':'))
