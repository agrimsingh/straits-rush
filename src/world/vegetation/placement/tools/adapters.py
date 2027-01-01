"""Input adapters. Every external layer passes through here and comes out in a small normalized form.

Layer lookup order (first match wins, per layer name):
  1. published v1+ layers in <data>/processed (when manifest says release != v0)
  2. staged layers in <data>/staging/v1/<topic>/
  3. v0 layers in <data>/processed
To support a new layer, register a function with @adapter('<layer-name>'); see the bottom of this file.
"""
import glob
import gzip
import json
import os
import re

import numpy as np
from PIL import Image

from common import DEFAULT_Y, to_xz

BASE_LAYERS = ['buildings', 'roads', 'walks', 'water', 'land', 'green', 'ground', 'trees', 'bridges', 'piers', 'rail', 'landmarks']


# ---------------------------------------------------------------- rasters
class Raster:
    """Row-major grid; (x0, z0) is the centre of sample [0, 0]."""

    def __init__(self, data, x0, z0, step, name=''):
        self.data = np.asarray(data, np.float32)
        self.x0, self.z0, self.step, self.name = float(x0), float(z0), float(step), name

    def sample(self, x, z, fill=np.nan):
        c = (np.asarray(x, np.float64) - self.x0) / self.step
        r = (np.asarray(z, np.float64) - self.z0) / self.step
        h, w = self.data.shape
        out = (c < -0.5) | (r < -0.5) | (c > w - 0.5) | (r > h - 0.5)
        c = np.clip(c, 0, w - 1); r = np.clip(r, 0, h - 1)
        c0 = np.minimum(c.astype(int), max(w - 2, 0)); r0 = np.minimum(r.astype(int), max(h - 2, 0))
        c1 = np.minimum(c0 + 1, w - 1); r1 = np.minimum(r0 + 1, h - 1)
        u, v = c - c0, r - r0
        d = self.data
        val = (d[r0, c0] * (1 - u) + d[r0, c1] * u) * (1 - v) + (d[r1, c0] * (1 - u) + d[r1, c1] * u) * v
        return np.where(out | ~np.isfinite(val), fill, val)


def _first(d, *keys, default=None):
    for k in keys:
        if d.get(k) is not None:
            return d[k]
    return default


_DTYPES = {'f32': '<f4', 'float32': '<f4', 'i16': '<i2', 'int16': '<i2', 'u16': '<u2', 'uint16': '<u2',
           'u8': 'u1', 'uint8': 'u1', 'i8': 'i1', 'int8': 'i1', 'f64': '<f8', 'float64': '<f8'}


def _load_array(path, desc):
    cols = _first(desc, 'cols', 'width', 'columns', 'nx')
    rows = _first(desc, 'rows', 'height', 'ny')
    low = path.lower()
    if low.endswith('.npy'):
        return np.load(path).astype(np.float32)
    if low.endswith('.npz'):
        f = np.load(path)
        key = _first(desc, 'array', 'key', default=f.files[0])
        return f[key].astype(np.float32)
    if low.endswith(('.png', '.webp', '.tif', '.tiff')):
        im = np.array(Image.open(path))
        if im.ndim == 3:
            im = im[..., 0]
        return im.astype(np.float32)
    raw = open(path, 'rb').read()
    if low.endswith('.gz'):
        raw = gzip.decompress(raw)
    dt = str(_first(desc, 'dtype', 'type', 'format', 'encoding', default='float32')).lower()
    dt = _DTYPES.get(dt, dt)
    off = int(_first(desc, 'byteOffset', 'dataOffset', default=0))
    return np.frombuffer(raw, dt, cols * rows, off).reshape(rows, cols).astype(np.float32)


def read_bands(path, desc):
    """Planar multi-band raster (geo canopy.bin). Returns {band name: Raster}."""
    res = float(desc['cellSize']); w, h = desc['width'], desc['height']
    raw = np.fromfile(os.path.join(os.path.dirname(path), desc['file']), _DTYPES.get(desc.get('encoding', 'uint8'), 'u1'))
    out = {}
    for i, b in enumerate(desc['bands']):
        o = b.get('offset', i * w * h)
        a = raw[o:o + w * h].reshape(h, w).astype(np.float32) * b.get('scale', 1) + b.get('bias', 0)
        out[b['name']] = Raster(a, desc['originX'] + res / 2, desc['originZ'] + res / 2, res, os.path.basename(path))
    return out


