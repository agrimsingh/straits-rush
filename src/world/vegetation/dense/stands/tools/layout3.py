"""Author the broadleaf trees, palms and beds on the stretches of supertree-loop that layout.py and layout2.py
leave alone. python3 layout3.py site.json layout.json trees.json out.json

`site.json` comes from tools/survey.ts, `layout.json` is the shipped layout and `trees.json` lists the tree
models. Plants have the columns of layout2.py. Trees are [model, x, y, z, height, crown, clearance, uplight, s, keep].
"""
import sys, os, json, math
import numpy as np

# The site and placement helpers are shared with layout2.py, whose own planting follows them.
_here = os.path.dirname(os.path.abspath(__file__))
_src = open(os.path.join(_here, 'layout2.py')).read()
exec(_src[:_src.index('# ------------------------------------------------------------------ East path')])

MODELS = json.load(open(sys.argv[3]))['trees']
rng = np.random.default_rng(1100)
KINDS = KINDS + ['oil', 'areca', 'fern', 'reed']
GROWN.update({'oil': (8.4, 8.0, 6.5), 'areca': (5.4, 11.2, 8.5)})
TALL = set(GROWN)
LEAN.update({'oil': .2, 'areca': .4})
LOW.update({'fern': (.7, 2.8), 'reed': (1.4, 2.8)})
STAND_IN = {'alexandra': 'king', 'livistona': 'ribbon', 'oil': 'oil', 'coconut': 'coconut', 'foxtail': 'date'}

# Fitted garden edges (trackside/it/garden-c) hold the first metres beside the road here: (side, from, to).
EDGED = [(-1, 827, 894), (1, 876, 1079), (-1, 924, 1079)]
RS = R[idx, 0]
for side, a, b in EDGED: EDGE |= (RS >= a) & (RS < b) & (off * side > 0) & (OUT < 5.8)
dE = ndimage.distance_transform_edt(~EDGE)

GONE = set(BASE['drop']) | set(BASE.get('more', {}).get('drop', []))
OLD = [(BASE['kinds'][p[0]], p) for p in BASE['plants'] + BASE.get('more', {}).get('plants', [])]
for k, p in OLD:
    if k in TALL: tall.append((p[1], p[3], p[5] * .6))
    else: lows.append((p[1], p[3], p[5] * .6))
for o in D['relight']['palms']: tall.append((o['p'][0], o['p'][2], 4.5))


def flyer():
    c, s_ = math.cos(.663072), math.sin(.663072)
    pts = [(r_ * math.cos(a), r_ * math.sin(a)) for r_ in (30, 60) for a in np.linspace(.35, 2.8, 7)]
    return np.array([[1126.9 + x * c, 94 + y, -708.8 - x * s_] for x, y in pts])


SILVER = [supertree(x, z, h, .3) for x, z, h, c in D['supertrees'] if c == 'silver']
RAYS = np.concatenate([
    rays(250, 330, [mbs(130)], cone=28, reach=90),
    rays(250, 330, GOLDEN, cone=22, reach=60, start=20),
    rays(740, 860, CBD, cone=22, reach=130, start=20),
    rays(1000, 1080, [mbs(110)], cone=40, reach=90, start=6),
    rays(1060, 1180, [flyer()], cone=48, reach=120, start=4),
    rays(1080, 1180, SUPER, cone=26, reach=60, start=10),
    rays(1300, 1460, [flyer()], cone=48, reach=130, start=4),
    rays(1300, 1400, [mbs(110)], cone=40, reach=80, start=6),
    rays(1310, 1400, CBD, cone=30, reach=90, start=10),
    rays(1320, 1440, SILVER, cone=50, reach=110, start=4),
])

# ------------------------------------------------------------------ Broadleaf trees
# Grown models with open crowns and limbs in view. `species` below names one model or a group of them.
CAST = {'wide': ['angsana-0', 'angsana-2', 'rain-tree-3', 'fig-0', 'sea-almond-3'], 'mid': ['angsana-1', 'sea-almond-1', 'tembusu-1', 'tamarind-1', 'tembusu-3'],
        'tall': ['hura-0', 'mahogany-0', 'hura-1', 'calycophyllum-1']}
