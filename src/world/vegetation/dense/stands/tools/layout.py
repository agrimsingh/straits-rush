"""Author the palm stands of supertree-loop from a survey of the live site. python3 layout.py site.json out.json

The result in use is layout.json beside this file. The survey holds the route every 2 m, a 1 m grid of ground
height and flags, the dense layout, the track's own palms, solid cells, footprints and spectator positions.

Plants are [kind, x, y, z, height, crown, yaw, leanX, leanZ, uplight, roadAngle, outside].
"""
import sys, json, math
import numpy as np
from scipy import ndimage
from scipy.spatial import cKDTree

D = json.load(open(sys.argv[1]))
G = D['grid']; X0, Z0, N, M = G['X0'], G['Z0'], G['N'], G['M']
gr = np.array(G['gr']).reshape(M, N); fl = np.array(G['fl']).reshape(M, N)
R = np.array([r[:6] for r in D['route']], float)
FW = np.array([R[min(len(R) - 1, i + 2), [1, 3]] - R[max(0, i - 2), [1, 3]] for i in range(len(R))])
FW /= np.linalg.norm(FW, axis=1, keepdims=True)
RT = cKDTree(R[:, [1, 3]])
rng = np.random.default_rng(1200)
KINDS = ['bismarck', 'young', 'coconut', 'ribbon', 'lady', 'cycad', 'strap', 'silverstrap', 'shrub']
TALL = {'bismarck', 'young', 'coconut', 'ribbon'}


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
dist, idx = RT.query(np.stack([xx.ravel(), zz.ravel()], 1))
dist = dist.reshape(M, N); idx = idx.reshape(M, N)
off = (xx - R[idx, 1]) * FW[idx, 1] - (zz - R[idx, 3]) * FW[idx, 0]
OUT = dist - np.where(off > 0, R[idx, 4], R[idx, 5])
for b in D['branches']:
    b = np.array(b); d2, k = cKDTree(b[:, [0, 2]]).query(np.stack([xx.ravel(), zz.ravel()], 1))
    OUT = np.minimum(OUT, d2.reshape(M, N) - b[k, 3].reshape(M, N))
PAVED = (xx > 1030) & (xx < 1310) & (zz > -100) & (zz < 180) & ((fl & 8) == 0)
BLOCK = (fl & 39) > 0
SOLID = np.zeros((M, N), bool)
track_palms = np.array([[p['p'][0], p['p'][2]] for p in D['relight']['palms']])
TP = cKDTree(track_palms)
for k in ('pieces/supertree-solid', 'nature/nature-solid', 'nature/nature-signs'):
    for key, (lo, hi) in D['occ'].get(k, {}).items():
        x, z = map(int, key.split(',')); j, i = ij(x, z)
        if 0 <= i < N and 0 <= j < M and hi - gr[j, i] > .6 and lo - gr[j, i] < 4:
            if k.startswith('pieces') and TP.query([x, z])[0] < 1.6: continue
            SOLID[j, i] = True
for f in D['footprints']:
    if f.get('kind') == 'sign': SOLID |= np.hypot(xx - f['x'], zz - f['z']) < 1.6
for s in D['scat']:
    if s[0].startswith('scholar'): SOLID |= np.hypot(xx - s[2], zz - s[4]) < 1.5
people = np.array(D['people']).reshape(-1, 3)
CROWD = np.zeros((M, N), bool)
for x, y, z in people:
    if inside(x, z): CROWD[ij(x, z)] = True
dS, dB, dP, dC = (ndimage.distance_transform_edt(~a) for a in (SOLID, BLOCK, PAVED, CROWD))


def free(x, z, out=1.5, solid=1.2, pave=1.0, crowd=1.0, block=1.5):
    if not inside(x, z): return False
    c = ij(x, z)
    return OUT[c] >= out and dS[c] >= solid and dP[c] >= pave and dC[c] >= crowd and dB[c] >= block


plants, tall = [], []


def room(x, z, gap): return all(math.hypot(x - a, z - b) >= max(gap, g) * .5 + min(gap, g) * .5 for a, b, g in tall)


