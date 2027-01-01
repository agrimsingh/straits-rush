"""Lay out the palm rows beside marina-night from a site survey (tools/survey.ts).

python3 layout.py site.json ../layout.json

Bayfront Link: three rows of coconut palms about 13-16 m tall over clipped hedges, one along the event
ground, one in the median and one before the convention centre (kartaview-1881235305, -1881308073,
-1881234857-f351, mapillary-869030845550190). Olympic Walk: a single row of royal palms in tree pits
(mapillary-452394823277841, -723856792043468).
"""
import json, math, sys
import numpy as np

site = json.load(open(sys.argv[1]))
rng = np.random.default_rng(2450)
R = np.array([r[:6] for r in site['route']])
edges = {e['id']: e for e in site['edges']}
KINDS = ['coconut', 'royal', 'hedge', 'redhedge', 'strap']
plants, clear = [], []


def unit(v):
    v = np.asarray(v, float)
    return v / np.linalg.norm(v)


def circuit(p):
    d = np.hypot(R[:, 1] - p[0], R[:, 3] - p[1]) - R[:, 4]
    i = int(d.argmin())
    return math.atan2(R[i, 3] - p[1], R[i, 1] - p[0]), max(0.0, float(d[i]))


def add(kind, p, h, w, yaw=None, lean=(0, 0), up=0.0, y=4.0):
    road, out = circuit(p)
    yaw = rng.uniform(0, 6.283) if yaw is None else yaw
    plants.append([KINDS.index(kind), *[round(float(v), 2) for v in (p[0], y, p[1], h, w, yaw, lean[0], lean[1], up, road, out)]])


class Line:
    def __init__(self, pts):
        self.p = np.asarray(pts, float)
        self.c = np.r_[0, np.cumsum(np.linalg.norm(np.diff(self.p, axis=0), axis=1))]
        self.len = self.c[-1]

    def at(self, s, off=0.0):
        """Point s metres along and `off` to the right of travel (x east, z south), and the direction there."""
        i = int(np.clip(np.searchsorted(self.c, s) - 1, 0, len(self.p) - 2))
        d = unit(self.p[i + 1] - self.p[i])
        return self.p[i] + d * (s - self.c[i]) + np.array([-d[1], d[0]]) * off, d


def road(i, rev=False):
    p = np.array(edges[i]['pts']).reshape(-1, 3)[:, [0, 2]]
    return p[::-1] if rev else p


def along(d):
    """Yaw that lays a model's X axis along d."""
    return math.atan2(-d[1], d[0])


def coconut(p, toward, h, w=8.4, lean=0.7, up=0.0):
    a = math.atan2(toward[1], toward[0]) + rng.normal(0, 0.7)
    l = lean * rng.uniform(0.4, 1.3)
    H = h + np.clip(rng.normal(0, 1.0), -1.5, 1.8)
    W = min(w * rng.uniform(0.92, 1.08), H / 1.85)
    add('coconut', p, H, W, lean=(math.cos(a) * l, math.sin(a) * l), up=up)


def hedge(kind, line, s0, s1, off, h=0.8, y=4.0):
    n = max(1, round((s1 - s0) / 3.0))
    step = (s1 - s0) / n
    for k in range(n):
        p, d = line.at(s0 + (k + 0.5) * step, off)
        add(kind, p, h * rng.uniform(0.95, 1.05), step * 1.05, yaw=along(d), y=y)


def band(line, s0, s1, o0, o1, what):
    ss = np.linspace(s0, s1, max(2, int((s1 - s0) / 8) + 1))
    poly = [line.at(s, o0)[0] for s in ss] + [line.at(s, o1)[0] for s in ss[::-1]]
    clear.append({'what': what, 'polygon': [[round(float(v), 1) for v in q] for q in poly]})


# Bayfront Link, running from the waterfront toward Bayfront Avenue.
south = Line(np.r_[road(3208, True)[3:], road(739, True)[1:]])
north = Line(np.r_[road(3638), road(3896)[1:], road(1297)[1:]])
split = Line(road(3208, True)[3:]).len  # where the two carriageways part