NAMED = {m['file'][:-4]: m for m in MODELS}
broad, tree_drop, used_models, recent = [], [], [], []


def model_for(species, h, w, x, z):
    best, low_ = NAMED.get(species), 1e9
    if best is None:
        for n in CAST.get(species) or sum(CAST.values(), []):
            m = NAMED[n]
            miss = abs(math.log((w / h) / (m['w'] / m['h']))) * 2.5 + abs(math.log(h / m['h']))
            again = sum(1 for a, b, f in recent if f == m['file'] and math.hypot(a - x, b - z) < 45)
            c = miss + again * 1. + rng.uniform(0, .4)
            if c < low_: best, low_ = m, c
    recent.append((x, z, best['file']))
    name = best['file'].replace('.bin', '')
    if name not in used_models: used_models.append(name)
    return used_models.index(name)


def tree(species, x, z, h, w=None, light=0., clear=None, keep=0., y=None, reach=3., exact=False, force=False, gap=None, **ok):
    """Place one broadleaf tree near (x, z), kept under the sightlines."""
    if w is None: w = h * NAMED[species]['w'] / NAMED[species]['h']
    gap = gap or w * .55
    opt = dict(out=3., solid=1.3, crowd=1.4, block=2., sign=2.5, deck=1.)
    opt.update(ok)
    q = (x, z) if exact else near(x, z, lambda a, b: free(a, b, **opt) and room(a, b, gap), reach)
    if not q: stats['no room'] += 1; return None
    y = ground(*q) if y is None else y
    cap = 99. if force else ceiling(RAYS, q[0], y, q[1], w * .35)
    if cap < h:
        if cap < max(h * .75, 8.): stats['left out'] += 1; return None
        w *= cap / h; h = cap; stats['lowered'] += 1
    s, _, _ = loc(*q)
    broad.append([model_for(species, h, w, *q), q[0], y, q[1], h, w, clear if clear is not None else h * .3, light, s, keep])
    tall.append((q[0], q[1], gap))
    return broad[-1]


def tree_at(species, s, side, o, h, w=None, light=0., **ok):
    p = beside(s, side, o)
    return tree(species, p[0], p[2], h, w, light, **ok)


def kit(s0, s1, test):
    """Kit trees still standing in a stretch that `test(t, s, side, out)` picks, nearest the road first."""
    out = []
    for t in trees:
        s, o, d = t['loc']
        if s0 <= s < s1 and t['id'] not in GONE and t['id'] not in drop and t['id'] not in tree_drop and test(t, s, 1 if o > 0 else -1, d): out.append(t)
    return sorted(out, key=lambda t: t['loc'][2])


def hold(s0, s1, gone):
    """Trees that stay keep their room."""
    ids = {t['id'] for t in gone}
    for t in trees:
        s, o, d = t['loc']
        if s0 - 30 <= s < s1 + 30 and t['id'] not in GONE and t['id'] not in ids and d < 60 and t['height'] > 3:
            tall.append((t['pos'][0], t['pos'][2], max(3, t['crown'] * .45)))
    for sp, kind, x, y, z, h, w in D['stock']:
        s, o, d = loc(x, z)
        if s0 - 20 <= s < s1 + 20 and d < 40: tall.append((x, z, max(2.5, w * .5)))


def shade(t): return broadleaf(t) and t['height'] >= 7.5


def small(t): return broadleaf(t) and t['height'] < 7.5


lit_spots = []


def rhythm(x, z, every=18., level=1.):
    """An uplight for a tree unless another lit tree stands close by."""
    if any(math.hypot(x - a, z - b) < every for a, b in lit_spots): return 0.
    lit_spots.append((x, z))
    return level * rng.uniform(.85, 1.05)