def put(kind, x, z, h, crown, light=0., lean=0., lean_to=None, yaw=None, gap=None):
    s, o, out = loc(x, z)
    c = at(s); to = np.array([c[0] - x, c[2] - z]); to /= np.linalg.norm(to) + 1e-9
    road = math.atan2(to[1], to[0])
    if lean_to is None: lean_to = road
    lx, lz = math.cos(lean_to) * lean, math.sin(lean_to) * lean
    if yaw is None: yaw = rng.uniform(0, 6.283)
    plants.append([KINDS.index(kind), x, ground(x, z), z, h, crown, yaw, lx, lz, light, road, out])
    if kind in TALL: tall.append((x, z, gap or crown * .75))
    return plants[-1]


def near(x, z, test, reach=4.):
    """Closest acceptable point to an authored one."""
    for r in np.arange(0, reach + .01, .7):
        for a in np.linspace(0, 6.283, max(1, int(r * 5)), endpoint=False):
            px, pz = x + r * math.cos(a), z + r * math.sin(a)
            if test(px, pz): return px, pz
    return None


def face_road(x, z):
    """Yaw that turns a model's +Z toward the road."""
    s, _, _ = loc(x, z); c = at(s)
    return math.atan2(c[0] - x, c[2] - z)


trees = [t for l in D['dense'] for t in l['trees']]
drop = []

# ------------------------------------------------------------------ Silver Garden
S0, S1, DEEP = 1440, 1610, 42
for t in trees:
    s, o, out = loc(t['pos'][0], t['pos'][2])
    if S0 - 10 <= s <= S1 + 5 and out < DEEP + 6 and (t.get('species') in ('bismarck', 'livistona') or (s < 1600 and out < 25)):
        drop.append(t['id'])
    elif s > 1400 and out < 60: tall.append((t['pos'][0], t['pos'][2], t['crown'] * .6))
# The track's own palms are replaced where they stand, at runtime.
for x, z in track_palms: tall.append((x, z, 4.6))


def silver_ok(x, z, gap=5.2, out=3.2): return free(x, z, out=out, solid=1.5, crowd=1.2, block=2.5) and room(x, z, gap)


# A front rank close to the path, tall enough to clear spectators and signs.
for side in (1, -1):
    s = 1452 + (4 if side < 0 else 0); k = 0
    while s < 1605:
        p = beside(s, side, rng.uniform(3.6, 6.5))
        q = near(p[0], p[2], lambda x, z: silver_ok(x, z, 5.5), 2.5)
        if q:
            put('bismarck', *q, rng.uniform(9.0, 11.2), rng.uniform(6.2, 7.0), light=1.0 if k % 3 == 0 else 0, lean=.15, lean_to=rng.uniform(0, 6.28), gap=5.6); k += 1
        s += rng.uniform(6.5, 9)
# Young palms in gaps between the mature ones, behind the spectators.
for side in (1, -1):
    for s in np.arange(1462, 1570, 13) + rng.uniform(-3, 3, len(np.arange(1462, 1570, 13))):
        p = beside(s, side, rng.uniform(9, 14))
        q = near(p[0], p[2], lambda x, z: free(x, z, out=8, solid=2, crowd=2.5, block=3) and room(x, z, 3.8), 3)
        if q: put('young', *q, rng.uniform(4.2, 5.6), rng.uniform(5.2, 6), light=.8 if rng.random() < .3 else 0, gap=3.8)
# The mass of the stand: a loose staggered grid 5-7 m apart.
cand = []
for s in np.arange(S0, S1, 6.0):
    for side in (1, -1):
        for row, o in enumerate(np.arange(9, DEEP, 5.8)):
            cand.append((s + (row % 2) * 3 + rng.normal(0, 1.2), side, o + rng.normal(0, 1.2)))
for s, side, o in cand:
    # Thin out toward the ends and the back.
    edge = min(1, (s - S0) / 25, (S1 - s) / 15) * (1 - max(0, o - 26) / 22)
    if rng.random() > edge: continue
    p = beside(s, side, o); x, z = p[0], p[2]
    if not silver_ok(x, z, 5.4, 6): continue
    if abs(ground(x, z) - p[1]) > 2.5: continue
    h = rng.uniform(7.2, 10.8) + o * .05
    put('bismarck', x, z, h, rng.uniform(6.0, 7.2), light=.8 if (o < 18 and rng.random() < .2) else 0, lean=.2, lean_to=rng.uniform(0, 6.28), gap=5.6)
