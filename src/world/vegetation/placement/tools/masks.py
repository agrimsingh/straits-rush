"""Exclusion geometry (exact) and context rasters (1-2 m)."""
import math
import re

import cv2
import numpy as np
import shapely
from shapely.geometry import LineString, Point, Polygon, box
from shapely.strtree import STRtree

from adapters import is_exit
from live import Field, live_landmarks

EXCLUSIONS = ['building', 'road', 'path', 'water', 'plaza', 'construction', 'parking', 'pitch', 'deck', 'mrt', 'landmark', 'conflict']
GREEN_KINDS = ['none', 'grass', 'meadow', 'park', 'garden', 'wood', 'scrub', 'flowerbed', 'wetland', 'cemetery', 'golf']


def poly(item):
    fp = item.get('footprint')
    if not fp or len(fp) < 3:
        return None
    p = Polygon(fp, [h for h in (item.get('holes') or []) if len(h) >= 3])
    if not p.is_valid:
        p = shapely.make_valid(p)
        parts = [g for g in parts_of(p)]
        p = shapely.union_all(parts) if parts else None
    return None if p is None or p.is_empty else p


def parts_of(g):
    if g is None or g.is_empty:
        return []
    if g.geom_type == 'Polygon':
        return [g]
    return [p for q in getattr(g, 'geoms', []) for p in parts_of(q)]


def line(pts):
    return LineString(pts) if pts and len(pts) >= 2 else None


def leaf_landmarks(items):
    for l in items:
        yield l
        yield from leaf_landmarks(l.get('subsites') or [])


class Grid:
    def __init__(self, rect, step):
        self.x0, self.z0, self.step = rect[0], rect[1], step
        self.w = int(math.ceil((rect[2] - rect[0]) / step)); self.h = int(math.ceil((rect[3] - rect[1]) / step))

    def empty(self, dt=np.uint8):
        return np.zeros((self.h, self.w), dt)

    def _px(self, coords):
        return np.round((np.asarray(coords)[:, :2] - (self.x0, self.z0)) / self.step * 8 - 4).astype(np.int32)

    def fill(self, img, geoms, v=1):
        for g in geoms:
            for p in parts_of(g):
                rings = [self._px(p.exterior.coords)] + [self._px(r.coords) for r in p.interiors]
                cv2.fillPoly(img, rings, v, lineType=cv2.LINE_8, shift=3)
        return img

    def stroke(self, img, pts, width, v=1):
        cv2.polylines(img, [self._px(pts)], False, v, max(1, int(round(width / self.step))), cv2.LINE_8, 3)

    def idx(self, x, z):
        c = np.clip(((np.asarray(x) - self.x0) / self.step).astype(int), 0, self.w - 1)
        r = np.clip(((np.asarray(z) - self.z0) / self.step).astype(int), 0, self.h - 1)
        return r, c

    def at(self, img, x, z):
        r, c = self.idx(x, z)
        return img[r, c]

    def centers(self):
        return self.x0 + (np.arange(self.w) + .5) * self.step, self.z0 + (np.arange(self.h) + .5) * self.step


def road_level(e):
    """'under', 'grade', 'sunk' or 'deck'."""
    layer = e.get('layer') or 0
    if e.get('tunnel') or e.get('passage'):
        return 'under'
    if e.get('bridge') or layer >= 1:
        return 'deck'
    if layer < 0:
        return 'sunk'
    return 'grade'


def shape_of(i):
    if i.get('footprint'):
        return poly(i)
    if i.get('points') and len(i['points']) >= 2:
        P = np.asarray(i['points'], float)[:, :2].copy()
        ext = i.get('extend', 0)
        ln = LineString(P)
        if ext and ln.length > 0.1:
            for a in (0, -1):
                d = P[a] - np.array(ln.interpolate(1.0 if a == 0 else ln.length - 1.0).coords[0])
                n = np.hypot(*d)
                if n > 1e-6:
                    P[a] = P[a] + d / n * ext
            return LineString(P).buffer(i.get('width', 2) / 2, cap_style='flat')
        return ln.buffer(i.get('width', 2) / 2, quad_segs=2)
    if i.get('x') is not None and i.get('radius'):
        return Point(i['x'], i['z']).buffer(i['radius'], quad_segs=4)
    return None