def regrow(t, k=1., every=18., reach=14., species=None, keep=0., light=None, wide=1.):
    """Stand a grown tree where a kit tree stood."""
    x, y, z = t['pos']; s, o, d = t['loc']
    h = t['height'] * k; w = t['crown'] * (h / t['height']) * wide
    sp = species or ''
    if light is None: light = rhythm(x, z, every, .8 if d < 7 else 1.) if d < reach else 0.
    elif light > 0: lit_spots.append((x, z))
    tree_drop.append(t['id'])
    return tree(sp, x, z, h, w, light, clear=t['clear'], keep=keep, y=y, exact=True, force=True, gap=max(3, w * .45))


def specimen(t, model, h, light, lift=1.25):
    """Stand a chosen model, in its own proportions and on a raised trunk, where a kit tree stood."""
    m = NAMED[model]
    q = regrow(t, k=h / t['height'], species=model, light=light, wide=m['w'] / m['h'] * t['height'] / t['crown'])
    q[6] = m['clear'] * h / m['h'] * lift
    return q


def stand(model, s, side, o, h, light=0., lift=1.25, **ok):
    """Stand a chosen model beside the route."""
    m = NAMED[model]
    return tree_at(model, s, side, o, h, None, light, clear=m['clear'] * h / m['h'] * lift, **ok)


def rise(got, most=2.5):
    """Lengthen the trunks of palms rooted below the road, so their crowns clear the bank."""
    for q in got:
        s, _, _ = loc(q[1], q[3])
        q[4] += float(np.clip(at(s)[1] - q[2], 0, most))
    return got


def swap_for(t, kind, members=PAIR, k=1., lit=1., **ok):
    """Give a kit tree's place to palms. The tree stays if none fit."""
    s, o, d = t['loc']
    got = group(kind, s, 1 if o > 0 else -1, d, members, k=k, lit=lit, **ok)
    if got: drop.append(t['id'])
    return got


def replant(t, kind=None, light=0.):
    """Stand an authored palm where a kit palm stood."""
    kind = kind or STAND_IN[t['species']]
    k = float(np.clip(t['height'] / GROWN[kind][1], .8, 1.2))
    drop.append(t['id'])
    return palm(kind, t['pos'][0], t['pos'][2], k, light, exact=True, force=True, gap=2.6)


def shore(s0, s1, side, step=2.2, kind='reed', depth=30, light_every=6, k=1., **ok):
    """Reeds along the water's edge."""
    n = 0
    for s in np.arange(s0, s1, step):
        last = None
        for o in np.arange(1., depth, .5):
            p = beside(s, side, o)
            if not inside(p[0], p[2]): break
            c = ij(p[0], p[2])
            if fl[c] & 1:
                if last is not None:
                    q = beside(s, side, last - .5)
                    if low(kind, q[0], q[2], k * rng.uniform(.85, 1.15), .8 if n % light_every == 0 else 0, reach=1.5, **dict(dict(block=.5, out=1.5, deck=0.), **ok)): n += 1
                break
            last = o


# ------------------------------------------------------------------ Shore promenade and Cloud Forest turn (s 100-300)
# Sparse broadleaf trees in the gap between the domes and an open row left of the turn. No tall palms.
A0, A1 = 100, 312
# The spreading tree on the bank below Cloud Forest stays.
gone = kit(A0, A1, lambda t, s, side, d: shade(t) and d < 20 and t['id'] != 'st-t021')
cycads = kit(A0, 302, lambda t, s, side, d: t.get('species') == 'cycad' and d > 6)
hold(A0, A1, gone)
# Trees left of the turn stand apart in a loose row; the ones crowding them go.
ROW_A = {'st-t018': ('angsana-1', 12, 1.), 'st-t058': ('tembusu-1', 11, 0), 'st-t507': ('tembusu-3', 11, 0), 'st-t017': ('angsana-0', 13, .8),
         'st-t256': ('sea-almond-3', 13, 1.), 'st-t074': ('angsana-2', 14, 0), 'st-t346': ('tamarind-1', 12, 1.)}
