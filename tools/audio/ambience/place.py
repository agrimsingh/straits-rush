"""Generate src/audio/ambience/map.json from processed geo data and courses.json.

python3 tools/audio/ambience/place.py [--geo DIR]
"""
import argparse
import json
import math
import os
import re
from collections import Counter

import numpy as np
from scipy.spatial import cKDTree

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
STORE = os.environ.get('STUDIO_STORE', '.cache/studio')
AREA = (-2200, -1600, 2000, 2200)  # hand-curated core; anything beyond it in the manifest is filled automatically
ROAM = ['roam']

# Hour windows. The runtime fades over the first and last half hour inside each window.
DAY, NIGHT = [6.5, 19.3], [18.8, 7]
NIGHT_COURSES = ['marina-night']  # always raced under floodlights
EARLY_COURSES = ['river-run']  # raced in the morning; crowd chatter there starts early enough to be heard
MALL_H, MRT_H, HAWKER_H, SIGNAL_H = [9.5, 22.5], [5.3, 1], [6.5, 23], [6.5, 21.5]
# Koels and mynas keep calling after dark under city lights.
KOEL_H, MYNA_H, SONG_H, CROW_H = [5, 21], [6, 21], [6.3, 20], [6, 19.8]
BIRDS = [('koel', KOEL_H), ('myna', MYNA_H), ('bulbul', SONG_H), ('sunbird', SONG_H), ('crow', CROW_H)]
# Longest distance from a course at which a small source may still be heard there.
REACH = {'hawker.wok': 50, 'mrt.chime': 90, 'cross.go': 60}

HAWKERS = {'Lau Pa Sat': 40, 'Maxwell Food Center': 30, 'Amoy Street Food Centre': 25, 'Chinatown Complex Market': 40,
           'Hong Lim Market and Food Centre': 28, "People's Park": 22, 'Satay by the Bay': 35, 'Makansutra Gluttons Bay': 25,
           'Market Street Hawker Centre': 20, 'Tanjong Pagar Market And Food Centre': 22}
STATIONS = ['bayfront', 'raffles-place', 'city-hall', 'chinatown', 'telok-ayer', 'clarke-quay', 'tanjong-pagar', 'downtown',
            'esplanade', 'promenade', 'maxwell', 'marina-bay', 'shenton-way']
# Promenade and plaza crowds: id, x, z, radius.
PROMENADES = [('merlion', 150, -400, 40), ('merlion-south', 115, -290, 30), ('fullerton-bay', 85, -120, 30),
              ('event-plaza', 590, -140, 40), ('bayfront-prom', 640, 40, 35), ('esplanade-front', 300, -680, 35),
              ('helix', 845, -480, 25), ('jubilee', 200, -540, 25), ('supertree-grove', 1215, 115, 45),
              ('pagoda-st', -960, -50, 35), ('raffles-place', -165, -90, 30), ('flyer', 1110, -700, 35)]
QUAYS = [('clarke-quay-1', -850, -790, 45), ('clarke-quay-2', -790, -830, 35), ('boat-quay-1', -440, -600, 35),
         ('boat-quay-2', -445, -480, 40), ('boat-quay-3', -440, -395, 30), ('smith-st', -955, 105, 30),
         ('club-st', -820, 185, 25), ('duxton', -1020, 420, 30), ('robertson', -1570, -795, 35)]
HALLS = [('national-gallery', -164, -805, 35), ('the-shoppes', 663, -113, 40), ('flower-dome', 1298, -169, 40),
         ('cloud-forest', 1450, -95, 30)]
PARKS = [('gardens-1', 1150, 250), ('gardens-2', 1330, 180), ('gardens-3', 1150, -20), ('gardens-4', 1560, 150),
         ('gardens-5', 1000, 400), ('canning-1', -700, -1250), ('canning-2', -570, -1100), ('canning-3', -850, -1350),
         ('canning-4', -600, -1420), ('esplanade-park', 70, -720), ('hong-lim', -760, -370), ('pearls-hill', -1440, -170),
         ('ann-siang', -755, 231), ('war-memorial', 205, -1080)]

ZONES = {
    'open': (0.7, 0.08, 0.025, 0.65, 20000),
    'street': (1.4, 0.18, 0.03, 0.5, 20000),
    'tunnel': (3.2, 0.45, 0.012, 0.35, 500),
    'underpass': (1.6, 0.38, 0.008, 0.4, 2500),
    'station': (2.6, 0.4, 0.03, 0.4, 600),
    'hawker': (1.4, 0.28, 0.018, 0.55, 5000),
    'hall': (3.0, 0.38, 0.04, 0.5, 800),
    'fivefoot': (0.8, 0.25, 0.006, 0.55, 9000),
    'water': (1.8, 0.14, 0.08, 0.55, 20000),
    'sky': (0.4, 0.02, 0.01, 0.8, 20000),
}
DEFAULT_ZONE = {'marina-night': 'open', 'supertree-loop': 'open', 'river-run': 'street', 'chinatown-sprint': 'street',
                'skyline-glide': 'street', 'roam': 'open', 'greybox': 'open', 'menu': 'open'}