def _unduplicated(ln, tree, dist=3.0):
    seg = shapely.get_coordinates(shapely.segmentize(ln, 4.0))
    mid = (seg[:-1] + seg[1:]) / 2
    hit = np.zeros(len(mid), bool)
    hit[tree.query(shapely.points(mid), predicate='dwithin', distance=dist)[0]] = True
    if not hit.any():
        return ln
    if hit.all():
        return None
    return shapely.line_merge(shapely.multilinestrings([seg[i:i + 2] for i in np.flatnonzero(~hit)]))


class Masks:
    def __init__(self, city, rules):
        self.city, self.rules = city, rules
        ex = rules['exclusions']
        self.geoms = {k: [] for k in EXCLUSIONS}
        self.margins = dict(ex['margin'])
        G = self.geoms
        live = city.live
        self.fields = {}
        if live:  # queried through distance fields; the outlines only feed context rasters and maps
            self.margins.update(rules['live']['margin'])
            for k, names in (('road', ['road']), ('path', ['sidewalk', 'path', 'hardmedian']), ('water', ['water'])):
                self.fields[k] = Field(live, names)
            G['landmark'] = live_landmarks(city)

        # Buildings: per part, so high overhangs don't sterilise the ground.
        skip_b = set()
        for l in ([] if live else city.landmarks):
            for s in leaf_landmarks([l]):
                self._landmark(s, ex, skip_b)
        self.exits = []  # MRT entrance shelters
        for f in city.footprints:
            g = poly(f)
            if g is None or f['id'] in skip_b:
                continue
            if f['exit']:
                self.exits.append(g)
            # Masses high overhead block trunks without squeezing the crowns beside them.
            G['deck' if f['roof'] or f['base'] > 2 else 'building'].append(g)
        drawn = {f['id'] for f in city.footprints}
        for b in city.buildings:
            if b['id'] in skip_b or b.get('hidden'):
                continue
            if (b.get('layer') or 0) < 0 and (b['id'] in drawn or (b.get('height') or 0) < 10 or b.get('heightSource') == 'estimated'):
                continue
            if b['id'] not in drawn and not b.get('underConstruction') and is_exit(b.get('typology'), b.get('type'), b.get('name'), b.get('areaM2') or 0, b.get('height') or 0):
                g = poly(b)
                if g is not None:
                    self.exits.append(g)
            parts = b.get('parts') or [b]
            for p in parts:
                base = p.get('minHeight') or 0
                if base > ex['overheadMin']:
                    continue
                g = poly(p)
                if g is None:
                    continue
                if b.get('type') == 'roof' or b.get('typology') == 'canopy' or base > 2:
                    G['deck'].append(g)
                else:
                    G['building'].append(g)

        deck_clear = ex['deckHeadroom']
        for e in city.roads:
            lv = road_level(e)
            ln = line(e['points'])
            if ln is None or lv == 'under':
                continue
            w = (e.get('width') or 6) / 2
            if lv == 'deck':
                if self._low_deck(e, deck_clear):
                    G['deck'].append(ln.buffer(w + 0.5, quad_segs=3))
                continue
            if lv == 'sunk' and e.get('class') == 'service':
                continue
            if not live:
                G['road'].append(ln.buffer(w, quad_segs=4))
        # OSM footways that duplicate a surveyed path would double its width; keep only the surveyed one.
        lta = [LineString(i['points']) for k, i in city.extra_block if k == 'path' and i.get('kind') and len(i.get('points') or []) > 1]
        lta_tree = STRtree(lta) if lta else None
        for e in city.walks:
            ln = line(e['points'])
            if ln is None or e.get('tunnel') or e.get('passage') or (e.get('layer') or 0) < 0:
                continue
            lvl = str(e.get('level') or '0')
            if all(v.strip().startswith('-') for v in lvl.split(';')) or e.get('class') == 'corridor':
                continue
            w = (e.get('width') or 2) / 2
            if lta_tree is not None and e.get('class') in ('footway', 'cycleway') and w <= 1.25 and not e.get('bridge'):
                ln = _unduplicated(ln, lta_tree)
                if ln is None:
                    continue
            if e.get('bridge') or (e.get('layer') or 0) >= 1:
                if (e.get('layer') or 0) <= 1:
                    G['deck'].append(ln.buffer(w, quad_segs=2))
                continue
            G['path'].append(ln.buffer(w, quad_segs=3))
        for b in city.bridges:
            if b.get('form') == 'area' and (b.get('layer') or 1) <= 1:
                g = poly(b)
                if g is not None and not re.search(ex['highDecks'], b.get('name') or '', re.I):
                    G['deck'].append(g)
        for p in city.piers:
            g = poly(p) if p.get('footprint') else (line(p.get('points')).buffer((p.get('width') or 3) / 2) if p.get('points') else None)
            if g is not None:
                G['deck'].append(g)

        water = [poly(w) for w in city.water if (w.get('layer') or 0) <= 0 and (w.get('layer') or 0) > -1]
        land = shapely.union_all([g for g in map(poly, city.land) if g is not None])
        self.land = land
        if not land.is_empty:
            water.append(box(*city.coverage).difference(land))
        G['water'] = [] if live else [w for w in water if w is not None]

        # Green areas.
        lawns = rules['lawns']
        self.green = []      # (kind, geom, item)
        self.lawns = []
        self.courts = []     # pitches, without the big named lawns and playgrounds
        sp = lawns['sports']
        pitches = STRtree([g for g in (poly(i) for i in city.green if i.get('kind') == 'pitch') if g is not None])
        for i in city.green:
            g = poly(i)
            if g is None or (i.get('layer') or 0) != 0:
                continue
            k, name = i.get('kind'), i.get('name') or ''
            if re.search(r'roof', name, re.I):
                continue
            # Treeless turf beside a pitch is a sports green.
            green_ = (k in ('grass', 'meadow') and i.get('canopyCover') is not None and i['canopyCover'] < sp['maxCover']
                      and sp['area'][0] < g.area < sp['area'][1] and len(pitches.query(g, predicate='dwithin', distance=sp['near'])))
            if green_ or i.get('id') in lawns['ids'] or (name in lawns['names']):
                self.lawns.append(g); self.green.append(('lawn', g, i)); continue
            if k in ('pitch', 'playground') or re.search(r'skate', name, re.I):
                G['pitch'].append(g)
                if k == 'pitch':
                    self.courts.append(g)
                continue
            if k not in GREEN_KINDS:
                k = 'grass'
            k = rules.get('designations', {}).get(i.get('designation') or '', k)
            self.green.append((k, g, i))
        beds = [g for k, g, i in self.green if k in ('grass', 'garden', 'flowerbed', 'scrub', 'wood') and not i.get('estimated')]
        bed_tree = STRtree(beds)
        for i in city.ground:
            g = poly(i)
            if g is None or (i.get('layer') or 0) < 0:
                continue
            k = i.get('kind')
            if k in ('plaza', 'cycleway'):
                hits = [beds[j] for j in bed_tree.query(g, predicate='intersects') if beds[j].area < g.area * 0.6]
                if hits:
                    g = g.difference(shapely.union_all(hits))
                G['plaza'].append(g)
            elif k == 'construction' or k == 'parking':
                if k == 'parking' and i.get('surface') in ('grass', 'grass_paver'):
                    continue
                G[k].append(g)
            elif k in ('sand', 'bare_rock'):
                G['plaza'].append(g)
        G['mrt'] += [g.buffer(ex['exitClear'], quad_segs=4) for g in self.exits]
        self.exit_tree = STRtree(self.exits) if self.exits else None
        self.court_tree = STRtree(self.courts) if self.courts else None
        for r in city.rail:
            k = r.get('kind')
            if r.get('form') == 'point' and k == 'entrance':
                G['mrt'].append(Point(r['x'], r['z']).buffer(ex['mrtRadius'], quad_segs=6))
            elif r.get('form') == 'line' and k in ('rail', 'light_rail', 'monorail', 'platform', 'subway') and not r.get('tunnel') and (r.get('layer') or 0) == 0 and not r.get('bridge'):
                G['mrt'].append(LineString(r['points']).buffer(3))
        high = {e['id'] for e in city.roads if e.get('deckOffset', 0) >= deck_clear}
        for k, i in city.extra_block:
            if k == 'deck' and (re.search(ex['highDecks'], i.get('name') or '', re.I) or (i.get('edges') and all(e in high for e in i['edges']))):
                continue
            if k == 'deck' and isinstance(i.get('clearance'), (int, float)) and i['clearance'] >= deck_clear:
                continue
            g = shape_of(i)
            if g is not None and g.area > 0.05:
                G[k].append(g)
        for k, i in city.extra_block if live else ():
            if k == 'path':  # crossings reaching past the kerb
                (x0, z0), (x1, z1) = i['points'][0], i['points'][-1]
                d = np.array([x1 - x0, z1 - z0]); n = np.hypot(*d)
                if n < 1:
                    continue
                e = d / n * i.get('extend', 0)
                px = lambda x, z: (int((x - live.rect[0]) / live.step), int((z - live.rect[1]) / live.step))
                cv2.line(self.fields['path'].hit, px(x0 - e[0], z0 - e[1]), px(x1 + e[0], z1 + e[1]), 1, max(1, int(i['width'] / live.step)))
        if live:
            G['path'] = []
            f = self.fields['path']; f.d = cv2.distanceTransform(1 - f.hit, cv2.DIST_L2, 5) * live.step - live.step / 2
        for c in ex.get('conflicts', []):
            G['conflict'].append(Polygon(c['polygon']) if 'polygon' in c else Point(*c['at']).buffer(c.get('r', 5)))

        self._implicit_walks()
        self.geoms = {k: [p for g in v for p in parts_of(g)] for k, v in G.items()}
        self._index()
        self._context()

    def _low_deck(self, e, headroom):
        if 'deckOffset' in e:
            return e['deckOffset'] < headroom and not re.search(self.rules['exclusions']['highDecks'], e.get('name') or '', re.I)
        if re.search(self.rules['exclusions']['highDecks'], e.get('name') or '', re.I):
            return False
        return (e.get('layer') or 1) <= 1

    def _landmark(self, s, ex, skip_b):
        sid = s.get('id', '')
        g = poly(s)
        if sid.startswith('supertree-') and s.get('anchor'):
            skip_b.update(s.get('buildings') or [])
            a = s['anchor']
            self.geoms['landmark'].append(Point(a['x'], a['z']).buffer(ex['supertreeTrunk']))
        elif g is not None and not s.get('buildings') and s.get('kind') in ('landmark', 'tower') and not s.get('interior'):
            # Buildings already block; this catches structures OSM lacks. Live clearances do the rest.
            self.geoms['landmark'].append(g)
        elif sid in ex['landmarkIds'] and g is not None:
            self.geoms['landmark'].append(g)

    def _implicit_walks(self):
        """Footpaths tagged on the carriageway but not drawn: reserve a strip behind the planting verge."""
        cfg = self.rules['implicitFootpath']
        if self.city.has_surveyed_paths:
            return
        paths = STRtree(self.geoms['path']) if self.geoms['path'] else None
        for e in self.city.roads:
            sw = e.get('sidewalk')
            if not sw or road_level(e) != 'grade' or e.get('class', '').startswith(('motorway', 'service')):
                continue
            ln = line(e['points'])
            for side, sign in (('left', -1), ('right', 1)):  # negative shapely offset is left in (x, z-south)
                if not (sw in ('both', 'yes', side) or f'{side}=yes' in sw):
                    continue
                off = (e.get('width') or 6) / 2 + cfg['verge'] + cfg['width'] / 2
                try:
                    c = ln.offset_curve(sign * off)
                except Exception:
                    continue
                if c.is_empty:
                    continue
                g = c.buffer(cfg['width'] / 2, cap_style='flat')
                if paths is not None and len(paths.query(g)):
                    continue
                self.geoms['path'].append(g)

    def _index(self):
        self.trees_idx = {}
        allg, allk = [], []
        for ki, k in enumerate(EXCLUSIONS):
            arr = np.array(self.geoms[k], dtype=object)
            # Split huge shapes so queries stay cheap.
            pieces = []
            for g in arr:
                pieces.extend(_split(g))
            arr = np.array(pieces, dtype=object)
            shapely.prepare(arr)
            self.trees_idx[k] = (STRtree(arr), arr)
            allg.extend(pieces); allk.extend([ki] * len(pieces))
        self.allg = np.array(allg, dtype=object)
        self.allk = np.array(allk)
        self.all_tree = STRtree(self.allg)
        self.mvec = {'tree': np.array([self.margins[k][0] for k in EXCLUSIONS]),
                     'shrub': np.array([self.margins[k][1] for k in EXCLUSIONS])}

    def blocked(self, x, z, kind='tree', extra=0.0, ignore=()):
        """Return per point the index of a violated exclusion or -1."""
        x = np.atleast_1d(np.asarray(x, float)); z = np.atleast_1d(np.asarray(z, float))
        out = np.full(len(x), -1)
        if not len(x):
            return out
        pts = shapely.points(x, z)
        m = self.mvec[kind] + extra
        for mv in np.unique(m):
            ks = [i for i in range(len(EXCLUSIONS)) if m[i] == mv and EXCLUSIONS[i] not in ignore]
            sub = ks
            key = (tuple(sub), float(mv))
            if not hasattr(self, '_sub'):
                self._sub = {}
            if key not in self._sub:
                sel = np.isin(self.allk, sub)
                self._sub[key] = (STRtree(self.allg[sel]), self.allk[sel])
            t, kk = self._sub[key]
            a, b = t.query(pts, predicate='dwithin', distance=float(mv)) if mv > 0 else t.query(pts, predicate='intersects')
            out[a] = kk[b]
        for k, f in self.fields.items():
            if k not in ignore:
                ki = EXCLUSIONS.index(k)
                out[(f.dist(x, z) <= max(m[ki], 0))] = ki
        return out

    def narrow_ok(self, x, z):
        """Trunk spots inside a narrow live verge."""
        ok = self.city.live.is_(['verge'], x, z) & (self.dist('road', x, z, 5) >= 0.7) & (self.dist('path', x, z, 5) >= 0.2)
        I = np.flatnonzero(ok)
        if len(I):
            ok[I] = self.blocked(x[I], z[I], 'tree', 0.02, ignore=('road', 'path')) < 0
        return ok

    def violations(self, x, z, kind='tree', slack=0.0):
        pts = shapely.points(np.asarray(x, float), np.asarray(z, float))
        res = {}
        for ki, k in enumerate(EXCLUSIONS):
            t, _ = self.trees_idx[k]
            if k in self.fields:
                d = self.fields[k].dist(x, z)
                res[k] = {'inside': int((d <= 0).sum()), 'withinMargin': int((d < self.mvec[kind][ki] - slack).sum()), 'margin': float(self.mvec[kind][ki])}
                continue
            inside = len(np.unique(t.query(pts, predicate='intersects')[0]))
            m = self.mvec[kind][ki] - slack
            near = len(np.unique(t.query(pts, predicate='dwithin', distance=m)[0])) if m > 0 else inside
            res[k] = {'inside': inside, 'withinMargin': near, 'margin': float(self.mvec[kind][ki])}
        return res

    def dist(self, k, x, z, cap=30.0):
        t, _ = self.trees_idx[k]
        x = np.atleast_1d(np.asarray(x, float)); z = np.atleast_1d(np.asarray(z, float))
        out = np.full(len(x), cap)
        if k in self.fields:
            return np.minimum(out, self.fields[k].dist(x, z))
        if not len(x) or not len(self.geoms[k]):
            return out
        (a, _), d = t.query_nearest(shapely.points(x, z), max_distance=cap, return_distance=True, all_matches=False)
        out[a] = d
        return out

    def exit_dist(self, x, z, cap=30.0):
        return self._nearest(self.exit_tree, x, z, cap)

    def court_dist(self, x, z, cap=30.0):
        return self._nearest(self.court_tree, x, z, cap)

    def _nearest(self, tree, x, z, cap):
        x = np.atleast_1d(np.asarray(x, float)); z = np.atleast_1d(np.asarray(z, float))
        out = np.full(len(x), cap)
        if tree is not None and len(x):
            (a, _), d = tree.query_nearest(shapely.points(x, z), max_distance=cap, return_distance=True, all_matches=False)
            out[a] = d
        return out

    def in_lawn(self, x, z, pad=0.0):
        pts = shapely.points(np.atleast_1d(x), np.atleast_1d(z))
        out = np.zeros(len(pts), bool)
        if pad < 0:  # the lawn shrunk by -pad
            if not hasattr(self, '_inner'):
                self._inner = {}
            if pad not in self._inner:
                self._inner[pad] = STRtree([g.buffer(pad) for g in self.lawns] or [Point(1e9, 1e9).buffer(1)])
            a, _ = self._inner[pad].query(pts, predicate='intersects')
            out[a] = True
            return out
        a, _ = self.lawn_tree.query(pts, predicate='dwithin', distance=pad) if pad else self.lawn_tree.query(pts, predicate='intersects')
        out[a] = True
        return out

    def _context(self):
        g = self.grid = Grid(self.city.coverage, 1.0)
        kind = g.empty()
        order = {k: i for i, k in enumerate(['grass', 'meadow', 'golf', 'cemetery', 'park', 'garden', 'scrub', 'wood', 'wetland', 'flowerbed'])}
        self.site = g.empty(np.int32)
        self.sites = [None]
        for k, geom, it in sorted(self.green, key=lambda q: (order.get(q[0], 99), -q[1].area)):
            g.fill(kind, [geom], len(GREEN_KINDS) if k == 'lawn' else GREEN_KINDS.index(k))
            self.sites.append(it)
            g.fill(self.site, [geom], len(self.sites) - 1)
        self.kind = kind
        self.lawn_tree = STRtree(self.lawns) if self.lawns else STRtree([Point(1e9, 1e9).buffer(1)])
        self.bmask = g.fill(g.empty(), self.geoms['building'] + self.geoms['landmark'])
        self.rmask = g.fill(g.empty(), self.geoms['road'])
        self.hard = g.fill(self.bmask | self.rmask, [q for k in EXCLUSIONS if k not in ('building', 'road', 'landmark') for q in self.geoms[k]])
        if self.fields:
            X, Z = np.meshgrid(*g.centers())
            live = self.city.live
            self.rmask = live.at(X, Z, self.fields['road'].hit)
            self.hard = self.hard | self.rmask | live.at(X, Z, self.fields['path'].hit) | live.at(X, Z, self.fields['water'].hit)
        self.wmask = g.fill(g.empty(), [poly(w) for w in self.city.water if (w.get('areaM2') or 0) > 1500 and w.get('cutsLand') or w.get('kind') in ('lake', 'pond', 'water')])
        self.dbuild = cv2.distanceTransform(1 - self.bmask, cv2.DIST_L2, 3)
        self.droad = cv2.distanceTransform(1 - self.rmask, cv2.DIST_L2, 3)
        self.dwater = cv2.distanceTransform(1 - self.wmask, cv2.DIST_L2, 3)

        # Canopy on a 2 m grid aligned with the mask grid.
        c = self.cgrid = Grid(self.city.coverage, 2.0)
        xs, zs = c.centers()
        if self.city.canopy is not None:
            X, Z = np.meshgrid(xs, zs)
            ch = self.city.canopy.sample(X, Z, fill=0.0).astype(np.float32)
        else:
            k2 = cv2.resize(self.kind, (c.w, c.h), interpolation=cv2.INTER_NEAREST)
            prior = self.rules['areas']['fallbackCanopy']
            ch = np.zeros((c.h, c.w), np.float32)
            for k, v in prior.items():
                ch[k2 == GREEN_KINDS.index(k)] = v
            rng = np.random.default_rng(7)
            n = cv2.GaussianBlur(rng.random((c.h, c.w)).astype(np.float32), (0, 0), 6)
            n = (n - n.mean()) / (n.std() + 1e-6)
            ch = np.where(ch * (0.6 + 0.4 * n) > 3, 10 + 3 * n, 0).astype(np.float32)
        b2 = cv2.resize(self.bmask * 255, (c.w, c.h), interpolation=cv2.INTER_AREA) > 127
        self.canopy = np.where(b2, ch * 0.5, ch).astype(np.float32)
        cover = (self.canopy > self.rules['areas']['canopyMin']).astype(np.float32)
        self.measured = cover
        if self.city.canopy_cover is not None:
            self.measured = self.city.canopy_cover.sample(X, Z, fill=0.0).astype(np.float32)
        self.cover_near = cv2.GaussianBlur(cover, (0, 0), 2.5)    # ~5 m
        self.cover_wide = cv2.GaussianBlur(cover, (0, 0), 12)     # ~25 m
        self.chm_max = cv2.dilate(self.canopy, np.ones((5, 5), np.uint8))

    def kind_at(self, x, z):
        return self.grid.at(self.kind, x, z)


def _split(g, size=256.0):
    x0, z0, x1, z1 = g.bounds
    if max(x1 - x0, z1 - z0) <= size * 1.5:
        return [g]
    if x1 - x0 >= z1 - z0:
        m = (x0 + x1) / 2
        halves = (box(x0 - 1, z0 - 1, m, z1 + 1), box(m, z0 - 1, x1 + 1, z1 + 1))
    else:
        m = (z0 + z1) / 2
        halves = (box(x0 - 1, z0 - 1, x1 + 1, m), box(x0 - 1, m, x1 + 1, z1 + 1))
    return [q for h in halves for p in parts_of(g.intersection(h)) for q in _split(p, size)]