for t in gone:
    if t['id'] in ROW_A: specimen(t, *ROW_A[t['id']])
    else: tree_drop.append(t['id'])
# A few more trees deeper in the gap between the domes.
for sp, s, o, h, l in [('angsana-2', 160, 13, 12, 1.), ('tembusu-3', 176, 11, 10.5, 0)]:
    stand(sp, s, -1, o, h, l, out=9, block=4., gap=7)
for i, t in enumerate(cycads):
    drop.append(t['id'])
    put('sago', t['pos'][0], t['pos'][2], 2.4, 3.2, .8 if i % 2 == 0 else 0)
# Low beds with cordyline and the odd cycad behind the trackside planting.
for i, s in enumerate(np.arange(112, 192, 9)):
    q = s + rng.uniform(-2, 2)
    o = front(q, -1, 3, 12, out=3, solid=1., crowd=1.6, sign=3.)
    if o is None: continue
    bed(q, -1, ['cycad', 'cordyline', 'strap', 'shrub'] if i % 3 == 0 else ['clump', 'strap', 'cordyline', 'shrub'] if i % 3 == 1 else ['cordyline', 'strap', 'shrub', 'strap'],
        n=4, spread=3, light=.9 if i % 2 == 0 else 0, o=o)
for i, s in enumerate(np.arange(262, 312, 8)):
    bed(s + rng.uniform(-2, 2), -1, ['sago', 'cycad', 'bromeliad', 'strap'], n=4, spread=3, light=.9 if i % 2 else 0)
for i, s in enumerate(np.arange(262, 310, 10)):
    bed(s + rng.uniform(-2, 2), 1, ['clump', 'strap', 'cordyline', 'fern'], n=4, spread=3, light=.8 if i % 2 else 0, back=1.)

# ------------------------------------------------------------------ South grove edge (s 760-852)
# Feather palms in front of the wooded edge, with single lit trees among them. The lawn on the left stays open.
B0, B1 = 760, 858
gone = kit(B0, B1, lambda t, s, side, d: shade(t) and d < 21)
palms = kit(B0, B1, lambda t, s, side, d: t.get('species') in STAND_IN and d < 30)
hold(B0, B1, gone + palms)
grove_from = len(plants)
for t in palms: replant(t, light=1.)
GROVE = dict(out=4.5, event=1.2, pave=.8, gap=3.4)
# Front trees that give way to palms, and the trees kept as lit specimens.
SWAP_B = {'st-t043': ('date', PAIR), 'st-t013': ('king', PAIR), 'st-t131': ('date', PAIR), 'st-t340': ('king', PAIR),
          'st-t275': ('king', PAIR), 'st-t002': ('king', PAIR), 'st-t248': ('date', PAIR), 'st-t248+2': ('king', PAIR), 'st-t110': ('king', PAIR)}
KEEP_B = {'st-t010': ('angsana-2', 16, 1.1), 'st-t047': ('sea-almond-3', 14, 1.), 'st-t071': ('angsana-1', 15.5, .7),
          'st-t079': ('angsana-0', 16.5, 1.1), 'st-t086': ('tamarind-1', 15, 1.), 'st-t076': ('sea-almond-1', 15, .9)}
for t in gone:
    if t['id'] in SWAP_B: continue
    if t['id'] in KEEP_B: specimen(t, *KEEP_B[t['id']])
    else: regrow(t, light=0.)
for t in gone:
    if t['id'] in SWAP_B:
        kind, members = SWAP_B[t['id']]
        got = rise(swap_for(t, kind, members, k=1.3 if kind == 'date' else 1.15, force=True, **GROVE))
        if got: under(got, ('bromeliad', 'strap', 'cordyline'), 3, .9)
        else: regrow(t, light=0.)