def read_raster(path, doc=None):
    """Tolerant reader for descriptor-style rasters. Returns a Raster or None."""
    doc = doc if doc is not None else json.load(open(path))
    desc = dict(doc)
    for k in ('raster', 'grid', 'meta'):
        if isinstance(doc.get(k), dict):
            desc.update(doc[k])
    step = _first(desc, 'step', 'cellSize', 'cell', 'spacing', 'resolution', 'res', 'pixelSize', 'mPerPx', 'metresPerPixel')
    cov = desc.get('coverage') or {}
    x0 = _first(desc, 'x0', 'originX', 'minX', default=None)
    z0 = _first(desc, 'z0', 'originZ', 'minZ', default=None)
    org = desc.get('origin')
    if isinstance(org, (list, tuple)) and len(org) == 2:
        x0, z0 = org
    elif isinstance(org, dict):
        x0, z0 = org.get('x'), org.get('z')
    corner = org in ('cell-corner', 'corner') or str(desc.get('registration', '')).startswith('corner')
    if x0 is None and cov:
        x0, z0, corner = cov.get('minX'), cov.get('minZ'), True
    f = _first(desc, 'file', 'data', 'path', 'bin', 'png', 'values', 'heights')
    if step is None or x0 is None or f is None or isinstance(step, (dict, str)):
        return None
    step = float(step if not isinstance(step, list) else step[0])
    if isinstance(f, str):
        arr = _load_array(os.path.join(os.path.dirname(path), f), desc)
    elif isinstance(f, list):
        arr = np.asarray(f, np.float32)
        if arr.ndim == 1:
            arr = arr.reshape(-1, _first(desc, 'cols', 'width'))
    else:
        return None
    nodata = _first(desc, 'nodata', 'noData')
    if nodata is not None and isinstance(nodata, (int, float)):
        arr[arr == nodata] = np.nan
    scale = _first(desc, 'scale', 'quantum', 'unitScale', default=1.0)
    offset = _first(desc, 'offset', 'add', default=0.0)
    if isinstance(scale, (int, float)) and isinstance(offset, (int, float)):
        arr = arr * scale + offset
    shift = step / 2 if corner else 0.0
    return Raster(arr, x0 + shift, z0 + shift, step, os.path.basename(path))


# ---------------------------------------------------------------- discovery
class Sources:
    def __init__(self, data_dir, extra_dirs=(), use_staging=True):
        self.data_dir = data_dir
        self.layers = {}  # name -> (path, origin)
        proc = os.path.join(data_dir, 'processed')
        man = json.load(open(os.path.join(proc, 'manifest.json')))
        self.manifest = man
        staged = sorted(glob.glob(os.path.join(data_dir, 'staging', 'v1', '*'))) if use_staging else []
        self.staged_dirs = list(staged) + list(extra_dirs)

        def add(path, origin):
            name = os.path.basename(path).split('.')[0]
            if name in ('manifest', 'metrics'):
                return
            self.layers[name] = (path, origin)

        pm = man.get('layers', {})
        for n, l in pm.items():
            if l.get('release', 'v0') == 'v0':
                self.layers[n] = (os.path.join(proc, l['file']), 'v0')
        for d in staged:
            for p in sorted(glob.glob(os.path.join(d, '*.json'))):
                add(p, 'v1-staged:' + os.path.basename(d))
        for n, l in pm.items():
            if l.get('release', 'v0') != 'v0':
                self.layers[n] = (os.path.join(proc, l['file']), l.get('release'))
        for d in extra_dirs:
            for p in sorted(glob.glob(os.path.join(d, '*.json'))):
                add(p, 'extra:' + os.path.basename(d))
        self._cache = {}
        self.used = {}
        self.notes = []

    def doc(self, name):
        if name not in self.layers:
            return None
        if name not in self._cache:
            path, origin = self.layers[name]
            self._cache[name] = json.load(open(path))
            self.used[name] = origin
        return self._cache[name]

    def items(self, name):
        d = self.doc(name)
        return (d.get('items') or []) if isinstance(d, dict) else []

    def unclaim(self, name):
        self.used.pop(name, None)

    def find(self, pattern, topics=None):
        out = []
        for n, (p, o) in self.layers.items():
            if o == 'v0':
                continue
            if re.search(pattern, n) or (topics and re.search(topics, o)):
                out.append(n)
        return out

    def raster(self, pattern, topics=None, avoid=None):
        for n in self.find(pattern):
            if avoid and re.search(avoid, n):
                continue
            d = self.doc(n)
            if not isinstance(d, dict) or 'items' in d:
                self.unclaim(n)
                continue
            try:
                r = read_raster(self.layers[n][0], d)
            except Exception as e:  # unknown layout: report and move on
                r = None
                self.notes.append(f'could not read raster {n}: {e}')
            if r is not None:
                return r
            self.unclaim(n)
        return None


