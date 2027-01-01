"""Author the layered planting that encloses the Heritage Gardens path of supertree-loop, s 1160-1320.
python3 layout.py site.json trees.json out.json

`site.json` is a survey in the form of dense/stands/tools/survey.ts, taken with the stands and the garden
structures in place. It also holds `moved`, the kit trees as drawn, and `hid`, one flag per stand plant inside
the surveyed box. `trees.json` lists the tree models of stands-gaps.pack.bin.
"""
import sys, os, json, math, collections
import numpy as np

_here = os.path.dirname(os.path.abspath(__file__))
STANDS = os.path.join(_here, '../../../dense/stands/tools')
ARGS = sys.argv[1:]
sys.argv = ['x', ARGS[0], os.path.join(STANDS, 'layout.json'), ARGS[2]]
_src = open(os.path.join(STANDS, 'layout2.py')).read()
exec(_src[:_src.index('# ------------------------------------------------------------------ East path')])

GAPS = json.load(open(os.path.join(STANDS, 'gaps.json')))
NAMED = {m['file'][:-4]: m for m in json.load(open(ARGS[1]))['trees']}
rng = np.random.default_rng(1230)
KINDS = []
TALL = set(GROWN) | {'areca', 'alexandra', 'oil'}
LOW.update({'lady': (2.0, 2.6)})

# ------------------------------------------------------------------ What stands here now
GONE = set(BASE['drop']) | set(BASE['more']['drop']) | set(GAPS['drop']) | set(GAPS['treeDrop'])
inbox = lambda x, z: X0 < x < X0 + N and Z0 < z < Z0 + M
OLD = [(BASE['kinds'][p[0]], p) for p in BASE['plants'] + BASE['more']['plants']] + [(GAPS['kinds'][p[0]], p) for p in GAPS['plants']]
OLD = [(k, p) for (k, p), h in zip([q for q in OLD if inbox(q[1][1], q[1][3])], D['hid']) if not h]
KIT = [t for t in D['moved'] if t['id'] not in GONE]
for t in KIT: t['loc'] = loc(t['pos'][0], t['pos'][2])
ROCKS = [(q[2], q[4], q[5]) for q in D['scat'] if q[0].startswith('scholar') and inbox(q[2], q[4])]

SOLID = cells([k for k in D['occ'] if not k.startswith(('edges', 'trellis'))]) | SIGNS
for x, z, h in ROCKS: SOLID |= np.hypot(xx - x, zz - z) < 1.2
dS = ndimage.distance_transform_edt(~SOLID)