# The floodlight mast at s 792 stays clear of fronds.
for g in [('cane', 812, -1, 8, ONE), ('king', 832, -1, 9, ONE), ('king', 805, 1, 13, PAIR),
          ('king', 836, 1, 9, PAIR), ('date', 843, 1, 8, ONE)]:
    rise(group(*g, k=1.3 if g[0] == 'date' else 1.15 if g[0] == 'king' else 1.1, lit=1., **GROVE))
for i, s in enumerate(np.arange(776, 856, 7)):
    for side in (1, -1):
        if (side > 0 and s < 806) or (side < 0 and s > 824): continue
        q = s + rng.uniform(-1.5, 1.5)
        o = front(q, side, 2, 12, out=2, solid=1., crowd=1.6, sign=3., event=1.)
        if o is None: continue
        kinds = [['clump', 'clump', 'bromeliad', 'strap'], ['clump', 'bromeliad', 'cordyline', 'strap'], ['clump', 'fern', 'strap', 'cordyline']][(i + (side > 0)) % 3]
        bed(q, side, kinds, n=4, spread=3, light=1. if (i + (side > 0)) % 2 == 0 else 0, o=o)
grove_to = len(plants)

# ------------------------------------------------------------------ Colonial Garden (s 1012-1090)
# Oil palms with rubber and nutmeg trees beside the trellis, whose legs stand 1.6 m outside the edge.
C0, C1 = 1012, 1090
KEEP = 2.2
gone = kit(C0, C1, lambda t, s, side, d: shade(t) and d < 26)
palms = kit(C0, C1, lambda t, s, side, d: t.get('species') in STAND_IN and d < 36)
hold(C0, C1, gone + palms)
for t in gone: regrow(t, every=16, keep=KEEP, k=1.15)
for t in palms: replant(t, light=.9 if t['loc'][2] < 14 else 0)
TRELLIS = dict(out=7., gap=5.)
# Marina Bay Sands shows on the left of the trellis, so most of the tall planting goes on the right.
for g in [('oil', 1034, -1, 8, ONE), ('oil', 1058, -1, 8.5, ONE), ('oil', 1084, 1, 7, PAIR), ('oil', 1084, -1, 8, ONE),
          ('oil', 1030, 1, 16, PAIR), ('oil', 1040, -1, 16, PAIR)]:
    got = group(*g, k=1.15, lit=1. if g[3] < 10 else 0, **TRELLIS)
    if g[3] < 10: under(got, ('fern', 'strap', 'bromeliad'), 4, .9)
for sp, s, side, o, h, l in [('tamarind-1', 1066, 1, 13, 13, .9), ('angsana-2', 1030, -1, 12, 14, .9),
                             ('hura-1', 1054, -1, 14, 14.5, 0), ('mahogany-0', 1082, -1, 13, 13, .9),
                             ('hura-0', 1078, 1, 18, 14, 0), ('fig-0', 1072, -1, 20, 15, 0), ('calycophyllum-1', 1020, -1, 17, 14, 0)]:
    stand(sp, s, side, o, h, l, keep=KEEP, out=7., gap=h * .5)
for i, s in enumerate(np.arange(1016, 1090, 7)):
    for side in (1, -1):
        q = s + (3 if side < 0 else 0) + rng.uniform(-1.5, 1.5)
        kinds = [['clump', 'fern', 'fern', 'strap'], ['fern', 'fern', 'bromeliad', 'strap'], ['clump', 'fern', 'cordyline', 'strap']][(i + (side > 0)) % 3]
        bed(q, side, kinds, n=4, spread=3.2, light=1. if (i + (side > 0)) % 2 == 0 else 0, o=(6.5 if q < 1080 else 2.6) + rng.uniform(0, .8))