# ---------------------------------------------------------------- city model
class City:
    def __init__(self):
        for k in ('buildings', 'roads', 'road_nodes', 'walks', 'water', 'land', 'green', 'ground', 'bridges', 'piers', 'rail', 'landmarks'):
            setattr(self, k, [])
        self.trees = []          # dicts x, z, species, common, leaf, height, crown, surveyed, hero, source
        self.canopy = None       # Raster of canopy height in metres
        self.terrain = None      # Raster of absolute y
        self.extra_block = []    # (class, shape dict) from adapters: footprint, or points+width, or x,z+radius
        self.poles = []          # (x, z, clearance) kept free of procedural trunks
        self.has_surveyed_paths = False
        self.default_y = DEFAULT_Y
        self.planting = []       # geo v1 shrub beds and strips
        self.has_inferred = False
        self.canopy_calibrated = False
        self.sources = {}
        self.live = None
        self.canopy_cover = None  # Raster of canopy fraction, when the geo release has one
        self.footprints = []     # dicts id, footprint, holes, base, top, exit: masses the buildings system draws

    def ground_y(self, x, z):
        x = np.asarray(x, float)
        if self.terrain is None:
            return np.full(x.shape, self.default_y)
        return self.terrain.sample(x, z, fill=self.default_y)


ADAPTERS = {}


def adapter(name):
    def wrap(fn):
        ADAPTERS[name] = fn
        return fn
    return wrap


def load_terrain(src, city):
    r = src.raster(r'(^|[-_])(terrain|dtm|dem|elevation|ground-?heights?)([-_]|$)', avoid=r'dsm|road|rough|slope')
    if r is not None and np.nanmax(r.data) > 500:  # likely encoded in cm or dm without scale
        src.notes.append(f'terrain {r.name} has implausible range, ignored')
        src.unclaim(r.name.split('.')[0])
        r = None
    city.terrain = r
    if r is not None:
        city.default_y = float(src.doc(r.name.split('.')[0]).get('groundY') or city.default_y)
    city.sources['terrain'] = f'geo terrain ({r.name})' if r is not None else f'flat y={city.default_y}'


_INFERRED = re.compile(r'canopy|chm|infer|generat|synth|procedur|detect|auto|estimat|derived|fill|model', re.I)


def norm_tree(t):
    x, z = t.get('x'), t.get('z')
    if x is None:
        return None
    source = str(t.get('source') or 'unknown')
    est = bool(t.get('sizeEstimated') or t.get('estimated') or str(t.get('heightSource', '')).startswith('estimat'))
    surveyed = t['surveyed'] if isinstance(t.get('surveyed'), bool) else (not t['estimated'] if isinstance(t.get('estimated'), bool) else not _INFERRED.search(source))
    heritage = bool(t.get('heritage') or re.search(r'heritage', source + str(t.get('denotation') or ''), re.I)
                    or t.get('denotation') in ('landmark', 'natural_monument'))
    return dict(id=str(t.get('id', '')), x=float(x), z=float(z),
                species=_first(t, 'species', 'scientificName', 'botanicalName', 'taxon', 'genus', 'name'),
                common=_first(t, 'commonName', 'common'), leaf=t.get('leafType'),
                family=t.get('family'), denotation=t.get('denotation'),
                height=None if est else t.get('height'), crown=None if est else _first(t, 'crown', 'crownDiameter'),
                est_height=t.get('height'), surveyed=surveyed, hero=heritage, source=source, mapped=t.get('catalogId'),
                kind=t.get('kind'), context=t.get('context'), road=t.get('road'), est_crown=_first(t, 'crown', 'crownDiameter'))