# Loose grass clumps along the right edge and silver-striped drifts on the left.
for side, kind in ((-1, 'strap'), (1, 'silverstrap'), (1, 'shrub')):
    for s0 in np.arange(1455 + (8 if kind == 'shrub' else 0), 1580, 22):
        for d in np.arange(0, rng.uniform(8, 13), 1.7):
            o = (4.5 if kind == 'shrub' else 1.6) + rng.uniform(0, 1.2)
            p = beside(s0 + d, side, o)
            if free(p[0], p[2], out=1.2, solid=.8, crowd=.8 if kind != 'shrub' else 2) and room(p[0], p[2], 1.5):
                put(kind, p[0], p[2], .75 if kind == 'shrub' else .55, 2.4, light=.8 if rng.random() < .25 else 0)

# ------------------------------------------------------------------ Heritage Gardens
H0, H1 = 1140, 1330
swap = []
for t in trees:
    x, _, z = t['pos']; s, o, out = loc(x, z)
    if s > 1400 or s < 1100: continue
    sp = t.get('species')
    gone = H0 <= s <= H1 and ((sp in ('coconut', 'livistona', 'lady', 'cycad') and out < 40) or (sp in ('tamarind', 'frangipani', 'breadfruit') and 1205 < s < 1250 and o > 0 and out < 14))
    # Round-crowned trees behind the Malay Garden give way to more palms.
    if not gone and 1150 <= s <= 1256 and out < 30 and sp in ('tamarind', 'tembusu', 'mango', 'breadfruit'):
        gone = True; swap.append(t)
    if gone: drop.append(t['id'])
    elif out < 60: tall.append((x, z, max(3, t['crown'] * .55)))


def her_ok(x, z, gap=3.6, out=2.6): return free(x, z, out=out, solid=1.3, pave=.8, crowd=1.3, block=2) and room(x, z, gap)


def group(kind, s, side, o, members, lit=0):
    """An authored group: (along, outward, height) per member. Trunks lean away from the group's centre."""
    c = beside(s, side, o)
    for k, (a, b, h) in enumerate(members):
        p = beside(s + a, side, o + b)
        q = near(p[0], p[2], lambda x, z: her_ok(x, z, 3.4 if kind == 'coconut' else 3.6), 3.5)
        if not q: print('no room', kind, s, side, o, k); continue
        away = math.atan2(q[1] - c[2], q[0] - c[0]) + rng.normal(0, .4)
        _, _, out = loc(*q)
        if kind == 'coconut':
            lean = rng.uniform(1.0, 2.0) if (a or b) else rng.uniform(.6, 1.2)
            put(kind, *q, h, h * rng.uniform(.8, .88), light=1.0 if k == lit else 0, lean=lean, lean_to=away, gap=3.4)
        else:
            put(kind, *q, h, h * .6, light=.8 if k == lit else 0, lean=rng.uniform(.1, .5), lean_to=away, gap=3.6)


TRIO = [(0, 0, 10.2), (5.5, 3, 9.0), (-4.5, 4, 11.0)]
PAIR = [(0, 0, 9.8), (5, 3.5, 10.8)]
# Coconut groups on the Malay Garden side and along the main path.
for g in [(1160, 1, 8, TRIO), (1176, 1, 5.5, TRIO), (1192, 1, 6, PAIR), (1198, 1, 15, TRIO), (1212, 1, 4.5, PAIR),
          (1244, 1, 5, TRIO), (1222, 1, 16, TRIO),
          (1156, -1, 6, TRIO), (1172, -1, 4.5, TRIO), (1190, -1, 4.5, PAIR), (1206, -1, 5, PAIR), (1180, -1, 14, TRIO), (1200, -1, 13, PAIR), (1146, 1, 10, PAIR)]:
    group('coconut', *g)
# Fan palms toward the grove, in the Chinese Garden and on the lakeside approach.
for g in [(1216, -1, 6, TRIO), (1232, -1, 7, PAIR), (1242, -1, 9, TRIO), (1222, -1, 15, TRIO), (1258, -1, 12, PAIR), (1272, 1, 7, PAIR),
          (1284, -1, 8, TRIO), (1298, 1, 6, TRIO), (1304, -1, 6, TRIO), (1314, 1, 6, PAIR), (1316, -1, 8, TRIO), (1296, -1, 14, TRIO), (1268, 1, 16, PAIR)]:
    group('ribbon', *g)
for t in swap:
    x, _, z = t['pos']; s, o, out = loc(x, z)
    if 1215 < s < 1245 and o > 0: continue
    group('coconut' if s < 1235 or o > 0 else 'ribbon', s, 1 if o > 0 else -1, out, PAIR, lit=-1)