def slug(s):
    return re.sub(r'[^a-z0-9]+', '-', s.lower()).strip('-')


def within(a, x, z):
    return a[0] < x < a[2] and a[1] < z < a[3]


def inside(x, z, ring):
    r = np.asarray(ring)
    x0, z0 = r[:, 0], r[:, 1]
    x1, z1 = np.roll(x0, -1), np.roll(z0, -1)
    c = (z0 > z) != (z1 > z)
    with np.errstate(divide='ignore', invalid='ignore'):
        return bool(((x < (x1 - x0) * (z - z0) / (z1 - z0) + x0) & c).sum() % 2)


def along(pts, step, closed=False):
    p = np.asarray(pts, float)
    if closed:
        p = np.vstack([p, p[:1]])
    s = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(p, axis=0).T))])
    q = np.arange(step / 2, max(s[-1], step / 2 + 1e-6), step).clip(0, s[-1])
    return np.stack([np.interp(q, s, p[:, 0]), np.interp(q, s, p[:, 1])], 1)


class Geo:
    def __init__(self, d):
        self.d = d
        a = self.load('manifest').get('area')
        self.area = (a['minX'], a['minZ'], a['maxX'], a['maxZ']) if a else AREA
        t = self.load('terrain')
        self.t = t
        self.h = np.fromfile(os.path.join(d, t['file']), '<f4').reshape(t['height'], t['width']) if t else None

    def load(self, n):
        p = os.path.join(self.d, n + '.json')
        return json.load(open(p)) if os.path.exists(p) else {}

    def items(self, n, k='items'):
        return self.load(n).get(k, [])

    def y(self, x, z):
        if self.h is None:
            return 4.0
        c = int(np.clip(round((x - self.t['x0']) / self.t['spacing']), 0, self.t['width'] - 1))
        r = int(np.clip(round((z - self.t['z0']) / self.t['spacing']), 0, self.t['height'] - 1))
        return float(self.h[r, c])


class Course:
    def __init__(self, c):
        self.__dict__.update(c)
        self.p = np.array([l[:3] for l in c['line']], float)
        self.s = np.array([l[3] for l in c['line']], float)
        self.kind = [l[4] for l in c['line']]
        self.ground = [i for i, l in enumerate(c['line']) if l[4] not in ('glide', 'scripted') and l[1] < 40]
        self.tree = cKDTree(self.p[self.ground][:, [0, 2]])

    def near(self, x, z):
        d, i = self.tree.query([x, z])
        return d, self.ground[i]

    def side(self, i, off):
        a, b = self.p[max(0, i - 1)], self.p[min(len(self.p) - 1, i + 1)]
        t = np.array([b[0] - a[0], b[2] - a[2]])
        t /= np.linalg.norm(t) + 1e-9
        return self.p[i][0] + t[1] * off, self.p[i][2] - t[0] * off