def interim_greenery(cache_dir):
    """The single swap point for interim inputs cached under <data>/raw/vegetation.
    Returns (canopy Raster|None, [trees], {label: description})."""
    canopy, trees, used = None, [], {}
    cj = os.path.join(cache_dir, 'canopy.json')
    if os.path.exists(cj):
        d = json.load(open(cj))
        canopy = read_raster(cj, d)
        used['canopy'] = 'interim: ' + d.get('source', 'canopy height')
    hj = os.path.join(cache_dir, 'heritage-trees.geojson')
    if os.path.exists(hj):
        for f in json.load(open(hj))['features']:
            lon, lat = f['geometry']['coordinates'][:2]
            x, z = to_xz(lon, lat)
            p = f['properties']
            m = re.search(r'Common Name\s*:\s*(.*?)\.\s', p.get('DESCRIPTION') or '')
            trees.append(dict(id='ht-' + str(p.get('HT', p.get('OBJECTID'))).replace(' ', ''), x=x, z=z, species=p.get('NAME'),
                              common=m.group(1) if m else None, leaf='broadleaved', family=None, denotation='heritage',
                              height=None, crown=None, est_height=None, surveyed=True, hero=True, source='nparks-heritage', mapped=None))
        used['heritage'] = 'interim: NParks Heritage Trees (data.gov.sg)'
    return canopy, trees, used


def load_greenery(src, city, interim_dir):
    """Prefers geo v1 greenery; falls back per input to the interim cache."""
    trees = []
    topic = r'green|veg|tree|canopy|nature'
    names = ['trees'] + [n for n in src.find(r'tree') if n != 'trees']
    for n in names:
        got = [t for t in map(norm_tree, src.items(n)) if t]
        if not got:
            if n != 'trees':
                src.unclaim(n)
            continue
        if n != 'trees' and src.layers.get('trees', ('', 'v0'))[1] == 'v0' and len(got) > 2000:
            trees = []  # a full v1 tree layer supersedes sparse OSM points
        trees += got
        city.sources[f'trees:{n}'] = f'geo {src.layers[n][1]} ({len(got)})'
    city.has_inferred = sum(not t['surveyed'] for t in trees) > 2000
    canopy = src.raster(r'canopy|chm|tree-?height', avoid=r'cover|frac|mask|prob')
    if canopy is None and 'canopy' in src.layers:
        src._cache.pop('canopy', None)
        desc = (src.doc('canopy') or {}).get('raster') or {}
        if desc.get('bands'):
            B = read_bands(src.layers['canopy'][0], desc)
            canopy = B.get('height')
            if canopy is not None and 'cover' in B:
                city.canopy_cover = B['cover']
                canopy.data = np.where(B['cover'].data >= 0.4, canopy.data, 0).astype(np.float32)
            city.canopy_calibrated = True
        if canopy is None:
            src.unclaim('canopy')
    if canopy is not None and np.nanmax(canopy.data) <= 1.01:
        src.notes.append('v1 canopy raster looks like cover fraction; treated as 10 m canopy')
        canopy.data = canopy.data * 10
    # Extra v1 green polygons.
    for n in src.find(r'.', topics=topic):
        if n in BASE_LAYERS or n in names or not re.search(topic, src.layers[n][1]):
            continue
        if n not in ADAPTERS and re.search(r'park|green|verge|bed|lawn|woodland', n):
            got = [g for g in src.items(n) if g.get('footprint')]
            for g in got:
                g = dict(g)
                g.setdefault('kind', 'grass' if re.search('verge', n) else 'park')
                city.green.append(g)
            if got:
                city.sources[f'green:{n}'] = f'geo {src.layers[n][1]} ({len(got)})'
            else:
                src.unclaim(n)
    if canopy is not None:
        city.sources['canopy'] = f"geo canopy ({src.layers[canopy.name.split('.')[0]][1]})"
    have_heritage = any(t['hero'] and 'nparks' in t['source'].lower() for t in trees) or city.has_inferred
    if interim_dir and (canopy is None or not have_heritage):
        ic, it, used = interim_greenery(interim_dir)
        if canopy is None and ic is not None:
            canopy = ic; city.sources['canopy'] = used['canopy']
        if not have_heritage and it:
            trees = it + trees; city.sources['heritage'] = used['heritage']
    if canopy is None:
        city.sources['canopy'] = 'none (rule-based fill)'
    # Heritage and named trees first so duplicates from other sources lose.
    trees.sort(key=lambda t: (not t['hero'], not t['surveyed'], t['species'] is None))
    city.trees, city.canopy = trees, canopy