# Edge of the event ground: one close row over a green hedge.
s0, s1 = 6.0, south.len - 16
s = s0 + 2
while s < s1:
    off = 5.0 if s < split else 6.3
    near = s > south.len - 50  # the end beside the circuit, seen up close
    p, d = south.at(s + rng.normal(0, 0.7), off + rng.normal(0, 0.25))
    coconut(p, (d[1], -d[0]), 15.5 if near else 14.8, 7.6, lean=1.4)
    s += (8.5 if near else 7.5) * rng.uniform(0.88, 1.15)
hedge('hedge', south, s0, split - 2, 5.0)
hedge('hedge', south, split + 2, s1, 6.3)
band(south, -6, south.len, 2, 24, ['trees'])
band(south, 0, s1 + 2, 2, 10, ['understory'])

# Median: palms in pairs over dark red shrubs.
def median(s):
    p = south.at(s)[0]
    j = np.argmin(np.linalg.norm(north.p - p, axis=1))
    best = None
    for t in np.arange(max(0, north.c[j] - 10), min(north.len, north.c[j] + 10), 0.5):
        c = north.at(t)[0]
        if best is None or np.linalg.norm(c - p) < np.linalg.norm(best - p):
            best = c
    gap = np.linalg.norm(best - p)
    ws, wn = (2.0, 3.6) if s < split else (3.6, 5.3)
    return p + (best - p) / gap * (ws + (gap - ws - wn) / 2)

for a, b in [(8, split - 12), (split + 10, south.len - 14)]:
    mid = Line([median(s) for s in np.linspace(a, b, 12)])
    for k, s in enumerate(np.arange(3, mid.len - 2, 8.0)):
        for j, o in enumerate((-2.2, 2.2) if k % 3 == 0 and s < mid.len - 30 else (rng.normal(0, 0.8),)):
            p, d = mid.at(s + o)
            coconut(p, (d[0] * (1 if j else -1), d[1] * (1 if j else -1)), 14.0, 7.2, lean=1.0)
    hedge('redhedge', mid, 0, mid.len, 0, 0.65, y=4.15)
    band(mid, -8, mid.len + 16, -4, 4, ['trees', 'understory'])

# Before the convention centre, 4 m off its front.
front = Line([[498.0, 133.0], [586.9, 187.1]])
for s in np.arange(10, front.len - 8, 8.0):
    p, d = front.at(s + rng.normal(0, 0.3), 4.0)
    coconut(p, (-d[1], d[0]), 13.8, 7.0, lean=1.2)
band(front, 0, front.len, 0, 12, ['trees'])

# Olympic Walk: royal palms where the promenade's palms stand, each in a clump of strap leaves.
walk = Line([[386.0, 216.0], [416.0, 171.0], [434.0, 152.3]])
back = Line([[360.6, 263.4], [352.5, 272.0], [349.0, 288.0], [337.6, 302.0]])
# Uplights of uneven strength, with some palms left dark.
UP = [1.25, 0.0, 0.85, 1.1, 0.0, 0.0, 1.3, 0.7]
for line, s0, s1, n in [(walk, -1, walk.len + 1, 10), (back, 0, back.len, 6)]:
    for k, s in enumerate(np.linspace(s0, s1, n)):
        p, d = line.at(s)
        add('royal', p, 16.5 + np.clip(rng.normal(0, 1.4), -2.2, 2.5), 8.4 * rng.uniform(0.9, 1.1), up=0.6 * UP[(k + n) % len(UP)])
        add('strap', p, 0.7, 2.0)
    band(line, s0 - 4, s1 + 4, -4, 4, ['palms'])

with open(sys.argv[2], 'w') as f:
    f.write('{"kinds":' + json.dumps(KINDS) + ',\n"clear":' + json.dumps(clear, separators=(',', ':')) + ',\n"plants":[\n')
    f.write(',\n'.join(json.dumps(p, separators=(',', ':')) for p in plants) + '\n]}\n')
print({k: sum(1 for p in plants if p[0] == i) for i, k in enumerate(KINDS)})