class Placer:
    def __init__(self, geo, courses):
        self.g, self.courses, self.E, self.ids = geo, courses, [], Counter()
        self.race = [c.id for c in courses]
        self.water = [w for w in geo.items('water') if w.get('surfaceY') is not None and w['areaM2'] > 5000]
        self.green = [w for w in geo.items('green') if w['kind'] in ('park', 'garden', 'wood', 'meadow', 'grass') and w['areaM2'] > 6000]
        for w in self.water + self.green:
            a = np.array(w['footprint'])
            w['bb'] = (*a.min(0), *a.max(0))
        roads = [p for e in geo.items('roads', 'edges') if e['class'] in ('primary', 'trunk', 'secondary', 'tertiary')
                 and not e['tunnel'] and not e['bridge'] for p in along(e['points'], 20)]
        self.roads = np.array(roads)
        self.road_tree = cKDTree(self.roads)
        self.stops = np.array([(b['x'], b['z']) for b in geo.items('buses', 'stops')])
        self.stop_tree = cKDTree(self.stops)

    def dry(self, x, z, m=6):
        return not any(self.find(self.water, x + a, z + b) for a, b in ((0, 0), (m, 0), (-m, 0), (0, m), (0, -m)))

    def wet(self, x, z, m=8):
        return all(self.find(self.water, x + a, z + b) for a, b in ((0, 0), (m, 0), (-m, 0), (0, m), (0, -m)))

    def daytime(self):
        return ROAM + [c for c in self.race if c not in NIGHT_COURSES]

    def find(self, layer, x, z):
        for w in layer:
            b = w['bb']
            if b[0] <= x <= b[2] and b[1] <= z <= b[3] and inside(x, z, w['footprint']) and not any(inside(x, z, h) for h in w.get('holes') or []):
                return w
        return None

    def dist(self, x, z):
        return min((c.near(x, z)[0] for c in self.courses), default=1e9)

    def add(self, name, cue, x, z, radius, fade, y=None, up=1.5, **kw):
        self.ids[name] += 1
        i = name if self.ids[name] == 1 else f'{name}-{self.ids[name]}'
        y = self.g.y(x, z) + up if y is None else y
        e = dict(id=i, cue='amb.' + cue, x=round(float(x), 1), y=round(float(y), 1), z=round(float(z), 1),
                 radius=round(radius), fade=round(fade))
        e.update({k: v for k, v in kw.items() if v is not None})
        self.E.append(e)
        return e

    def shot(self, name, cue, x, z, radius, fade, every, race=True, **kw):
        """Roam one-shot at a natural rate, plus one that fires on approach for courses passing close by."""
        self.add(name, cue, x, z, radius, fade, every=every, tracks=ROAM, **kw)
        lim = REACH.get(cue, 70)
        near = [(c.id, c.near(x, z)[0]) for c in self.courses] if race else []
        near = [(i, d) for i, d in near if d < lim]
        if near:
            d = max(d for _, d in near)
            self.add(f'{name}/race', cue, x, z, max(radius, min(d, lim * 0.7)), max(fade, 60), onEnter=True,
                     every=[20, 20], tracks=[i for i, _ in near], **kw)

    def outer(self, x, z):
        return within(self.g.area, x, z) and not within(AREA, x, z)

    def spread(self, cands, gap, limit, key=None, outer=False):
        out = []
        for c in sorted(cands, key=key or (lambda c: self.dist(c[0], c[1]))):
            if not (self.outer(c[0], c[1]) if outer else within(AREA, c[0], c[1])):
                continue
            if all(math.hypot(c[0] - o[0], c[1] - o[1]) >= gap for o in out):
                out.append(c)
                if len(out) == limit:
                    break
        return out

    # ------------------------------------------------------------ city
    def hawkers(self):
        seen = set()
        for h in self.g.items('hotspots'):
            if h['kind'] == 'hawker' and h['name'] in HAWKERS and h['name'] not in seen:
                seen.add(h['name'])
                n, x, z, r = 'hawker-' + slug(h['name'].split(' Food')[0]), h['x'], h['z'], HAWKERS[h['name']]
                hrs = [17, 23.5] if 'Gluttons' in h['name'] else [6.5, 1] if 'Lau' in h['name'] else HAWKER_H
                self.add(n, 'hawker.chatter', x, z, r, 70, hours=hrs, zone='hawker', rainDuck=0.2)
                self.shot(n + '-wok', 'hawker.wok', x + 8, z + 5, r, 45, [5, 12], hours=hrs)
                if r >= 28:
                    self.shot(n + '-dish', 'hawker.dishes', x - 8, z - 4, r, 40, [3, 8], False, hours=hrs)
                    self.shot(n + '-chop', 'hawker.cleaver', x - 5, z + 9, r, 40, [8, 18], False, hours=hrs)

    def stations(self):
        for s in self.g.items('mrt', 'stations'):
            if s['id'] not in STATIONS or not s.get('exits'):
                continue
            ex = [e for e in s['exits'] if e.get('kind', 'street') == 'street'] or s['exits']
            e = min(ex, key=lambda e: self.dist(e['x'], e['z']) + 0.2 * math.hypot(e['x'] - s['x'], e['z'] - s['z']))
            n, x, z = 'mrt-' + s['id'], e['x'], e['z']
            self.add(n, 'mrt.escalator', x, z, 12, 45, hours=MRT_H, gain=-2)
            self.shot(n + '-chime', 'mrt.chime', x, z, 15, 70, [15, 35], hours=MRT_H)
            pl = s.get('platforms') or []
            if pl and s['id'] in STATIONS[:6]:
                p = min(pl, key=lambda p: p.get('depthY', -10))
                y = p.get('depthY', -10) + 1.5
                r = max(4, min(30, s.get('groundY', 4) - y - 3))  # stay below the street
                kw = dict(y=y, hours=MRT_H)
                self.add(n + '-platform', 'mrt.platform', p['x'], p['z'], r, 2, zone='station', tracks=ROAM, **kw)
                self.shot(n + '-train', 'mrt.arrive', p['x'], p['z'], r, 2, [25, 50], False, **kw)
                self.shot(n + '-doors', 'mrt.doors', p['x'], p['z'], r, 2, [12, 25], False, **kw)
                self.shot(n + '-gate', 'mrt.gate', p['x'], p['z'], r, 2, [4, 10], False, **kw)

    def crowds(self):
        for n, x, z, r in PROMENADES:
            self.add('crowd-' + n, 'crowd.murmur', x, z, r, 70, hours=[8, 23.5], rainDuck=0.7)
        for n, x, z, r in QUAYS:
            early = any(c.id in EARLY_COURSES and c.near(x, z)[0] < r + 70 for c in self.courses)
            self.add('crowd-' + n, 'crowd.night', x, z, r, 70, hours=[9.5 if early else 11, 2.5], rainDuck=0.5)
        for n, x, z, r in HALLS:
            self.add('hall-' + n, 'city.hall', x, z, r, 20, zone='hall', tracks=ROAM)

    def crossings(self):
        cs = [(*np.mean(c['points'], 0), c['length']) for c in self.g.items('crossings') if c.get('subtype') == 'signalised' and c['length'] > 8]
        if not cs:
            cs = [(s['x'], s['z'], 15) for s in self.g.items('roads', 'signals') if s['kind'] == 'crossing']
        for k, (x, z, _) in enumerate(self.spread(cs, 220, 12, lambda c: self.dist(c[0], c[1]) - c[2])):
            self.add('cross', 'cross.wait', x, z, 10, 30, up=1.2, hours=SIGNAL_H, tracks=ROAM)
            self.shot('cross-go', 'cross.go', x, z, 12, 45, [14, 30], k < 12, hours=SIGNAL_H)

    def traffic(self):
        major = {'primary': 0, 'trunk': 0, 'secondary': 40, 'motorway': 20}
        cs = []
        for e in self.g.items('roads', 'edges'):
            if e['class'] in major and not e['tunnel'] and e['length'] > 25:
                x, z = e['points'][len(e['points']) // 2]
                cs.append((x, z, major[e['class']] - 5 * (e['lanes'] or 2)))
        for k, (x, z, _) in enumerate(self.spread(cs, 280, 16, lambda c: min(self.dist(c[0], c[1]), 400) + c[2])):
            self.add('traffic', 'traffic.flow', x, z, 40, 90, gain=-2, tracks=ROAM)
            if k % 2 == 0:
                self.shot('traffic-pass', 'traffic.airbrake' if k % 6 == 4 else 'traffic.pass', x, z, 30, 70, [6, 14], False)
        stops = [(b['x'], b['z'], len(b['services'])) for b in self.g.items('buses', 'stops')]
        for x, z, _ in self.spread(stops, 300, 8, lambda c: self.dist(c[0], c[1]) - 4 * c[2]):
            self.shot('bus-stop', 'traffic.bus', x, z, 20, 70, [15, 35], False, hours=[5.5, 24])

    def covered(self):
        tun, und = [], []
        for s in self.g.items('structures'):
            pts = s.get('footprint') or s.get('points')
            if s['kind'] in ('vehicle_tunnel', 'vehicle_underpass') and s.get('name') == 'Fort Canning Link':
                a = np.array(pts)
                c = a.mean(0)
                ax = np.linalg.svd(a - c)[2][0]
                t = (a - c) @ ax
                for q in np.arange(t.min() + 30, t.max() - 20, 70):
                    tun.append((*(c + ax * q), slug(s['name'])))
            elif s['kind'] == 'underpass':
                und.append(tuple(np.mean(pts, 0)))
        for x, z, n in self.spread(tun, 60, 8):
            self.add('tunnel-' + n, 'city.tunnel', x, z, 40, 30, zone='tunnel', tracks=ROAM)
        for x, z in self.spread(und, 200, 9):
            self.add('underpass', 'city.underpass', x, z, 14, 20, zone='underpass', tracks=ROAM)

    def nature(self):
        for k, (n, x, z) in enumerate(PARKS):
            r, f = 50, 80
            self.add('park-' + n, 'bird.park', x, z, r, f, up=6, hours=DAY, rainDuck=0.9, tracks=self.daytime())
            self.add('insects-' + n, 'nature.insects', x, z, r, f, hours=NIGHT, rainDuck=0.8)
            if n.startswith(('gardens', 'canning', 'pearls')):
                self.add('cicada-' + n, 'nature.cicadas', x + 40, z - 30, 30, 70, up=8, hours=[9, 19.5], rainDuck=0.9, tracks=self.daytime())
            for j in range(2 if n in ('gardens-1', 'gardens-2', 'canning-1', 'canning-2') else 1):
                b, h = BIRDS[(k + 2 * j) % len(BIRDS)]
                self.shot(f'{b}-{n}', 'bird.' + b, x + 25 * j - 10, z + 15 * j, 50, 80, [6, 16], False, up=8, hours=h, rainDuck=1)

    def waters(self):
        cs = []
        for w in self.water:
            for x, z in along(w['footprint'], 60, True):
                cs.append((x, z, w['kind'], w.get('name') or ''))
        for x, z, kind, name in self.spread(cs, 220, 18):
            if kind in ('lake', 'water', 'pond'):
                self.add('frogs', 'nature.frogs', x, z, 30, 60, y=2, hours=[18.5, 6.5])
            else:
                self.add('water', 'water.river' if kind in ('river', 'canal') else 'water.bay', x, z, 25, 60, y=1.5)
        for j in self.g.items('boats', 'jetties'):
            if j['kind'] == 'river-jetty':
                x, z = j.get('berth') or (j['x'], j['z'])
                self.shot('boat-' + j['id'], 'water.boat', x, z, 30, 90, [15, 35], False, y=2, hours=[9, 23])
        self.add('fountain-merlion', 'water.fountain', 178, -418, 12, 45, y=3)
        self.add('fountain-wealth', 'water.fountain', 658, -1301, 25, 50)
        for n, x, z in (('bay', 400, -300), ('river', -600, -700), ('gardens', 1300, 100)):
            self.shot('plane-' + n, 'city.plane', x, z, 500, 300, [40, 90], False, y=150)

    def expansion(self):
        """Fill geo area outside the curated core from the data alone."""
        a = self.g.area
        km2 = ((a[2] - a[0]) * (a[3] - a[1]) - (AREA[2] - AREA[0]) * (AREA[3] - AREA[1])) / 1e6
        if km2 <= 0.05:
            return
        cap = lambda per: max(1, round(per * km2))
        busy = lambda c: -c[2].get('intensity', 0.5)
        hs = [(h['x'], h['z'], h) for h in self.g.items('hotspots')]
        pick = lambda kinds, gap, per: self.spread([c for c in hs if c[2]['kind'] in kinds], gap, cap(per), busy, True)
        for x, z, h in pick(('hawker',), 150, 1.5):
            n = 'hawker-' + slug(h.get('name') or h['id'])
            self.add(n, 'hawker.chatter', x, z, 28, 70, hours=HAWKER_H, zone='hawker', rainDuck=0.2)
            self.shot(n + '-wok', 'hawker.wok', x + 8, z + 5, 28, 45, [5, 12], hours=HAWKER_H)
            self.shot(n + '-dish', 'hawker.dishes', x - 8, z - 4, 28, 40, [3, 8], False, hours=HAWKER_H)
        for x, z, h in pick(('attraction', 'shopping', 'venue', 'mall'), 250, 1.5):
            self.add('crowd-' + slug(h['id']), 'crowd.murmur', x, z, 35, 70, hours=[8, 23.5], rainDuck=0.7)
        for x, z, h in pick(('nightlife', 'dining'), 250, 1):
            self.add('crowd-' + slug(h['id']), 'crowd.night', x, z, 30, 70, hours=[11, 2.5], rainDuck=0.5)
        for s in self.g.items('mrt', 'stations'):
            ex = [e for e in s.get('exits') or [] if self.outer(e['x'], e['z'])]
            if ex and s['id'] not in STATIONS:
                e = min(ex, key=lambda e: math.hypot(e['x'] - s['x'], e['z'] - s['z']))
                self.add('mrt-' + s['id'], 'mrt.escalator', e['x'], e['z'], 12, 45, hours=MRT_H, gain=-2)
                self.shot('mrt-' + s['id'] + '-chime', 'mrt.chime', e['x'], e['z'], 15, 70, [15, 35], hours=MRT_H)
        parks = []
        for w in sorted(self.green, key=lambda w: -w['areaM2']):
            b = w['bb']
            for x in np.arange(b[0] + 40, b[2], 120):
                for z in np.arange(b[1] + 40, b[3], 120):
                    if self.outer(x, z) and self.find([w], x, z) and self.dry(x, z):
                        parks.append((x, z))
        for k, (x, z) in enumerate(self.spread(parks, 300, cap(1.5), lambda c: 0, True)):
            self.add('park-outer', 'bird.park', x, z, 50, 80, up=6, hours=DAY, rainDuck=0.9, tracks=self.daytime())
            self.add('insects-outer', 'nature.insects', x, z, 50, 80, hours=NIGHT, rainDuck=0.8)
            b, h = BIRDS[k % len(BIRDS)]
            self.shot(b + '-outer', 'bird.' + b, x, z, 50, 80, [6, 16], False, up=8, hours=h, rainDuck=1)
        cs = [(*np.mean(c['points'], 0), c['length']) for c in self.g.items('crossings') if c.get('subtype') == 'signalised' and c['length'] > 8]
        for x, z, _ in self.spread(cs, 300, cap(1), lambda c: -c[2], True):
            self.add('cross', 'cross.wait', x, z, 10, 30, up=1.2, hours=SIGNAL_H, tracks=ROAM)
            self.shot('cross-go', 'cross.go', x, z, 12, 45, [14, 30], hours=SIGNAL_H)
        for k, (x, z) in enumerate(self.spread([tuple(p) for p in self.roads[::5]], 350, cap(1.5), lambda c: 0, True)):
            self.add('traffic', 'traffic.flow', x, z, 40, 90, gain=-2, tracks=ROAM)
            if k % 2 == 0:
                self.shot('traffic-pass', 'traffic.pass', x, z, 30, 70, [6, 14], False)
        shore = [(x, z, w) for w in self.water for x, z in along(w['footprint'], 60, True)]
        for x, z, w in self.spread(shore, 300, cap(1.5), lambda c: 0, True):
            y = w['surfaceY'] + 0.5
            if w['kind'] in ('lake', 'water', 'pond'):
                self.add('frogs', 'nature.frogs', x, z, 30, 60, y=y + 0.5, hours=[18.5, 6.5])
            else:
                self.add('water', 'water.river' if w['kind'] in ('river', 'canal') else 'water.bay', x, z, 25, 60, y=y)

    # ------------------------------------------------------------ courses
    def course(self, c):
        T = [c.id]
        night = c.id in NIGHT_COURSES
        garden = c.id == 'supertree-loop'  # built over land the geo water layer still covers
        dry = (lambda x, z: True) if garden else self.dry
        ENTER = dict(onEnter=True, every=[20, 20], tracks=T)

        def put(name, cue, x, z, y, r, f, **kw):
            kw = {'tracks': T, **kw}
            return self.add(f'{c.id}/{name}', cue, x, z, r, f, y=y, **kw)

        def beside(i, offs, ok):
            for o in offs:
                x, z = c.side(i, o)
                if ok(x, z):
                    return x, z, abs(o)
            return None

        def outside(tree, pts, i, lo=35, hi=110):
            x, _, z = c.p[i]
            for j in sorted(tree.query_ball_point([x, z], hi), key=lambda j: math.hypot(pts[j][0] - x, pts[j][1] - z)):
                px, pz = pts[j]
                d = c.near(px, pz)[0]
                if d >= lo and dry(px, pz):
                    return px, pz, d
            return None

        # Spectators: authored stands first, then the start, finish and sharp corners on dry ground.
        stands = [tuple(s[:3]) for s in c.crowd]
        for i in [0, len(c.p) - 1 if not c.closed else len(c.p) - 3] + [int(np.abs(c.s - k[3]).argmin()) for k in c.corners]:
            if i in c.ground and c.kind[i] in ('road', 'deck') and 'bridge' not in c.line[i][6] and dry(*c.p[i][[0, 2]]):
                o = c.line[i][5] + 8
                b = beside(i, (o, -o), dry)
                if b:
                    stands.append((b[0], c.p[i][1], b[1]))
        kept = []
        for x, y, z in stands:
            if len(kept) < 6 and all(math.hypot(x - a, z - b) > 320 for a, b in kept):
                kept.append((x, z))
                put('stand', 'crowd.spectators', x, z, y + 2, 40, 100, rainDuck=0.4, gain=-2)
                put('cheer', 'crowd.cheer', x, z, y + 2, 50, 70, rainDuck=0.4, **ENTER)

        # One emitter per covered stretch, except that long stretches get a second.
        prev = None
        for x, y, z, kind, style, path in c.covered:
            if prev and math.hypot(x - prev[0], z - prev[1]) < 45:
                continue
            prev = (x, z)
            tag = (style + ' ' + path).lower()
            zone, cue, r = (('hawker', 'hawker.chatter', 45) if 'iron' in tag or 'market' in tag else
                            ('fivefoot', 'crowd.night', 25) if re.search('arcade|five', tag) else
                            ('tunnel', 'city.tunnel', 35) if 'tunnel' in tag else
                            ('station', 'mrt.platform', 35) if 'concourse' in tag else
                            ('underpass', 'water.river' if kind == 'water' else 'city.underpass', 35) if 'under' in tag else
                            ('hall', 'city.hall', 30))
            if zone == 'hawker' and any(e['cue'] == 'amb.hawker.chatter' and math.hypot(e['x'] - x, e['z'] - z) < 60 for e in self.E):
                continue
            put('cover', cue, x, z, y + 1.5, r, 30, zone=zone, gain=-3)

        species = [b for b in BIRDS if b[1][0] + 0.5 <= c.hour <= b[1][1] - 0.4] or BIRDS[:2]
        nb = nc = 0
        last = -1e9
        k = 0
        for i in range(len(c.p)):
            if c.s[i] - last < 270:
                continue
            x, y, z = c.p[i]
            kind = c.kind[i]
            if kind in ('glide', 'scripted') or y > 60:
                put('sky', 'city.sky', x, z, y, 160, 120, zone='sky')
                last = c.s[i] + 60
                continue
            last = c.s[i]
            k += 1
            sg = 1 if k % 2 else -1
            wet = None if garden else self.find(self.water, x, z)
            if kind == 'water' or (wet and kind == 'bridge'):
                cue = 'water.river' if wet and wet['kind'] == 'river' else 'water.bay'
                put('water', cue, x, z, 1.5, 60, 90, zone='water', gain=-2)
                b = beside(i, [sg * 45, -sg * 45, sg * 30, -sg * 30, sg * 70, -sg * 70], self.wet) if k % 2 == 0 else None
                if b:
                    put('boat', 'water.boat', b[0], b[1], 2, b[2] + 10, 90, hours=[9, 23], **ENTER)
                continue
            shore = None if garden else beside(i, (60, -60, 100, -100), lambda a, b: self.find(self.water, a, b))
            if shore:
                w = self.find(self.water, shore[0], shore[1])
                if w['kind'] in ('lake', 'water', 'pond'):
                    put('frogs', 'nature.frogs', shore[0], shore[1], 2, shore[2] - 15, 70, hours=[18.5, 6.5])
                else:
                    put('shore', 'water.river' if w['kind'] in ('river', 'canal') else 'water.bay', shore[0], shore[1], 1.5, shore[2] - 15, 70)
            near = beside(i, (sg * 25, -sg * 25, sg * 18, -sg * 18), dry)
            if not near:
                continue
            nx, nz, _ = near
            green = garden or any(self.find(self.green, *c.side(i, o)) for o in (0, 40, -40))
            if green:
                if not night:
                    b, h = species[nb % len(species)]
                    nb += 1
                    put('bird', 'bird.' + b, nx, nz, y + 8, 50, 80, hours=h, rainDuck=1, **ENTER)
                put('insects', 'nature.insects', nx, nz, y + 1, 50, 90, hours=NIGHT, rainDuck=0.8)
            elif c.id == 'chinatown-sprint' or c.line[i][6] in ('hokien', 'lanterns', 'market'):
                put('lane', 'crowd.night', nx, nz, y + 1.5, 35, 70, hours=[9.5 if c.id in EARLY_COURSES else 11, 1], gain=-3, rainDuck=0.5)
                put('clink', ['hawker.dishes', 'hawker.wok', 'hawker.cleaver'][nc % 3], nx, nz, y + 1.5, 40, 60, hours=[8, 23], **ENTER)
                nc += 1
            elif k % 2:
                # Traffic continues on real streets outside the closed course.
                road = outside(self.road_tree, self.roads, i)
                if road:
                    put('traffic', 'traffic.flow', road[0], road[1], y + 1, road[2] - 10, 80, gain=-5)
                if road:
                    put('pass', 'traffic.pass', road[0], road[1], y + 1, road[2], 80, gain=-3, **ENTER)
            else:
                put('kerb', 'crowd.murmur', nx, nz, y + 1.5, 40, 80, hours=[7, 24], gain=-4, rainDuck=0.6)
                if k % 4 == 0 and not night:
                    b, h = species[nb % len(species)]
                    nb += 1
                    put('bird', 'bird.' + b, nx, nz, y + 8, 50, 70, hours=h, rainDuck=1, gain=-3, **ENTER)

        # Up to two real bus stops beside the course, and a few more birds on the banks.
        used, last = 0, -1e9
        for i in range(len(c.p)):
            if used < 2 and c.s[i] - last > 600 and c.p[i][1] < 30 and c.kind[i] not in ('glide', 'scripted'):
                stop = outside(self.stop_tree, self.stops, i, 30, 110)
                if stop:
                    put('bus', 'traffic.bus', stop[0], stop[1], c.p[i][1] + 1, stop[2], 80, gain=-3, **ENTER)
                    used, last = used + 1, c.s[i]
        last = -1e9
        for i in range(len(c.p)):
            if night or nb >= len(species) or c.s[i] - last < 450 or c.p[i][1] > 30 or c.kind[i] in ('glide', 'scripted'):
                continue
            b = beside(i, (40, -40, 60, -60), dry)
            if b:
                name, h = species[nb]
                put('bird', 'bird.' + name, b[0], b[1], c.p[i][1] + 8, b[2], 70, hours=h, rainDuck=1, gain=-3, **ENTER)
                nb, last = nb + 1, c.s[i]

    def build(self):
        for f in (self.hawkers, self.stations, self.crowds, self.crossings, self.traffic, self.covered, self.nature, self.waters, self.expansion):
            f()
        for c in self.courses:
            self.course(c)
        city = ['roam', 'greybox'] + [c for c in self.race if c not in NIGHT_COURSES and c != 'supertree-loop']
        beds = [
            dict(cue='amb.city.day', hours=[6.5, 19.5], rainDuck=0.4, tracks=city),
            dict(cue='amb.city.night', hours=[19, 7], rainDuck=0.4, tracks=city),
            dict(cue='amb.city.night', rainDuck=0.4, tracks=NIGHT_COURSES),
            dict(cue='amb.bird.canopy', hours=[6, 19.5], gain=-12, rainDuck=0.9, tracks=['roam']),
            dict(cue='amb.bird.canopy', hours=[6, 20.3], gain=1, rainDuck=0.9, tracks=['supertree-loop']),
            dict(cue='amb.nature.night', hours=[19.3, 6.5], gain=1, rainDuck=0.8, tracks=['supertree-loop']),
            dict(cue='amb.nature.night', hours=[19, 7], gain=-12, rainDuck=0.8, tracks=['roam']),
        ]
        defaults = {c.id: dict(hour=c.hour, zone=DEFAULT_ZONE.get(c.id, 'open')) for c in self.courses}
        defaults.update(roam=dict(hour=16.5, zone='open'), greybox=dict(hour=16.5, zone='open'), menu=dict(hour=19.4, zone='open'))
        return dict(
            beds=beds, emitters=self.E,
            zones={k: dict(zip(('decay', 'wet', 'preDelay', 'damp', 'exteriorCut'), v)) for k, v in ZONES.items()},
            rain=[dict(cue='amb.rain.light', peakAt=0.25, width=0.3, zone='outdoor'),
                  dict(cue='amb.rain.mid', peakAt=0.6, width=0.4, zone='outdoor'),
                  dict(cue='amb.rain.heavy', peakAt=1.0, width=0.45, zone='outdoor'),
                  dict(cue='amb.rain.roof', peakAt=0.8, width=0.8, zone='covered')],
            thunder=dict(cue='amb.rain.thunder', minRain=0.7, every=[10, 28]),
            defaults=defaults)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--geo', default=os.path.join(STORE, 'internal/data/processed'))
    a = ap.parse_args()
    courses = [Course(c) for c in json.load(open(os.path.join(HERE, 'courses.json')))]
    m = Placer(Geo(a.geo), courses).build()
    bank = json.load(open(os.path.join(ROOT, 'src/audio/banks/ambience.json')))['cues']
    for e in m['emitters']:
        assert ('loopStart' in bank[e['cue']]['samples'][0]) != ('every' in e or 'onEnter' in e), e
    out = os.path.join(ROOT, 'src/audio/ambience/map.json')
    parts = []
    for k, v in m.items():
        if isinstance(v, list):
            parts.append(f'"{k}": [\n' + ',\n'.join(json.dumps(i, separators=(',', ':')) for i in v) + '\n]')
        else:
            parts.append(f'"{k}": ' + json.dumps(v))
    open(out, 'w').write('{\n' + ',\n'.join(parts) + '\n}\n')
    print(len(m['emitters']), 'emitters', dict(Counter(e['cue'].split('.')[1] for e in m['emitters'])))
    for c in courses:
        live = [e for e in m['emitters'] if c.id in e.get('tracks', [c.id])]
        P = np.array([[e['x'], e['y'], e['z']] for e in live])
        R = np.array([e['radius'] + e['fade'] * 0.7 for e in live])
        cov = (np.linalg.norm(c.p[:, None] - P[None], axis=2) < R).any(1).mean()
        print(f'  {c.id}: {len(live)} emitters, {cov:.0%} of the course covered')


if __name__ == '__main__':
    main()