# ---------------------------------------------------------------- optional greenery, street and conflict adapters
def _polygons(items):
    return [i for i in items if i.get('footprint') and len(i['footprint']) >= 3]


@adapter('carriageways')
def _carriageways(src, city, name):
    city.extra_block += [('road', i) for i in _polygons(src.items(name))]


@adapter('footpaths')
@adapter('sidewalks')
def _footpaths(src, city, name):
    city.extra_block += [('path', i) for i in _polygons(src.items(name))]


@adapter('medians')
def _medians(src, city, name):
    for i in _polygons(src.items(name)):
        city.green.append(dict(i, kind='grass', id=i.get('id', 'median')))


def _at_grade(i):
    return (i.get('level') or 0) == 0 and not i.get('temporary')


@adapter('road-heights')
def _road_heights(src, city, name):
    ex = {i.get('edge') or i.get('id'): i for i in src.items(name)}
    for e in city.roads:
        i = ex.get(e['id'])
        if i and i.get('kind') == 'bridge' and i.get('offset') is not None:
            e['deckOffset'] = float(i['offset'])


@adapter('paths')
def _paths(src, city, name):
    got = [i for i in src.items(name) if _at_grade(i) and (i.get('points') or i.get('footprint'))]
    city.extra_block += [('path', dict(i, width=i.get('width') or 1.8)) for i in got]
    city.has_surveyed_paths = bool(got)
    if got:
        city.sources['paths'] = f'geo {src.layers[name][1]} ({len(got)})'


@adapter('crossings')
def _crossings(src, city, name):
    for i in src.items(name):
        if _at_grade(i) and i.get('points') and i.get('subtype') != 'informal':
            city.extra_block.append(('path', dict(i, extend=2.0, width=i.get('width') or 3.0)))


@adapter('structures')
def _structures(src, city, name):
    for i in src.items(name):
        k = i.get('kind')
        if k in ('linkway', 'overhead_bridge', 'footbridge', 'flyover', 'vehicle_bridge'):
            if (i.get('level') or 0) >= 0:
                city.extra_block.append(('deck', dict(i, width=i.get('width') or 3.0)))
        elif k == 'gantry' and _at_grade(i) and i.get('points'):
            city.extra_block.append(('conflict', dict(points=i['points'], width=3.0, extend=2.0)))


@adapter('furniture')
def _furniture(src, city, name):
    pole = {'lamp_post': 1.3, 'signal': 1.5, 'sign': 0.8, 'control_box': 1.5, 'bicycle_parking': 2.5, 'bench': 1.5, 'taxi_stand': 4}
    for i in src.items(name):
        if not _at_grade(i) or i.get('x') is None:
            continue
        k = i.get('kind')
        if k == 'bus_stop':
            city.extra_block.append(('conflict', dict(x=i['x'], z=i['z'], radius=4.0 if i.get('shelter') else 2.5)))
        elif k in pole and i.get('mount', 'pole') in ('pole', 'two_poles'):
            city.poles.append((i['x'], i['z'], pole[k]))