# Keep the remaining original palms further out as part of the same planting.
for t in trees:
    if t['id'] in drop and t.get('species') in ('coconut', 'livistona'):
        x, _, z = t['pos']; s, o, out = loc(x, z)
        if out > 16 and her_ok(x, z, 4.5):
            k = 'coconut' if t['species'] == 'coconut' else 'ribbon'
            put(k, x, z, max(9, t['height'] + .8), 8 if k == 'coconut' else 6, lean=.8 if k == 'coconut' else .2, lean_to=rng.uniform(0, 6.28), gap=4.5)


def pen(s, side):
    for d in (-3, -1.5, 0, 1.5, 3):
        for o in (1.5, 2.5):
            p = beside(s + d, side, o)
            if inside(p[0], p[2]) and dC[ij(p[0], p[2])] < 1.2: return True
    return False


def run(kind, s0, s1, side, step, depth, h, w, every=5):
    """A continuous band that hugs the edge and steps behind spectator pens."""
    k = every - 2; mine = []
    for s in np.arange(s0, s1, step):
        o0 = 4.6 if pen(s, side) else 1.5
        for r_ in range(depth):
            o = o0 + r_ * 1.3
            for push in (0, .8, 1.6):
                p = beside(s + rng.normal(0, .2), side, o + push)
                if any(math.hypot(p[0] - a, p[2] - b) < 1.1 for a, b in mine): continue
                if free(p[0], p[2], out=1.2, solid=1.0 if kind == 'lady' else .7, pave=.6, crowd=1.2, block=1):
                    lit = r_ == 0 and k % every == every - 1
                    if r_ == 0: k += 1
                    mine.append((p[0], p[2]))
                    put(kind, p[0], p[2], h * (1 + .1 * math.sin(s * .7) + rng.uniform(-.06, .06)) * (1 + .12 * r_), w, light=1.0 if lit else 0, yaw=face_road(p[0], p[2]) + rng.normal(0, .15)); break


run('lady', 1160, 1252, 1, 2.0, 2, 2.0, 2.6, every=5)
run('strap', 1156, 1246, -1, 1.8, 2, .6, 2.6)
run('strap', 1156, 1200, 1, 1.8, 1, .55, 2.6)
for s, side in [(1256, 1), (1262, -1), (1270, 1), (1276, -1), (1284, 1), (1290, -1), (1300, 1), (1306, -1)]:
    p = beside(s, side, 5 if pen(s, side) else 2.5)
    q = near(p[0], p[2], lambda x, z: free(x, z, out=2, solid=1.2, pave=1, crowd=1.5), 3)
    if q: put('cycad', *q, 1.4, 2.4, light=.6 if s % 4 == 0 else 0)

# ------------------------------------------------------------------ Sightlines
# Chase cameras along the route keep their view of the Singapore Flyer and the Supertrees.
def flyer():
    c, s_ = math.cos(.663072), math.sin(.663072)
    pts = [(r_ * math.cos(a), r_ * math.sin(a)) for r_ in (30, 60) for a in np.linspace(.35, 2.8, 7)]
    return np.array([[1126.9 + x * c, 94 + y, -708.8 - x * s_] for x, y in pts])


# Supertrees of the Silver Garden, seen from the Heritage Gardens.
SUPER = [(-39.8, -248.6, 30), (-44, -271.3, 25)]


def supertree(x, z, h):
    w = h * .25
    return np.array([[1217 + x + dx, 4 + h * f, 117 + z + dz] for f in (.8, .95) for dx, dz in ((0, 0), (w, 0), (-w, 0), (0, w), (0, -w))])


def rays(s0, s1, marks, cone=40, reach=60, start=2):
    """Rays from chase cameras to each mark in view: origin, unit direction on the ground, length, rise."""
    out = []
    for s in np.arange(s0, s1, 4):
        for d in (-1.5, 1.5):
            e = at(s + 4, d) + [0, 2.4, 0]
            look = at(s + 24) - e; look = look[[0, 2]] / np.linalg.norm(look[[0, 2]])
            for m in marks:
                v = m.mean(0) - e; v = v[[0, 2]] / np.linalg.norm(v[[0, 2]])
                if v @ look < math.cos(math.radians(cone)): continue
                for q in m:
                    w = q - e; L = math.hypot(w[0], w[2])
                    out.append([e[0], e[1], e[2], w[0] / L, w[2] / L, L, w[1] / L, reach, start])
    return np.array(out)


