"""Live road surfaces and race clearance exported by export-live.ts."""
import json
import os

import cv2
import numpy as np
import shapely
from shapely.geometry import LineString, Polygon


def xz(flat, n=3):
    a = np.asarray(flat, float).reshape(-1, n)
    return a[:, [0, 2]] if n == 3 else a


def mask_geom(m):
    if m.get('corridor'):
        c = m['corridor']
        return LineString(c['path']).buffer(c['halfWidth'], quad_segs=4) if len(c['path']) > 1 else None
    ring = m.get('ring') or []
    if len(ring) < 3:
        return None
    g = Polygon(ring)
    return g if g.is_valid else shapely.make_valid(g)


class Live:
    def __init__(self, d):
        self.dir = d
        doc = self.doc = json.load(open(os.path.join(d, 'live.json')))
        self.rect, self.step = doc['rect'], doc['step']
        self.cls = {k: i for i, k in enumerate(doc['classes'])}
        self.surf = np.fromfile(os.path.join(d, 'surface.bin'), np.uint8).reshape(doc['h'], doc['w'])
        t = self.track = doc['track']
        self.race = np.fromfile(os.path.join(d, 'race.bin'), np.uint8).reshape(t['h'], t['w'])
        self.dressing = np.fromfile(os.path.join(d, 'dressing.bin'), np.float32).reshape(-1, 3)
        self.edges = doc['edges']
        self.soft = np.isin(self.surf, [self.cls[k] for k in ('open', 'grass', 'verge', 'median')])

    def at(self, x, z, img=None):
        img = self.surf if img is None else img
        c = np.clip(((np.asarray(x) - self.rect[0]) / self.step).astype(int), 0, img.shape[1] - 1)
        r = np.clip(((np.asarray(z) - self.rect[1]) / self.step).astype(int), 0, img.shape[0] - 1)
        return img[r, c]

    def is_(self, names, x, z):
        return np.isin(self.at(x, z), [self.cls[n] for n in names])


def apply_live(city, live, rules):
    """Replace geo centrelines, paths and structures with what the game actually builds."""
    geo = {e['id']: e for e in city.roads}
    roads = []
    for e in live.edges:
        P = np.asarray(e['pts'], float).reshape(-1, 3)
        g = geo.get(e['geo'][0], {}) if e['geo'] else {}
        mid = P[len(P) // 2]
        r = dict(g, id=e['geo'][0] if e['geo'] else f"live{e['id']}", live=e, geoIds=e['geo'], points=P[:, [0, 2]].tolist(),
                 name=e['name'], width=e['width'], oneway=1 if e['oneway'] else 0, link=bool(e['link'] or e['slip']),
                 layer=e['layer'], bridge=e['grade'] == 'elevated', tunnel=e['grade'] == 'tunnel', passage=bool(e['inBuilding']),
                 sidewalk=None, lanes=e['lanes'])
        r['class'] = e['cls'].replace('_link', '')
        r['deckOffset'] = float(mid[1] - city.ground_y([mid[0]], [mid[2]])[0])
        if e['grade'] in ('ground', 'ramp'):
            r['layer'] = 0
        roads.append(r)
    city.roads = roads
    city.walks = []
    for w in live.doc['walks']:
        if w['grade'] == 'elevated':
            city.walks.append(dict(points=xz(w['pts']).tolist(), width=w['width'], bridge=True, layer=1, covered=w['covered']))
    city.bridges = [b for b in city.bridges if b.get('form') == 'area' and not b.get('edges')]
    keep = []
    for k, i in city.extra_block:
        if k == 'path' or (k == 'deck'):
            continue
        if k == 'conflict' and i.get('radius') in (4.0, 2.5):
            continue
        keep.append((k, i))
    city.extra_block = keep
    for w in live.doc['walks']:
        if w['kind'] == 'crossing' and len(w['pts']) >= 6:
            city.extra_block.append(('path', dict(points=xz(w['pts']).tolist(), width=max(w['width'], 2.5), extend=2.5)))
    for b in live.doc['busStops']:
        city.extra_block.append(('conflict', dict(x=b['x'], z=b['z'], radius=5.0 if b['shelter'] else 2.5)))
    pole = {'lamp': 1.2, 'cabinet': 1.5, 'sign': 0.7, 'bikeParking': 2.5, 'bench': 1.5, 'taxiStand': 3.5, 'hydrant': 1.2, 'pier': 2.0}
    if any(f['kind'] == 'lamp' for f in live.doc['features']):
        city.poles = [p for p in city.poles if p[2] != 1.3]
    for f in live.doc['features']:
        k, r = f['kind'], None
        line = xz(f['pts'], 2).tolist() if f.get('pts') and len(f['pts']) >= 4 else None
        ring = xz(f['ring'], 2).tolist() if f.get('ring') and len(f['ring']) >= 6 else None
        if k in pole:
            city.poles.append((f['x'], f['z'], pole[k]))
        elif k in ('linkway', 'retainingWall', 'lift'):
            r = ('deck', dict(footprint=ring) if ring else dict(points=line, width=3.0 if k == 'linkway' else 1.0) if line else dict(x=f['x'], z=f['z'], radius=3.0))
        elif k in ('gantry', 'erp'):
            r = ('conflict', dict(points=line, width=3.0, extend=2.0) if line else dict(x=f['x'], z=f['z'], radius=3.0))
        if r:
            city.extra_block.append(r)
    gone = {i for o, ids in live.doc.get('replaced', {}).items() if o in rules['live']['trustMasks'] for i in ids}
    city.buildings = [b for b in city.buildings if b['id'] not in gone]
    city.footprints = [f for f in city.footprints if f['id'] not in gone]
    city.has_surveyed_paths = True
    city.live = live
    city.sources['roadNetwork'] = f"live roads {live.doc['release']}; race clearance {live.track['id']}"


def live_landmarks(city):
    """Permanent vegetation clearances registered by landmarks."""
    out = []
    for m in city.live.doc['cityMasks']:
        if not m.get('all'):
            continue
        g = mask_geom(m)
        if g is None or g.is_empty:
            continue
        c = g.representative_point()
        y = float(city.ground_y([c.x], [c.y])[0])
        if (m.get('minY') is not None and m['minY'] > y + 3) or (m.get('maxY') is not None and m['maxY'] < y):
            continue
        out.append(g)
    return out


class Field:
    """Exact-enough distance (m) to a set of raster surface classes."""

    def __init__(self, live, names):
        self.live = live
        self.hit = np.isin(live.surf, [live.cls[n] for n in names]).astype(np.uint8)
        # Distance from open ground to the surface edge, which lies half a cell before the nearest hit centre.
        self.d = cv2.distanceTransform(1 - self.hit, cv2.DIST_L2, 5) * live.step - live.step / 2

    def dist(self, x, z):
        return np.maximum(self.live.at(x, z, self.d), 0.0)