# ------------------------------------------------------------------ Malay Garden (s 1090-1170)
# Coconut and betel nut palms over ferns, with shade trees behind.
M0, M1 = 1090, 1172
gone = kit(M0, M1, lambda t, s, side, d: shade(t) and d < 28)
# Small kit trees among the palms give way to them.
little = kit(M0, M1, lambda t, s, side, d: small(t) and d < 20)
palms = kit(M0, M1, lambda t, s, side, d: t.get('species') in STAND_IN and d < 30)
hold(M0, M1, gone + palms + little)
MALAY = dict(out=3., gap=3.4)
KEEP_M = {'st-t022': ('tamarind-1', 13.5, 1.), 'st-t023': ('angsana-2', 14, 1.), 'st-t072': ('sea-almond-3', 14, 1.15), 'st-t055': ('angsana-1', 14, 0),
          'st-t274': ('angsana-0', 14, 1.), 'st-t104': ('sea-almond-1', 14, .7)}
for t in gone:
    if t['id'] == 'st-t127': continue
    if t['id'] in KEEP_M:
        specimen(t, *KEEP_M[t['id']])
    else: regrow(t, light=0.)
for t in palms: replant(t, 'coconut' if t['loc'][2] < 12 else 'areca', light=.9 if t['loc'][2] < 12 else 0)
for t in gone:
    if t['id'] == 'st-t127' and not swap_for(t, 'coconut', PAIR, k=1.05, force=True, **MALAY): regrow(t, light=0.)
stand('sea-almond-1', 1106, -1, 21, 13.5, gap=6., reach=5.)
for g in [('coconut', 1100, -1, 10, PAIR), ('coconut', 1111, -1, 11, PAIR), ('coconut', 1124, -1, 10, PAIR), ('coconut', 1134, -1, 13, PAIR),
          ('coconut', 1146, -1, 7, PAIR), ('coconut', 1150, -1, 12, PAIR), ('areca', 1158, -1, 9, PAIR), ('coconut', 1136, 1, 5.5, ONE),
          ('areca', 1143, 1, 7, PAIR), ('coconut', 1149, 1, 12, PAIR), ('coconut', 1094, -1, 16, PAIR), ('areca', 1132, 1, 18, PAIR)]:
    got = group(*g, k=1.08 if g[0] == 'coconut' else 1., lit=1., **dict(MALAY, gap=3.2 if g[0] == 'areca' else 3.6))
    if g[3] < 12: under(got, ('fern', 'strap', 'bromeliad'), 4, .9)
for t in little:
    if not swap_for(t, 'cane' if t['loc'][2] < 10 else 'areca', ONE, lit=.8, **MALAY): drop.append(t['id'])
for i, s in enumerate(np.arange(1092, 1166, 6)):
    for side in (1, -1):
        q = s + (3 if side < 0 else 0) + rng.uniform(-1.5, 1.5)
        if side > 0 and s < 1128: continue
        o = front(q, side, 1.8, 10, out=1.8, solid=1., crowd=2., sign=3.)
        if o is None: continue
        kinds = [['fern', 'fern', 'strap', 'bromeliad'], ['fern', 'bromeliad', 'strap', 'fern'], ['clump' if o > 6 else 'fern', 'fern', 'bromeliad', 'strap']][(i + (side > 0)) % 3]
        bed(q, side, kinds, n=5, spread=3.4, light=1. if (i + (side > 0)) % 2 == 0 else 0, o=o)

# ------------------------------------------------------------------ Dragonfly Lake (s 1316-1450)
# Shade trees at the approach, Carpentaria palms and reeds by the water, single fan palms on the north shore.
L0, L1 = 1316, 1446
lake_from = len(plants)
gone = kit(L0, L1, lambda t, s, side, d: shade(t) and d < 26)
palms = kit(L0, L1, lambda t, s, side, d: t.get('species') in STAND_IN and d < 36)
hold(L0, L1, gone + palms)
KEEP_L = {'st-t052': ('angsana-0', 13, 1.1), 'st-t169': ('tamarind-1', 13, .6), 'st-t054': ('sea-almond-1', 13, 1.), 'st-t512': ('tembusu-1', 11.5, 0)}
for t in gone:
    specimen(t, *KEEP_L[t['id']])