def outv(s):
    f = FW[int(s // 2)]; return np.array([f[1], 0, -f[0]])


class Gate:
    """A moon gate court of trackside/it/trellis/layout.ts. Local x runs across the gate, z toward the approach."""
    def __init__(s, p, eye, k, depth, far, close, front, frm):
        s.o = p[[0, 2]]; f = (eye - p)[[0, 2]]; s.z = f / np.linalg.norm(f); s.x = np.array([s.z[1], -s.z[0]])
        s.k, s.D, s.F0 = k, depth, front
        s.x0, s.x1 = -4.2 * k - far, 4.2 * k + close
        s.a, s.b = frm[[0, 2]], s.at(0, front * .8)

    def at(s, x, z): return s.o + s.x * x + s.z * z

    def local(s, x, z):
        d = np.array([x, z]) - s.o; return d @ s.x, d @ s.z

    def holds(s, x, z, pad=0.):
        """Whether a point lies in the court, on its forecourt or on the walk to it."""
        u, v = s.local(x, z)
        cx, hw = (s.x0 + s.x1) / 2, (s.x1 - s.x0) / 2
        if math.hypot((u - cx) / (hw + .8 + pad), (v + s.D / 2 - .3) / (s.D / 2 + 1 + pad)) < 1: return True
        if s.x0 - .8 - pad < u < s.x1 + .8 + pad and -1.5 - pad < v < 1.5 + pad: return True
        if math.hypot(u / (3.8 * s.k + pad), (v - s.F0 * .55) / (s.F0 * .75 + 1.2 + pad)) < 1: return True
        w = s.b - s.a; q = np.array([x, z]); t = np.clip((q - s.a) @ w / (w @ w), 0, 1)
        return np.linalg.norm(q - (s.a + w * t)) < 2.6 + pad


GATES = [Gate(beside(1230, 1, 7.8), at(1203) - outv(1220) * 6, .92, 9, 1.6, .3, 3.5, beside(1224, 1, .2)),
         Gate(beside(1282, 1, 8.4), at(1257) + outv(1262) * 3, 1.05, 8, 2.0, .6, 3.0, beside(1273, 1, .2))]
incourt = lambda x, z, pad=0.: any(g.holds(x, z, pad) for g in GATES)


def ok(x, z, out=3., solid=1.3, crowd=1.5, block=2., pave=.8, sign=2.5, pad=0.):
    if not inside(x, z): return False
    c = ij(x, z)
    return OUT[c] >= out and dS[c] >= solid and dC[c] >= crowd and dB[c] >= block and dP[c] >= pave and dG[c] >= sign and not incourt(x, z, pad)


# ------------------------------------------------------------------ Sightlines
def flyer(lo=.5):
    c, s_ = math.cos(.663072), math.sin(.663072)
    pts = [(r_ * math.cos(a), r_ * math.sin(a)) for r_ in (25, 60) for a in np.linspace(lo, 3.14 - lo, 6)]
    return np.array([[1126.9 + x * c, 94 + y, -708.8 - x * s_] for x, y in pts])


def eyes(s0, s1, marks, cone=40, reach=90, start=4, step=5):
    """Rays from chase cameras, which look well into the bend."""
    out = []
    for s in np.arange(s0, s1, step):
        e = at(s + 3) + [0, 2.3, 0]
        look = at(s + 38) - e; look = look[[0, 2]] / np.linalg.norm(look[[0, 2]])
        for m in marks:
            for q in m:
                w = q - e; L = math.hypot(w[0], w[2]); v = w[[0, 2]] / L
                if v @ look < math.cos(math.radians(cone)): continue
                out.append([e[0], e[1], e[2], v[0], v[1], L, w[1] / L, reach, start])
    return np.array(out).reshape(-1, 9)


SILVER = [supertree(x, z, h, .85) for x, z, h, c in D['supertrees'] if c == 'silver']
GROVE = [supertree(x, z, h, .9) for x, z, h, c in D['supertrees'] if c == 'grove']
# Supertree crowns stay above the trees, as in the photographs, and so do the upper half of the Flyer and the
# top of Marina Bay Sands. A closed wall of trees over them reads as a lost skyline.
RAYS = np.concatenate([eyes(1150, 1200, GROVE, cone=20, reach=40, start=15), eyes(1170, 1270, [flyer(.8)], cone=36, reach=90, start=8),
                       eyes(1170, 1250, SILVER, cone=30, reach=80, start=12), eyes(1235, 1300, [mbs(140)], cone=36, reach=80, start=10)])

# ------------------------------------------------------------------ Placing
hide, models, broad, bamboo, count = [], [], [], [], collections.Counter()
mine = []


def take(test):
    """Take out standing palms `test(kind, s, side, out)` picks."""
    for k, p in OLD:
        if k in TALL:
            s, o, d = loc(p[1], p[3])
            if test(k, s, 1 if o > 0 else -1, d): hide.append([p[1], p[3]])


def dropkit(test):
    for t in KIT:
        s, o, d = t['loc']
        if test(t, s, 1 if o > 0 else -1, d): drop.append(t['id'])


def hold():
    gone = {tuple(h) for h in hide}
    for k, p in OLD:
        if (p[1], p[3]) in gone: continue
        if k in TALL: tall.append((p[1], p[3], 3.2))
        elif k == 'lady': lows.append((p[1], p[3], 1.8))
    for t in KIT:
        if t['id'] not in drop and t['height'] > 3: tall.append((t['pos'][0], t['pos'][2], 3.5 if t['form'] == 'bamboo' else max(3, t['crown'] * .45)))
    for t in GAPS['trees']:
        if inbox(t[1], t[3]): tall.append((t[1], t[3], t[5] * .5))


def clear_under(x, z, r):
    """Standing palms give way to a new trunk."""
    for k, p in OLD:
        if (k in TALL) and math.hypot(p[1] - x, p[3] - z) < r and [p[1], p[3]] not in hide:
            hide.append([p[1], p[3]])
            tall[:] = [q for q in tall if (q[0], q[1]) != (p[1], p[3])]


def tree(model, x, z, h, light=0., w=None, lift=1.2, reach=4., gap=None, lod=1.35, push=4., least=8.5, over=-4., **o):
    """Stand one tree near (x, z) under the sightlines. A negative `over` lets its crown reach over the edge."""
    m = NAMED[model]
    w = w or h * m['w'] / m['h']
    gap = gap or w * .5
    cap = lambda a, b: ceiling(RAYS, a, ground(a, b), b, w * .33)
    free_ = lambda a, b: ok(a, b, **o) and all(math.hypot(a - u, b - v) >= (gap + g) / 2 for u, v, g in mine)
    q = near(x, z, lambda a, b: free_(a, b) and cap(a, b) >= h * .97, reach)
    if not q: q = near(x, z, lambda a, b: free_(a, b) and cap(a, b) >= max(least, h * .75), reach)
    if not q: count['tree left out'] += 1; return None
    c = cap(*q)
    if c < h: w *= c / h; h = c; count['lowered'] += 1
    clear_under(*q, push)
    if model not in models: models.append(model)
    s, _, d = loc(*q)
    broad.append([models.index(model), q[0], ground(*q), q[1], h, w, m['clear'] * h / m['h'] * lift, light, s, over, lod])
    mine.append((q[0], q[1], gap)); tall.append((q[0], q[1], gap * .7))
    return broad[-1]


def tree_at(model, s, side, o, h, light=0., **k):
    p = beside(s, side, o); return tree(model, p[0], p[2], h, light, **k)


def kind(k):
    if k not in KINDS: KINDS.append(k)


def add(k, x, z, h, w, light=0., yaw=None):
    kind(k)
    return put(k, x, z, h, w, light, 0., None, yaw, 3.)


def cane(x, z, h=7.5, reach=3., **o):
    o.setdefault('out', 3.)
    q = near(x, z, lambda a, b: ok(a, b, **o) and ceiling(RAYS, a, ground(a, b), b, 2.) > h * .9 and all(math.hypot(a - u, b - v) > 2.8 for u, v, _ in mine), reach)
    if not q: count['bamboo left out'] += 1; return
    clear_under(*q, 2.5)
    bamboo.append([q[0], ground(*q), q[1], h, h * .66, loc(*q)[0]])
    mine.append((q[0], q[1], 3.)); tall.append((q[0], q[1], 3.))


def cane_at(s, side, o, h=7.5, **k):
    p = beside(s, side, o); cane(p[0], p[2], h, **k)


def mass(s0, s1, side, k='lady', h=2., rows=2, step=1.9, o0=2.2, o1=11., every=4, light=.8, **o):
    """A continuous mass behind the spectators and the planted edge."""
    opt = dict(out=1.8, solid=1., crowd=1.6, block=1., pave=.6, sign=3.); opt.update(o)
    n = 0
    for s in np.arange(s0, s1, step):
        # Start behind whoever stands here.
        back = o0
        for d in np.arange(0, 8, .5):
            p = beside(s, side, d)
            if dC[ij(p[0], p[2])] < 1.5: back = max(back, d + 2.2)
        f = next((d for d in np.arange(back, o1, .5) if ok(*beside(s, side, d)[[0, 2]], **opt)), None)
        if f is None: continue
        for r in range(rows):
            p = beside(s + r * step / 2 + rng.normal(0, .2), side, f + r * 1.4 + rng.uniform(0, .4))
            x, z = p[0], p[2]
            if not ok(x, z, **opt) or any(math.hypot(x - u, z - v) < 1.3 for u, v, _ in lows) or any(math.hypot(x - u, z - v) < 1. for u, v, _ in tall): continue
            lows.append((x, z, 1.8))
            c = at(s); w = LOW[k][1]
            hh = h * (1 + .1 * math.sin(s * .6) + rng.uniform(-.07, .07)) * (1 + .12 * r)
            add(k, x, z, hh, w * hh / LOW[k][0], light if r == 0 and n % every == 1 else 0, yaw=math.atan2(c[0] - x, c[2] - z) + rng.normal(0, .3))
        n += 1

# ------------------------------------------------------------------ Plan
# Fan palms that stood in for the broadleaf trees of the bend and the Chinese Garden give way to trees again.
take(lambda k, s, side, d: k == 'ribbon' and 1210 < s < 1325 and d < 26)
# The round-crowned kit trees among them are regrown.
dropkit(lambda t, s, side, d: 1240 < s < 1315 and d < 26 and broadleaf(t) and t['height'] > 8)
hold()
FRONT = dict(out=4.5, gap=7.5)

# Main path, s 1170-1215: shade trees among the coconut palms on the right. The left keeps its palms alone.
tree_at('tamarind-1', 1178, -1, 7.5, 13.5, .9, **FRONT)
tree_at('sea-almond-1', 1194, -1, 8, 14, 0, **FRONT)
tree_at('angsana-1', 1208, -1, 9, 14.5, .9, **FRONT)

# The outside of the bend, where the canopy survey is deepest. From s 1235 the crowns stay under the domes beyond.
for m, s, o, h, l in [('tamarind-0', 1218, 8, 14, 0), ('sea-almond-3', 1227, 8, 13, 1.), ('tembusu-3', 1236, 9, 10.5, 0), ('tamarind-1', 1244, 8, 11, .9)]:
    tree_at(m, s, -1, o, h, l, **FRONT)

# Chinese Garden on the right: trees wrap the scholar rocks and the bamboo.
for m, s, o, h, l in [('tembusu-1', 1253, 11, 11, 0), ('tamarind-0', 1261, 10, 12, 1.), ('tembusu-1', 1272, 11, 11.5, 0),
                      ('tamarind-0', 1282, 9, 14, .9), ('sea-almond-3', 1301, 9, 14.5, .9),
                      ('tamarind-1', 1311, 8, 14, 0), ('tembusu-3', 1319, 7, 12, .8)]:
    tree_at(m, s, -1, o, h, l, **FRONT)
for s, o, h in [(1256, 9, 8), (1264, 13, 8.5), (1277, 9, 8), (1286, 12, 8.5), (1296, 7.5, 8), (1306, 7.5, 8)]:
    cane_at(s, -1, o, h, out=5)

# Around the two moon gate courts on the left. The Flyer and the Supertrees show behind the first.
A, W = GATES
tree('tamarind-1', *A.at(-9, -4), 13, .9, gap=7)
tree('angsana-0', *W.at(-3, -13), 15.5, 1., gap=7)
tree('tamarind-0', *W.at(7, -12), 14, 0, gap=7)
cane(*W.at(-8.5, -4), 8)
cane(*W.at(2, -10.5), 8)
tree_at('sea-almond-1', 1306, 1, 8, 14, .9, **FRONT)
tree_at('tamarind-1', 1328, 1, 8, 14, .8, **FRONT)
tree_at('angsana-1', 1358, 1, 9, 15, .8, reach=6, **FRONT)

# Lady palms mass behind the pens on both sides of the main path.
mass(1172, 1212, 1, h=2.4, rows=2, o0=3.)
mass(1164, 1248, -1, h=2.4, rows=2, o0=3.)
mass(1246, 1266, 1, h=2.2, o0=4.)

print(dict(count), 'trees', len(broad), 'lit', sum(t[7] > 0 for t in broad), 'bamboo', len(bamboo), 'hidden', len(hide), 'dropped', len(drop),
      dict(collections.Counter(KINDS[p[0]] for p in plants)))
rnd = lambda rows, i=1: [list(p[:i]) + [round(float(v), 2) for v in p[i:]] for p in rows]
json.dump(dict(kinds=KINDS, plants=rnd(plants), models=models, trees=rnd(broad), hide=hide, drop=drop, bamboo=rnd(bamboo, 0)), open(ARGS[2], 'w'), separators=(',', ':'))