def ceiling(rays_, x, y, z, rad):
    """Tallest a crown of radius `rad` may stand here before it crosses a sightline."""
    dx, dz = x - rays_[:, 0], z - rays_[:, 2]
    t = dx * rays_[:, 3] + dz * rays_[:, 4]
    side = np.abs(dx * rays_[:, 4] - dz * rays_[:, 3])
    hit = (t > rays_[:, 8]) & (t < np.minimum(rays_[:, 5], rays_[:, 7])) & (side < rad)
    if not hit.any(): return 99.
    return float((rays_[hit, 1] + rays_[hit, 6] * t[hit] - y).min())


SILVER_RAYS = rays(1440, 1600, [flyer()], cone=34, reach=60)
HERITAGE_RAYS = rays(1150, 1260, [supertree(*q) for q in SUPER], cone=42, reach=45, start=10)
kept, lowered, removed = [], 0, 0
for p in plants:
    k = KINDS[p[0]]
    if k in ('bismarck', 'coconut', 'ribbon'):
        cap = ceiling(SILVER_RAYS if k == 'bismarck' else HERITAGE_RAYS, p[1] + p[7], p[2], p[3] + p[8], p[5] * .35)
        if cap < p[4]:
            if k == 'bismarck' and cap >= 6.8: p[4] = cap; p[5] *= .92; lowered += 1
            elif k == 'bismarck' and p[11] > 7: p[0] = KINDS.index('young'); p[4] = min(max(cap, 4.2), 5.6); p[5] = 5.2; lowered += 1
            elif k != 'bismarck' and cap >= 8.2: p[5] *= cap / p[4]; p[4] = cap; lowered += 1
            elif k != 'bismarck':
                # Step aside, out of the view.
                others = [(q[1], q[3]) for q in plants if q is not p and KINDS[q[0]] in TALL]
                ok = lambda x, z: free(x, z, out=3, solid=1.3, pave=.8, crowd=1.3, block=2) and all(math.hypot(x - a, z - b) > 3.6 for a, b in others) \
                    and ceiling(HERITAGE_RAYS, x + p[7], ground(x, z), z + p[8], p[5] * .35) >= p[4]
                q = near(p[1], p[3], ok, 8)
                if not q: removed += 1; continue
                s, _, o = loc(*q); c = at(s)
                p[1], p[2], p[3], p[10], p[11] = q[0], ground(*q), q[1], math.atan2(c[2] - q[1], c[0] - q[0]), o
                lowered += 1
            else: removed += 1; continue
    kept.append(p)
plants = kept
# The same limit for the track's own palms.
caps = []
for o in D['relight']['palms']:
    x, y, z = o['p']; c = ceiling(SILVER_RAYS, x, y, z, 2.3)
    if c < 13: caps.append([round(x, 2), round(z, 2), round(c, 2)])
# A tree whose stand-in palms found no place stays.
for t in swap:
    if not any(KINDS[p[0]] in TALL and math.hypot(p[1] - t['pos'][0], p[3] - t['pos'][2]) < 8 for p in plants): drop.remove(t['id'])
print('sightlines: lowered or moved', lowered, 'removed', removed, 'track palms capped', len(caps))

# Areas whose stock and stretch palms give way.
def band(s0, s1, o):
    L = [beside(s, 1, o) for s in np.arange(s0, s1 + 1, 8)]; Rr = [beside(s, -1, o) for s in np.arange(s0, s1 + 1, 8)]
    return [[round(float(p[0]), 1), round(float(p[2]), 1)] for p in L + Rr[::-1]]


clear = [{'what': ['trees', 'palms'], 'polygon': band(S0, S1, DEEP), 'y': [0, 12], 'all': True},
         {'what': ['palms'], 'polygon': band(H0, H1, 30), 'y': [0, 12]}]
out = {'kinds': KINDS, 'plants': [[p[0]] + [round(float(v), 2) for v in p[1:]] for p in plants], 'drop': drop, 'clear': clear, 'caps': caps}
json.dump(out, open(sys.argv[2], 'w'), separators=(',', ':'))
print({k: sum(1 for p in plants if KINDS[p[0]] == k) for k in KINDS}, 'dropped', len(drop))