for t in palms: replant(t, 'areca' if t['species'] == 'alexandra' else 'ribbon', light=.9 if t['loc'][2] < 12 else 0)
LAKE = dict(out=3., gap=3.2, block=1.5)
for g in [('areca', 1356, 1, 12, TRIO), ('areca', 1364, 1, 7, PAIR)]:
    group(*g, k=1., lit=1., **LAKE)
shore(1314, 1332, -1)
shore(1348, 1370, 1, depth=28)
shore(1326, 1334, 1, depth=12)
# Reeds on the bank where the crossing lands.
for i, s in enumerate(np.arange(1412, 1432, 2.4)):
    o = front(s, -1, 2, 8, out=2, solid=1., crowd=1.6, sign=3., block=1.)
    if o is not None:
        p = beside(s, -1, o + rng.uniform(0, 1))
        low('reed', p[0], p[2], rng.uniform(.8, 1.1), .8 if i % 4 == 0 else 0)
for i, s in enumerate(np.arange(1350, 1370, 5)):
    bed(s, 1, ['clump', 'reed', 'fern', 'strap'], n=4, spread=3, light=.9 if i % 2 == 0 else 0, o=6)
for i, s in enumerate(np.arange(1316, 1330, 5)):
    bed(s, 1, ['clump', 'fern', 'strap'], n=3, spread=3, light=.8 if i % 2 == 0 else 0)
for i, s in enumerate(np.arange(1418, 1444, 7)):
    bed(s, -1, ['shrub', 'strap', 'fern'], n=3, spread=3, light=.8 if i % 2 == 0 else 0, back=2.5)
lake_to = len(plants)

# ------------------------------------------------------------------ West shore promenade (s 1600-1655)
# A row of broadleaf trees along the outer side with a few fan palms among them.
W0, W1 = 1600, 1656
gone = kit(W0, W1, lambda t, s, side, d: shade(t) and d < 20)
palms = kit(W0, W1, lambda t, s, side, d: t.get('species') in STAND_IN and d < 20)
hold(W0, W1, gone + palms)
for t in gone: specimen(t, 'tembusu-3', 10.5, .6)
ROW = dict(out=2.6, block=1., crowd=1.2, solid=1.2, gap=5., reach=4.)
for sp, s, o, h, w, l in [('angsana-0', 1614, 5, 11.5, 12, 1.15), ('tamarind-0', 1632, 4, 11, 10, .5), ('angsana-1', 1651, 3.6, 10.5, 10, 1.)]:
    tree_at(sp, s, 1, o, h, w, l, **ROW)
for t in palms: replant(t, light=.8 if t['loc'][0] < 1630 else 0)
for i, s in enumerate(np.arange(1602, 1654, 7)):
    o = front(s, 1, 1.8, 6, out=1.8, solid=1., crowd=1.4, sign=3., block=1.)
    if o is None: continue
    bed(s, 1, ['shrub', 'strap', 'cordyline', 'strap'], n=3, spread=2.5, light=.8 if i % 2 == 0 else 0, o=o)

# The grove and the lake crossing have no garden light of their own, so their plants take more of the dusk sky.
for a, b in ((grove_from, grove_to), (lake_from, lake_to)):
    for p in plants[a:b]: p.append(1.3)
print(stats)
print({k: n for k in KINDS if (n := sum(1 for p in plants if KINDS[p[0]] == k))}, 'dropped', len(drop))
print('trees', len(broad), 'lit', sum(1 for t in broad if t[7] > 0), 'replaced', len(tree_drop), 'models', len(used_models))
rnd = lambda rows: [[p[0]] + [round(float(v), 2) for v in p[1:]] for p in rows]
used = sorted({p[0] for p in plants})
# King palms here grow as `alexandra`, the same palm with a shorter, muted crownshaft.
for p in plants: p[0] = used.index(p[0])
json.dump({'kinds': ['alexandra' if KINDS[k] == 'king' else KINDS[k] for k in used], 'plants': rnd(plants), 'drop': drop, 'models': used_models, 'trees': rnd(broad), 'treeDrop': tree_drop},
          open(sys.argv[4], 'w'), separators=(',', ':'))