@adapter('mrt')
def _mrt(src, city, name):
    n = 0
    for s in (src.doc(name) or {}).get('stations', []):
        for e in s.get('exits') or []:
            if e.get('inArea', True) and e.get('kind', 'street') == 'street' and e.get('x') is not None:
                city.extra_block.append(('mrt', dict(x=e['x'], z=e['z'], radius=6.0)))
                h = e.get('heading')
                if h is not None and e.get('headingSource') == 'walk-graph':  # approach in front of the exit
                    city.extra_block.append(('mrt', dict(points=[[e['x'], e['z']], [e['x'] - 10 * np.sin(h), e['z'] - 10 * np.cos(h)]], width=6.0)))
                n += 1
        if s.get('structure') in ('at_grade', 'elevated') and s.get('footprint'):
            city.extra_block.append(('mrt', s))
    city.sources['mrtExits'] = f'geo {src.layers[name][1]} ({n})'


@adapter('planting')
def _planting(src, city, name):
    city.planting = src.items(name)
    city.sources['planting'] = f'geo {src.layers[name][1]} ({len(city.planting)})'


@adapter('conflicts')
def _conflicts(src, city, name):
    """Permanent keep-out polygons: {items:[{id, footprint, holes?}]}."""
    city.extra_block += [('conflict', i) for i in _polygons(src.items(name))]


def _ring(flat):
    return (np.cumsum(np.asarray(flat, float).reshape(-1, 2), 0) / 10).tolist()


def is_exit(typology, kind, name, area, height):
    """Matches the MRT exit shelters drawn by buildings/kits/utility."""
    kind = kind or ''
    if kind in ('roof', 'carport', 'pavilion') or typology == 'canopy':
        return False
    if not (typology == 'station' or re.search('train_station|subway_entrance', kind) or re.search(r'\bMRT\b', name or '')):
        return False
    return area <= 1800 and height <= 14 and not (kind == 'transportation' and area > 600 and height < 8)


def load_footprints(city, path):
    """Every mass in the buildings bake (buildings/core/data.ts), whatever its OSM layer or height."""
    doc = json.load(open(path))
    for b in doc['b']:
        parts = []
        for m in b['m']:
            r = np.array(_ring(m['p']))
            a = abs(np.dot(r[:, 0], np.roll(r[:, 1], 1)) - np.dot(r[:, 1], np.roll(r[:, 0], 1))) / 2
            parts.append((m, r.tolist(), a))
        area = sum(p[2] for p in parts)
        ex = not b.get('k') and is_exit(b.get('ty'), b.get('t'), b.get('n'), area, b.get('h') or 0)
        for m, r, _ in parts:
            city.footprints.append(dict(id=b['i'], footprint=r, holes=[_ring(o) for o in m.get('o', [])], base=m['y'][0], top=m['y'][1],
                                        exit=ex, roof=b.get('t') == 'roof' or b.get('ty') == 'canopy'))
    city.sources['footprints'] = f"buildings {doc.get('release')} ({len(doc['b'])})"


def load_city(data_dir, interim_dir=None, extra_dirs=(), use_staging=True, guides_dir=None):
    src = Sources(data_dir, extra_dirs, use_staging)
    city = City()
    city.default_y = float(src.manifest.get('groundY') or DEFAULT_Y)
    for n in ('buildings', 'water', 'land', 'green', 'ground', 'bridges', 'piers', 'rail', 'landmarks'):
        setattr(city, n, list(src.items(n)))
    roads, walks = src.doc('roads') or {}, src.doc('walks') or {}
    city.roads, city.road_nodes, city.walks = roads.get('edges', []), roads.get('nodes', []), walks.get('edges', [])
    cov = src.manifest.get('coverage', {})
    city.coverage = (cov.get('minX', -2560), cov.get('minZ', -2048), cov.get('maxX', 2304), cov.get('maxZ', 2560))
    load_terrain(src, city)
    load_greenery(src, city, interim_dir)
    for n, fn in ADAPTERS.items():
        if n in src.layers:
            fn(src, city, n)
    if guides_dir:  # optional published permanent conflicts from other teams
        for p in sorted(glob.glob(os.path.join(guides_dir, '*vegetation-conflicts*.json'))):
            city.extra_block += [('conflict', i) for i in _polygons(json.load(open(p)).get('items', []))]
    unused = [f'{n} ({o})' for n, (p, o) in src.layers.items() if o != 'v0' and n not in src.used]
    city.report = dict(layers=dict(src.used), inputs=city.sources, unusedStaged=unused, notes=src.notes)
    return city
