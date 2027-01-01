"""Fill verges along photographed stretches of the race routes (verges.json), over the finished placement.

Walks both sides of each ground-level route and finds the first plantable ground that the race leaves
standing. Only the sides that `streets` describes from photos are touched: where that edge has no understory
or no trees it gets the hedge, bed, shrubs or trees the photos show. Every other stretch keeps its planting
as it is. Inside a described stretch, generated trees that grow through race dressing, railings or
spectators step aside, and generated planting that the stretch clears or restyles changes.
"""
import json
import math
import os
import re
from collections import Counter, defaultdict

import cv2
import numpy as np
import shapely
from scipy.spatial import cKDTree
from shapely.geometry import LineString, Polygon, box
from shapely.strtree import STRtree

from citywide import junctions
from common import FLAG_HERO, FLAG_MEDIAN, FLAG_SURVEYED, HOME, heading_facing, pick, stable_hash, stable_unit
from edits import shaped
from live import mask_geom, xz
from masks import poly
from overrides import zone
from planting import SRC_BED, SRC_CORRIDOR, SRC_SHRUB, Hash, resample
from sightlines import occlusion

VERGES = os.path.join(HOME, 'verges.json')
STEP, RAY = 1.5, 0.5


def _index(geoms):
    g = [q for q in geoms if q is not None and not q.is_empty]
    return STRtree(g) if g else None


def _hits(tree, X, Z, pad=0.0):
    out = np.zeros(len(X), bool)
    if tree is not None and len(X):
        pts = shapely.points(X, Z)
        a, _ = tree.query(pts, predicate='dwithin', distance=pad) if pad > 0 else tree.query(pts, predicate='intersects')
        out[a] = True
    return out


def race_bands(track):
    """Verge bands a track clears only while it is raced (left out of race.bin by export-live.ts)."""
    out = []
    for o in (track.get('clearance') or {}).get('overrides', []):
        if o.get('polygon') and o.get('action', 'suppress') == 'suppress' and o['id'].startswith('verge') and o.get('layers') == ['vegetation']:
            out.append(poly({'footprint': o['polygon']}))
    return _index(out)


class Verges:
    def __init__(self, pl, cor, P, cfg):
        self.pl, self.cor, self.rt, self.cfg = pl, cor, pl.routes, cfg
        self.M, self.L, self.cat = pl.M, pl.city.live, pl.cat
        self.spec = list(self.cat.values())
        self.P = {k: np.array(v) for k, v in P.items()}
        self.rng = np.random.default_rng(419)
        self.added = []
        self.acc_rng = np.random.default_rng(421)
        self.extra, self.extra_rng, self.extra_at = [], np.random.default_rng(420), Hash(8.0)
        self.survey = defaultdict(list)
        self.log = defaultdict(Counter)
        L = self.L
        f = os.path.join(L.dir, 'turf.bin')
        self.turf = np.fromfile(f, np.uint8).reshape(L.race.shape) if os.path.exists(f) else None
        self.g = self.rt.g

        site = L.doc.get('site') or {}
        C = [(c.get('affects', 'all'), mask_geom(c)) for c in site.get('clearances', [])]
        self.no_tree = _index([g for a, g in C if a in ('all', 'trees')])
        self.no_under = _index([g for a, g in C if a in ('all', 'understory')] + [mask_geom(m) for m in L.doc.get('cityMasks', []) if m.get('under')])
        self.site = np.array(site.get('plants', []), float).reshape(-1, 3)

        self.skip = _index([box(*r) for r in cfg.get('skip', [])] + [Polygon(l['zone']) for l in pl.layouts])
        self.cuts = _index([poly({'footprint': c}) for t in self.rt.tracks for c in t.get('cuts', [])])
        self.stands = _index([q for q in (poly({'footprint': s['footprint']}) for s in L.track.get('stands', []) if s.get('footprint')) if q is not None and q.area > 400])
        self.crowd = _index([shapely.LineString([r[:2], r[2:]]) if r[:2] != r[2:] else shapely.Point(r[:2]) for t in self.rt.tracks for r in t.get('crowd', [])])
        self.rails = _index([shapely.LineString(xz(r, 2)) for r in site.get('rails', [])])
        posts = np.array(site.get('posts', []), float).reshape(-1, 2)
        self.posts = cKDTree(posts) if len(posts) else None
        # Walks the ground layer draws, in case the sim surface misses one.
        self.walks = _index([shapely.LineString(xz(w['pts'])).buffer(max(w['width'] or 2, 1.5) / 2, quad_segs=2) for w in L.doc.get('walks', [])
                             if w['owner'] == 'ground' and w['grade'] == 'ground' and len(w['pts']) >= 6])
        self.J = junctions(pl)

        # Hand-cleared ground stays clear.
        keep_t, keep_u = [], []
        for e in pl.overrides.get('zones', []):
            if e['op'] != 'remove' or e['id'] in cfg.get('override', []):
                continue
            g = zone(e, self.M)
            what = e.get('what', 'trees')
            if what != 'under':
                keep_t.append(g)
            if what in ('under', 'all'):
                keep_u.append(g)
        for e in cfg.get('keepOpen', []):
            g = zone(e, self.M)
            keep_t.append(g)
            if e.get('what') == 'all':
                keep_u.append(g)
        self.keep_t, self.keep_u = _index(keep_t), _index(keep_u)
        self.views = []
        sl = pl.overrides.get('sightlines') or {}
        for v in sl.get('views', []):
            m = sl['landmarks'][v['to']]
            self.views.append(([v['from'][0], v.get('eye', 2.0), v['from'][1]], v.get('at', m['at']), v.get('half', m['half']), v.get('h', m['h'])))
        self._streets(cfg.get('streets', []))
        self.hand = self._hand()

    def _streets(self, streets):
        """Index the photographed stretches, with each side's settings resolved."""
        looks = self.cfg.get('looks', {})

        def side(e, k):
            out = {}
            for part in (e.get('both', {}), e.get(k, {})):
                for name in ([part['look']] if isinstance(part.get('look'), str) else part.get('look', [])):
                    out.update(looks[name])
                out.update({a: b for a, b in part.items() if a != 'look'})
            # A side gets only what its entry names.
            return {'trees': False, 'beds': False, 'layers': [], **out} if out else out
        self.streets = [(e['track'], {'left': side(e, 'left'), 'right': side(e, 'right')}) for e in streets]
        P, D, K = [np.zeros((0, 2))], [np.zeros((0, 2))], []
        for i, e in enumerate(streets):
            p, d, _, _ = resample(e['line'], 2.0, 0.5)
            P.append(p); D.append(d); K += [i] * len(p)
        self.reach = _index([LineString(e['line']).buffer(self.cfg['search'] + 10, cap_style='flat') for e in streets])
        self.street_at = cKDTree(np.vstack(P)) if K else None
        self.street_dir, self.street_of = np.vstack(D), np.array(K, int)

    def observed(self, tid, x, z, d, side):
        """What photos show on this side of the route here, or None. Sides follow the stretch's own direction."""
        if self.street_at is None:
            return None
        dist, j = self.street_at.query([x, z], k=min(8, self.street_at.n), distance_upper_bound=self.cfg.get('streetSnap', 8))
        hits = [(self.streets[self.street_of[q]][0] != tid, r, q) for r, q in zip(np.atleast_1d(dist), np.atleast_1d(j)) if math.isfinite(r)]
        if not hits:
            return None
        q = min(hits)[2]
        if self.street_dir[q] @ d < 0:
            side = 'right' if side == 'left' else 'left'
        return self.streets[self.street_of[q]][1][side] or None

    # ------------------------------------------------------------ existing planting
    def _existing(self):
        P, cfg = self.P, self.cfg
        X, Z = P['x'], P['z']
        T = np.array([s.is_tree for s in self.spec])[P['sp']]
        self.keep = np.ones(len(X), bool)
        # Generated trees growing through fences, barriers and props step aside.
        g = self.g
        hit = g.empty()
        D = self.L.dressing
        r, c = g.idx(D[:, 0], D[:, 2]); hit[r, c] = 1
        near = cv2.distanceTransform(1 - hit, cv2.DIST_L2, 3) * g.step
        clash = T & (g.at(near, X, Z) < cfg['clash']) & ((P['flags'] & (FLAG_SURVEYED | FLAG_HERO)) == 0) & ~_hits(self.skip, X, Z)
        I = np.flatnonzero(T & ~clash & ((P['flags'] & FLAG_SURVEYED) == 0))
        clash[I[_hits(self.crowd, X[I], Z[I], 1.2) | _hits(self.rails, X[I], Z[I], 0.5)]] = True
        I = np.flatnonzero(T & ~clash & ((P['flags'] & (FLAG_SURVEYED | FLAG_HERO)) == 0))
        clash[I[_hits(self.stands, X[I], Z[I], cfg['standClear'])]] = True
        clash &= ~_hits(self.skip, X, Z) & _hits(self.reach, X, Z)
        self.pl.stats['verges:clashMoved'] = self._step_aside(clash, T)
        self.T = T
        self.alive = self.keep & (g.at(self.L.race, X, Z) == 0)
        self.alive[T] &= ~_hits(self.no_tree, X[T], Z[T])
        self.alive[~T] &= ~_hits(self.no_under, X[~T], Z[~T])
        self.dia = np.array([s.crown for s in self.spec])[P['sp']] * P['scale'] * P['spread']
        self.mine_t, self.mine_u = Hash(20.0), Hash(8.0)
        self.looks = Hash(24.0)  # species and variant of nearby trees, so neighbours differ

    def _step_aside(self, clash, T):
        """Move each clashing trunk to the nearest clear spot in reach; the rest stay where they are.
        The gap narrows in steps so that trees on narrow verges keep their place in the row."""
        P, c, M = self.P, self.cfg, self.M
        X, Z = P['x'], P['z']
        ring = np.array([(r * math.cos(a), r * math.sin(a)) for r in np.arange(0.3, c['clashReach'] + .01, 0.3) for a in np.linspace(0, 2 * math.pi, 16, endpoint=False)])
        others = cKDTree(np.stack([X, Z], 1)[T & ~clash])
        moved = Hash(10.0); n = 0
        for i in np.flatnonzero(clash):
            x, z = X[i] + ring[:, 0], Z[i] + ring[:, 1]
            pit = bool(P['pit'][i])
            ok = (self.g.at(self.L.race, x, z) == 0) & (M.blocked(x, z, 'tree', 0.0, ignore=('path', 'plaza') if pit else ()) < 0)
            ok &= ~M.in_lawn(x, z, 0.5) & (others.query(np.stack([x, z], 1))[0] > 3)
            J = np.flatnonzero(ok)
            if not len(J):
                continue
            x, z = x[J], z[J]
            bad = _hits(self.crowd, x, z, c['crowdClear']) | _hits(self.stands, x, z, c['standClear']) | _hits(self.no_tree, x, z, 0.5) | _hits(self.keep_t, x, z) | _hits(self.cuts, x, z, 0.5) | _hits(self.skip, x, z)
            if not pit:
                bad |= _hits(self.walks, x, z, 0.0) | ~self.L.at(x, z, self.L.soft)
            x, z = x[~bad], z[~bad]
            if not len(x):
                continue
            dr, dk = self.rt.race(x, z), M.dist('road', x, z, 5)
            for gap in c['clashGap']:
                good = (dr >= gap) & (dk >= gap) & ~_hits(self.rails, x, z, gap)
                spot = next(((a, b) for a, b in zip(x[good], z[good]) if moved.free(a, b, 0, floor=3)), None)
                if spot:
                    X[i], Z[i] = spot; P['y'][i] = self.pl.city.ground_y(np.array([spot[0]]), np.array([spot[1]]))[0]
                    moved.add(*spot, 0); clash[i] = False; n += 1
                    break
        return n

    def _occupy(self, bands):
        """Index what this track's race leaves standing."""
        P = self.P
        ok = self.alive & ~_hits(bands, P['x'], P['z'])
        self.occ, self.socc = Hash(20.0), Hash(8.0)
        for i in np.flatnonzero(ok & self.near):
            (self.occ if self.T[i] else self.socc).add(P['x'][i], P['z'][i], self.dia[i] if self.T[i] else 1.4)
        for x, z, t in self.site:
            (self.occ if t else self.socc).add(x, z, 8.0 if t else 1.4)

    def tree_free(self, x, z, floor, dia=0.0, k=0.5):
        return self.occ.free(x, z, dia, k, floor) and self.mine_t.free(x, z, dia, k, floor)

    def under_free(self, x, z, floor):
        return self.socc.free(x, z, 0, floor=floor) and self.mine_u.free(x, z, 0, floor=floor)

    # ------------------------------------------------------------ ground
    def paved(self, X, Z):
        """Open ground the ground layer draws as hard standing."""
        if self.turf is None:
            return np.zeros(np.shape(X), bool)
        t = self.g.at(self.turf, X, Z)
        return (t > 0) & (t < self.cfg['turf']) & ~self.L.is_(['verge', 'median'], X, Z)

    def _blocked(self, X, Z, kind, extra, hard):
        # Large mapped plazas that the ground layer draws as lawn count as turf.
        lawn = self.turf is not None and not hard
        out = self.M.blocked(X, Z, kind, extra, ignore=('plaza',) if lawn else ()) >= 0
        if lawn:
            unknown = self.g.at(self.turf, X, Z) == 0
            if unknown.any():
                out[unknown] = self.M.blocked(X[unknown], Z[unknown], kind, extra) >= 0
        return out

    def _ground(self, X, Z, bands, clear, hard=False):
        a, L = self.pl.area, self.L
        soft = L.at(X, Z, L.soft)
        if self.turf is not None and not hard:
            soft = soft | (L.is_(['plaza'], X, Z) & (self.g.at(self.turf, X, Z) >= self.cfg['turf']))
        ok = (X >= a[0]) & (X < a[2]) & (Z >= a[1]) & (Z < a[3]) & (self.rt.race(X, Z) > clear) & soft
        ok &= self.paved(X, Z) if hard else ~self.paved(X, Z)
        I = np.flatnonzero(ok)
        x, z = X[I], Z[I]
        ok[I] = ~(_hits(self.skip, x, z) | _hits(bands, x, z, 0.8) | _hits(self.cuts, x, z, 0.5) | _hits(self.walks, x, z, 0.3) | _hits(self.crowd, x, z, 1.0))
        return ok

    def bed_ok(self, X, Z, bands, edge=0, hard=False):
        ok = self._ground(X, Z, bands, self.cfg['bedClear'], hard)
        I = np.flatnonzero(ok)
        x, z = X[I], Z[I]
        if len(I):
            ok[I] = ~self._blocked(x, z, 'shrub', 0.15, hard) & ~self.M.in_lawn(x, z, -edge if edge else 1.5) & ~_hits(self.no_under, x, z, 0.4) & ~_hits(self.keep_u, x, z)
        return ok

    def tree_ok(self, X, Z, bands, edge=0, hard=False):
        M = self.M
        ok = self._ground(X, Z, bands, self.cfg['treeClear'], hard)
        I = np.flatnonzero(ok)
        x, z = X[I], Z[I]
        if len(I):
            good = ~self._blocked(x, z, 'tree', 0.2, hard) & ~M.in_lawn(x, z, -edge if edge else 1.5) & ~self.pl.near_pole(x, z) & (M.court_dist(x, z) >= 4)
            good &= ~(_hits(self.no_tree, x, z, 0.8) | _hits(self.keep_t, x, z) | _hits(self.stands, x, z, self.cfg['standClear']))
            # Trunks stand well behind the kerb and clear of railings, posts and spectators.
            c = self.cfg
            good &= (M.dist('road', x, z, 5) >= c['kerbClear']) & ~(_hits(self.rails, x, z, c['railClear']) | _hits(self.crowd, x, z, c['crowdClear']))
            if self.posts is not None:
                good &= np.isinf(self.posts.query(np.stack([x, z], 1), distance_upper_bound=c['railClear'])[0])
            if len(self.J):
                d, k = cKDTree(self.J[:, :2]).query(np.stack([x, z], 1), k=min(3, len(self.J)))
                corner = (d.reshape(len(x), -1) < self.J[k.reshape(len(x), -1), 2]).any(1)
                good &= ~(corner & (M.dist('road', x, z, 20) < self.pl.R['crowns']['junction']['fromKerb']))
            ok[I] = good
        return ok

    # ------------------------------------------------------------ style
    def style(self, tid, x, z, px, pz, side, d=None):
        cfg = self.cfg
        s = dict(cfg['styles'][cfg.get('tracks', {}).get(tid, 'default')])
        cor = self.cor
        if cor and cor.inside(px, pz)[0]:
            st = cor.side(int(cor.at(px, pz, cor.zone)), px, pz)
            s['mix'] = st['mix']
            s['h'] = st['form'][:2]
            s['spacing'] = max(st['spacing'], 8)
            s['bedVariant'] = st.get('bedVariant', s.get('bedVariant'))
            s['shore'] = st.get('openShore', 0)
            if st.get('groups'):
                s['spacing'] *= 1.6
            s.update(cfg.get('stretches', {}).get(st['id'], {}))
        else:
            st = self.rt.style_at(x, z, tid)
            if st is not None:
                st = {**st, **st.get(side, {})}
                name = st.get('style') or st['id'].split(':')[-1]
                if st.get('mix'):
                    s['mix'] = st['mix']
                for k in ('h', 'w', 'forms', 'bedVariant', 'lawnEdge', 'crownClearance'):
                    if k in st:
                        s[k] = st[k]
                if st.get('spacing'):
                    s['spacing'] = max(st['spacing'], s['spacing'] * .8)
                if st.get('clear') or st.get('none') or not st.get('mix'):
                    s['trees'] = s['beds'] = False
                s.update(cfg.get('routeStyles', {}).get(name, {}))
                s.update(cfg.get('stretches', {}).get(st['id'], {}))
        seen = self.observed(tid, x, z, d, side) if d is not None else None
        if not seen:
            return None
        if 'mix' in seen:
            s['forms'] = {}
        if 'h' in seen:
            s.pop('w', None)
        s.update({'groups': None, 'back': 0, 'pack': 0.5, **seen})
        s['seen'] = seen
        return s

    # ------------------------------------------------------------ emission
    def emit(self, tid, sid, x, z, head, sc, sp, var, rank, src):
        c = self.cat[sid]
        if head is None:
            head = self.rng.random() * 2 * math.pi
        if var is None:
            var = int(self.rng.integers(max(c.variants - 1, 1) if sid in self.pl.R['leaners'] else c.variants))
        one = (np.array([x]), np.array([z]))
        self.added.append(dict(sp=c.index, x=float(x), z=float(z), y=0.0, heading=head, scale=sc, spread=sp,
                               flags=FLAG_MEDIAN if self.L.is_(['median'], x, z) else 0, rank=rank, src=src, variant=var, pit=bool(self.paved(*one)[0] or not self.L.at(*one, self.L.soft)[0] or self.M.dist('plaza', *one, 3)[0] < 1.5),
                               seed=int(self.rng.integers(64))))
        self.log[tid]['trees' if c.is_tree else 'under'] += 1
        self.log[tid]['sp:' + sid] += 1
        self.log[tid][f'rank:{rank}'] += 1

    def hidden_view(self, x, z, r, h, palm, lim):
        A = lambda v: np.array([v], float)
        for eye, at, half, hs in self.views:
            if math.hypot(x - eye[0], z - eye[2]) < math.hypot(at[0] - eye[0], at[1] - eye[2]) + r and \
                    occlusion(eye, at, half, hs, A(x), A(z), A(r), A(h), 0.7 if palm else 0.35) > lim:
                return True
        return False

    def tree(self, tid, s, x, z, toward, floor):
        pl, rng, ex = self.pl, self.rng, self.pl.R['exclusions']
        V = self.cfg['vary']
        fav = {} if 'mix' in s.get('seen', {}) else self.cfg['favour']
        mix = {k: v * fav.get(k, 1.0) for k, v in s['mix'].items()}
        near, look = self.looks.nearest(x, z)
        if near < V['near'] and len(mix) > 1:  # the neighbour's species is less likely here
            mix = {k: v * (s.get('repeat', V['repeat']) if k == look[0] else 1.0) for k, v in mix.items()}
        u = stable_unit('vg', int(x // 30), int(z // 30)) if rng.random() < V['group'] else rng.random()
        dw = float(pl.wall_dist([x], [z])[0])
        cc = s.get('crownClearance', self.cfg['crownClearance'])
        cap = min(float(self.M.exit_dist([x], [z])[0]) / ex['exitCrown'], float(self.M.court_dist([x], [z])[0]) / ex['courtCrown']) * 2
        first = pick(mix, u)
        for sid in [first] + [k for k in (pick(s['tight'], rng.random()),) if k != first]:
            c = self.cat[sid]
            a, b = rng.random(), rng.random()
            form = s.get('forms', {}).get(sid)
            if form and len(form) == 4:
                h, w = form[0] + (form[1] - form[0]) * a, form[2] + (form[3] - form[2]) * (.6 * a + .4 * b)
            elif c.family != 'canopy' or sid != first or 'h' not in s:
                lo, hi = pl.srule(sid)['h']; h = lo + (hi - lo) * (.3 + .7 * a); w = c.crown * h / c.height * (.95 + .15 * b)
            else:
                h = s['h'][0] + (s['h'][1] - s['h'][0]) * a
                wl, wh = s.get('w') or (c.crown * h / c.height * .85, c.crown * h / c.height * 1.05)
                w = wl + (wh - wl) * (.6 * a + .4 * b)
                if c.id == 'rain-tree' and 'w' not in s:
                    w = min(w, 22)
            h *= 1 + V['height'] * (2 * rng.random() - 1); w *= 1 + V['width'] * (2 * rng.random() - 1)
            w = min(w, cap)
            f = pl.fit(sid, *shaped(c, h, w), dw, allow_swap=False, floor_spread=0.7, cc=cc)
            if f:
                break
        else:
            return False
        sid, sc, sp = f
        c = self.cat[sid]; dia = c.crown * sc * sp
        if dia > cap * 1.15 or not self.tree_free(x, z, floor, dia, s.get('pack', 0.5)) or self.hidden_view(x, z, dia / 2, c.height * sc, c.kind == 'palm', s.get('sightline', self.cfg['sightline'])):
            return False
        self.mine_t.add(x, z, dia)
        head = None
        free = list(range(max(c.variants - 1, 1) if sid in pl.R['leaners'] else c.variants))
        if near < V['near'] and look[0] == sid and len(free) > 1 and look[1] in free:
            free.remove(look[1])
        var = free[int(rng.integers(len(free)))]
        if sid in pl.R['leaners'] and rng.random() < .5 and not (near < V['near'] and look == (sid, c.variants - 1)):
            head, var = heading_facing(*toward) + .5 * (rng.random() - .5), c.variants - 1
        self.looks.add(x, z, 0, (sid, var))
        self.emit(tid, sid, x, z, head, sc, sp, var, 0, SRC_CORRIDOR)
        return True

    # ------------------------------------------------------------ beds
    def run(self, tid, s, pts, toward, layer, rank):
        """Lay one layer along a polyline of free points."""
        kind, depth = layer[0], layer[1]
        L = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(pts, axis=0).T))])
        total = L[-1]
        at = lambda t: np.array([np.interp(t, L, pts[:, 0]), np.interp(t, L, pts[:, 1])])
        face = lambda t: toward[min(int(np.searchsorted(L, t)), len(toward) - 1)]
        c = self.cat.get(kind)
        if c is not None and c.length:
            n = int(round(total / (c.length * 1.0)))
            if n >= 2:
                seg = total / n
                sc = min(max(seg / c.length * 1.06, 0.85), 1.2)
                sp = 1.0
                tall = s.get('tall', {}).get(kind)
                if tall:  # lift the bed without stretching it along the run
                    sp = max(sc / tall, 0.75); sc = sc / sp
                x0, z0 = pts[0]
                if kind == 'bed-layered':
                    v = s['bedVariant'] if s.get('bedVariant') is not None else self.pl.R['bedVariants']['districts'].get(self.pl.district(x0, z0).get('id'), self.pl.R['bedVariants']['other'])
                    v = self.pl.bed_variant(v, x0, z0)
                else:
                    v = stable_hash('hv', round(x0), round(z0)) % c.variants
                V, rng = self.cfg['vary'], self.rng; hedge = kind != 'bed-layered'
                wob = V['hedge' if hedge else 'bed']
                phase = rng.random() * 6.28
                other = [k for k in s.get('bedSwap', V['bedSwap']) if k != v and k < c.variants]
                swap = other[int(rng.integers(len(other)))] if other and not hedge else v
                for i in range(n):
                    t = (i + .5) * seg
                    p, d = at(t), at(t + seg / 2) - at(t - seg / 2)
                    d /= max(np.hypot(*d), 1e-6)
                    nrm = np.array([d[1], -d[0]])
                    if nrm @ face(t) < 0:
                        nrm = -nrm
                    E = p + d * np.array([[-.4 * seg], [0], [.4 * seg]])
                    if (self._blocked(E[:, 0], E[:, 1], 'shrub', -0.2, bool(self.paved(E[1:2, 0], E[1:2, 1])[0])) | ~self.L.is_(['open', 'grass', 'verge', 'median', 'plaza'], E[:, 0], E[:, 1])).any():
                        continue
                    # Long runs open into loose planting now and then, and no two segments match exactly.
                    gap = (t + phase * 5) % V['break']
                    if total > V['break'] and gap < V['breakLength'] and not s.get('continuous'):
                        M, last = self.cfg['mixes'][s.get('lone') or self.cfg['lone'].get(kind, 'lush')], None
                        for o in (-.3, 0, .3):
                            last = self.loose(tid, p + d * seg * o - nrm * .4 * rng.random(), M, rank, last=last) or last
                        self.mine_u.add(p[0], p[1], 1.4)
                        continue
                    self.mine_u.add(p[0], p[1], 1.4)
                    k = 1 + wob['height'] * (.6 * math.sin(t / 7 + phase) + .4 * (2 * rng.random() - 1))
                    q = p - nrm * wob['shift'] * rng.random()
                    turn = wob['turn'] * (2 * rng.random() - 1)
                    vv = swap if not hedge and int((t + phase * 4) // V['bedRun']) % 3 == 2 else v
                    self.emit(tid, kind, q[0], q[1], heading_facing(*nrm) + turn, sc * k, sp / k * (1 + .04 * rng.random()), vv, rank, SRC_BED)
                return
            kind = s.get('lone') or self.cfg['lone'].get(kind, 'lush')
        B = self.cfg['mixes'][kind]; V = self.cfg['vary']
        t = self.rng.random() * .5; last = None
        self.infill(tid, s, kind, at, face, total)
        drift = B.get('drift')
        phase = stable_unit('vd', kind, round(pts[0][0]), round(pts[0][1])) * 6.28
        while t <= total:
            p, f = at(t), face(t)
            cell = drift or 8
            lead = pick(B['mix'], stable_unit('vm', kind, int(p[0] // cell), int(p[1] // cell)))
            sid = lead if self.rng.random() < B.get('group', V['shrubGroup']) else pick(B['mix'], self.rng.random())
            c = self.cat[sid]
            # Drifts swell and recede along the edge.
            back = self.rng.random() * V['shrubShift'] + (B.get('swell', 0) * (.5 + .5 * math.sin(t / 4.5 + phase)))
            last = self.loose(tid, p - f * back, B, rank, sid, last) or last
            t += max(B.get('w', c.crown * B.get('scale', 1.1)) * B.get('gap', .8), 1.0) * (.75 + .5 * self.rng.random())

    def infill(self, tid, s, kind, at, face, total):
        """Extra ground cover closing the gaps between shrubs of a drift. It carries its own rank, so only
        high and ultra draw it, and its own random stream, so the layers every tier draws stay put."""
        F = self.cfg.get('infill')
        if not F or kind in F['except'] or s.get('patches'):
            return
        rng, edge, spots = self.extra_rng, s.get('lawnEdge', 0), []
        t = rng.random() * F['step']
        while t <= total:
            spots.append(at(t) - face(t) * (rng.random() - .3) * F['depth'])
            t += F['step'] * (.8 + .4 * rng.random())
        if not spots:
            return
        X, Z = np.array(spots).T
        for i in np.flatnonzero(self.bed_ok(X, Z, self.bands, edge)):
            x, z = float(X[i]), float(Z[i])
            if not (self.extra_at.free(x, z, 0, floor=F['step'] * .6) and self.socc.free(x, z, 0, floor=.6)):
                continue
            c = self.cat[pick(F['mix'], rng.random())]
            sc = F['h'][0] + (F['h'][1] - F['h'][0]) * rng.random()
            sc = min(max(sc / c.height, .45), 1.9)
            self.extra_at.add(x, z, 0)
            self.extra.append(dict(tid=tid, sp=c.index, x=x, z=z, y=0.0, heading=rng.random() * 2 * math.pi, scale=sc,
                                   spread=min(max(F['w'] * (.9 + .2 * rng.random()) / (c.crown * sc), .7), 1.5),
                                   flags=FLAG_MEDIAN if self.L.is_(['median'], x, z) else 0, rank=F['rank'], src=SRC_SHRUB,
                                   variant=int(rng.integers(c.variants)), pit=bool(self.M.dist('plaza', [x], [z], 3)[0] < 1.5), seed=int(rng.integers(64))))

    def loose(self, tid, q, B, rank, sid=None, last=None):
        """One shrub of a mix, sized and turned on its own and unlike the one before it."""
        V, rng = self.cfg['vary'], self.rng
        if not (self.mine_u.free(q[0], q[1], 0, floor=.8) and self.tree_free(q[0], q[1], .9)):
            return None
        sid = sid or pick(B['mix'], rng.random())
        c = self.cat[sid]
        free = [k for k in range(c.variants) if (sid, k) != last] or [0]
        var = free[int(rng.integers(len(free)))]
        sc = B.get('scale', 1.1) * (1 + V['shrubHeight'] * (2 * rng.random() - 1))
        sp = B.get('spread', 1.2) * (1 + V['shrubWidth'] * (2 * rng.random() - 1))
        if 'h' in B:  # every species of a graded layer keeps to the layer's height and width
            u = (sc / B.get('scale', 1.1) - 1) / V['shrubHeight'] * .5 + .5
            k = sp / B.get('spread', 1.2)
            sc = min(max((B['h'][0] + (B['h'][1] - B['h'][0]) * u) / c.height, .45), 1.9)
            sp = min(max(B['w'] * k / (c.crown * sc), .7), 1.5)
        self.mine_u.add(q[0], q[1], 1.4)
        self.emit(tid, sid, q[0], q[1], None, min(sc, 1.9), sp, var, rank, SRC_SHRUB)
        return sid, var

    # ------------------------------------------------------------ routes
    def stations(self, t):
        skip = re.compile(self.cfg['skipStyles'])
        for n, p in enumerate(t['paths']):
            R = np.array(p['rows'], float)
            if len(R) < 3 or (n and not self.cfg.get('branches', True)):
                continue
            tags = [g.split('|') for g in p['tags']]
            if p.get('closed'):
                R = np.vstack([R, R[:1]])
            seg = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(R[:, [1, 3]], axis=0).T))])
            P, D, S, _ = resample(R[:, [1, 3]], STEP, 0.5)
            if len(P) < 8:
                continue
            D = np.stack([np.convolve(np.pad(D[:, k], 3, mode='edge'), np.ones(7) / 7, 'valid') for k in (0, 1)], 1)
            D /= np.maximum(np.linalg.norm(D, axis=1, keepdims=True), 1e-6)
            k = np.minimum(np.searchsorted(seg, S), len(tags) - 1)
            up = np.interp(S, seg, R[:, 2]) - self.pl.city.ground_y(P[:, 0], P[:, 1])
            on = np.array([tags[j][0] in ('road', 'deck') and not skip.search(tags[j][1] or '') for j in k]) & (up < self.cfg['maxRise'])
            yield n, P, D, S, np.interp(S, seg, R[:, 4]), np.interp(S, seg, R[:, 5]), on

    def _hand(self):
        """Ground where hand corrections placed or resized planting."""
        g = []
        for e in self.pl.overrides.get('zones', []):
            if e['op'] == 'remove':
                continue
            if 'points' in e:
                g += [shapely.Point(q[:2]).buffer(e.get('snap', 4) + 3) for q in e['points']]
            elif 'along' in e:
                g.append(shapely.LineString([q[:2] for q in e['along']]).buffer(e.get('snap', 4) + 4))
            elif 'fill' in e:
                g.append(Polygon(e['fill']).buffer(3))
            elif any(k in e for k in ('poly', 'circle', 'line', 'lawn')):
                g.append(zone(e, self.M).buffer(10 if e['op'] == 'move' else 0))
        return _index(g)

    def _adapt(self, styles, P, N, hw):
        """Bring generated planting beside the route in line with the photos: clear ground shown open, and
        give standing trees the observed species and height. Surveyed and hand-corrected planting stays."""
        keys = ('clearTrees', 'clearBeds', 'restyle', 'regrade')
        I = [i for i, s in enumerate(styles) if s and any(s.get(k) for k in keys)]
        if not I:
            return
        Q = self.P; X, Z = Q['x'], Q['z']
        c = P[I].mean(0); reach = np.hypot(*(P[I] - c).T).max() + 60
        K = np.flatnonzero((np.abs(X - c[0]) < reach) & (np.abs(Z - c[1]) < reach) & self.keep & ((Q['flags'] & FLAG_SURVEYED) == 0))
        K = K[~_hits(self.hand, X[K], Z[K]) & ~_hits(self.skip, X[K], Z[K])]
        d, j = cKDTree(P[I]).query(np.stack([X[K], Z[K]], 1))
        last, loose = None, []
        for k, dist, q in sorted(zip(K.tolist(), d.tolist(), j.tolist()), key=lambda t: t[2]):
            i = I[q]; s = styles[i]
            off = (X[k] - P[i, 0]) * N[i, 0] + (Z[k] - P[i, 1]) * N[i, 1]
            if off <= 0 or dist > off + 2:
                continue
            depth = s.get('clearTrees' if self.T[k] else 'clearBeds', 0)
            if depth and off < hw[i] + depth and not Q['flags'][k] & FLAG_HERO:
                self.keep[k] = self.alive[k] = False
                self.pl.stats['verges:cleared'] = self.pl.stats.get('verges:cleared', 0) + 1
            elif self.T[k] and s.get('restyle') and off < hw[i] + s['restyle']:
                last = self._restyle(k, s, last) or last
            elif not self.T[k] and s.get('regrade') and off < hw[i] + s['regrade'] and self.alive[k] and not Q['flags'][k] & FLAG_HERO:
                loose.append((i, off, k))
        self._regrade(styles, loose)
        self._occupy(self.bands)

    def _regrade(self, styles, loose):
        """Give standing generated shrubs the graded drifts of their stretch, by depth behind the front of the bed."""
        Q, mixes = self.P, self.cfg['mixes']
        front = {}
        for i, off, k in loose:
            front[i] = min(off, front.get(i, off))
        for i, off, k in loose:
            L = [l for l in styles[i]['layers'] if 'h' in mixes.get(l[0], {})]
            old = self.spec[Q['sp'][k]]
            if not L or old.length or old.kind not in ('shrub', 'groundcover') or old.id == 'wild-scrub':
                continue
            x, z = float(Q['x'][k]), float(Q['z'][k])
            d = off - min(front[j] for j in range(i - 2, i + 3) if j in front) + L[0][1]
            d += .6 * math.sin(i * STEP / 4.5)
            kind = min(L, key=lambda l: abs(l[1] - d))[0]; B = mixes[kind]
            cell, key = B.get('drift', 8), (round(x * 4), round(z * 4))
            u = stable_unit('gm', *key)
            sid = pick(B['mix'], stable_unit('vm', kind, int(x // cell), int(z // cell)) if u < B.get('group', .7) else stable_unit('gn', *key))
            c = self.cat[sid]
            h = B['h'][0] + (B['h'][1] - B['h'][0]) * stable_unit('gh', *key)
            sc = min(max(h / c.height, .45), 1.9)
            Q['sp'][k], Q['scale'][k], Q['variant'][k] = c.index, sc, stable_hash('gv', *key) % c.variants
            Q['spread'][k] = min(max(B['w'] * (.85 + .3 * stable_unit('gw', *key)) / (c.crown * sc), .7), 1.5)
            self.pl.stats['verges:regraded'] = self.pl.stats.get('verges:regraded', 0) + 1

    def _restyle(self, k, s, last):
        Q, old = self.P, self.spec[self.P['sp'][k]]
        seen = s.get('seen', {})
        if old.family != 'canopy' or 'mix' not in seen or 'h' not in seen:
            return None
        x, z = float(Q['x'][k]), float(Q['z'][k])
        mix = {m: v for m, v in seen['mix'].items() if self.cat[m].family == 'canopy'}
        if not mix:
            return None
        u, v = stable_unit('rs', round(x), round(z)), stable_unit('rh', round(x), round(z))
        sid = pick(mix, u); c = self.cat[sid]
        h = seen['h'][0] + (seen['h'][1] - seen['h'][0]) * v
        wl, wh = seen.get('w') or (c.crown * h / c.height * .85, c.crown * h / c.height * 1.05)
        ex = self.pl.R['exclusions']
        cap = min(float(self.M.exit_dist([x], [z])[0]) / ex['exitCrown'], float(self.M.court_dist([x], [z])[0]) / ex['courtCrown']) * 2
        w = min(wl + (wh - wl) * v, max(self.dia[k], min(wl, cap)))
        f = self.pl.fit(sid, *shaped(c, h, w), float(self.pl.wall_dist([x], [z])[0]), allow_swap=False, floor_spread=0.7, cc=s.get('crownClearance', self.cfg['crownClearance']))
        if not f:
            return None
        _, sc, sp = f; dia = c.crown * sc * sp
        if self.hidden_view(x, z, dia / 2, c.height * sc, False, s.get('sightline', self.cfg['sightline'])):
            return None
        lean = self.pl.R['leaners']
        free = [n for n in range(max(c.variants - 1, 1) if sid in lean else c.variants) if (sid, n) != last] or [0]
        var = free[stable_hash('rv', round(x), round(z)) % len(free)]
        if sid in lean and old.id in lean and Q['variant'][k] == old.variants - 1:
            var = c.variants - 1  # keeps its lean towards the road
        Q['sp'][k], Q['scale'][k], Q['spread'][k], Q['variant'][k], self.dia[k] = c.index, sc, sp, var, dia
        self.pl.stats['verges:restyled'] = self.pl.stats.get('verges:restyled', 0) + 1
        return sid, var

    def side(self, tid, bands, P, D, S, hw, on, side, record):
        cfg = self.cfg
        N = np.stack([D[:, 1], -D[:, 0]], 1) * (1 if side == 'left' else -1)
        styles = [self.style(tid, *P[i], *(P[i] + N[i] * (hw[i] + 6)), side, D[i]) if on[i] else None for i in range(len(P))]
        on = np.array([s is not None for s in styles], bool)
        if not on.any():
            return
        offs = np.arange(0, cfg['search'] + 12, RAY)
        Q = P[:, None] + N[:, None] * (offs[None, :, None] + np.maximum(hw - 1, 0)[:, None, None])
        fx, fz = Q[..., 0].ravel(), Q[..., 1].ravel()
        live = np.repeat(on, len(offs))
        fb, ft = np.zeros(len(fx), bool), np.zeros(len(fx), bool)
        fb[live] = self.bed_ok(fx[live], fz[live], bands)
        ft[live] = self.tree_ok(fx[live], fz[live], bands)
        fb, ft = fb.reshape(Q.shape[:2]), ft.reshape(Q.shape[:2])
        lim = int(cfg['search'] / RAY)
        # Downtown, where the ground beside the kerb is drawn paved, a planted strip and street trees take its edge.
        H = cfg['hard']
        E = np.array([i for i, s in enumerate(styles) if s and s.get('hard', True) and (s.get('hardSearch') or fb[i, :lim].sum() * RAY < 1.5)], int)
        if len(E):
            K = min(int(max(styles[i].get('hardSearch', H['search']) + styles[i].get('hardDepth', H['depth']) for i in E) / RAY) + 1, len(offs))
            ex, ez = Q[E, :K, 0].ravel(), Q[E, :K, 1].ravel()
            hb = self.bed_ok(ex, ez, bands, hard=True).reshape(len(E), K)
            ht = self.tree_ok(ex, ez, bands, hard=True).reshape(len(E), K)
            for n, i in enumerate(E):
                s = styles[i]
                hit = np.flatnonzero(hb[n, :int(s.get('hardSearch', H['search']) / RAY)])
                if not len(hit):
                    continue
                a = hit[0]; b = min(a + int(s.get('hardDepth', H['depth']) / RAY), K)
                fb[i, :a] = False
                fb[i, a:b] = hb[n, a:b]; ft[i, a:b] |= ht[n, a:b]
                seen = {k: v for k, v in s.get('seen', {}).items() if k in ('layers', 'inset', 'scatter', 'crownClearance', 'backRank')}
                styles[i] = {**s, **H['style'], **seen, **s.get('onHard', {})}
        for edge in {s.get('lawnEdge') for s in styles if s} - {None, 0}:
            E = [i for i, s in enumerate(styles) if s and s.get('lawnEdge') == edge]
            ex, ez = Q[E][..., 0].ravel(), Q[E][..., 1].ravel()
            fb[E] = self.bed_ok(ex, ez, bands, edge).reshape(len(E), -1); ft[E] = self.tree_ok(ex, ez, bands, edge).reshape(len(E), -1)

        self._adapt(styles, P, N, hw)

        # Trees first, so beds can part around their trunks.
        last = -1e9
        for i in range(0, len(P), 2):
            s = styles[i]
            if not s or not s.get('trees', True):
                continue
            spc = s['spacing']
            grp = s.get('groups')
            if S[i] - last < spc * .5 or (grp and (S[i] + (11 if side == 'right' else 0)) % (grp[0] + grp[1]) > grp[0]):
                continue
            hit = np.flatnonzero(ft[i, :lim])
            if not len(hit):
                continue
            o = min(hit[0] + int((s.get('inset', 1.5) + s.get('scatter', 2.0) * self.rng.random()) / RAY), len(offs) - 1)
            if not ft[i, o]:
                o = hit[0]
            x, z = Q[i, o]
            if s.get('canopy') and self.M.cgrid.at(self.M.cover_near, x, z) < s['canopy']:
                continue
            if s.get('shore') and self.M.dist('water', [x], [z])[0] < s['shore']:
                continue
            floor = spc * s.get('gap', .75)
            if self.tree_free(x, z, floor) and self.tree(tid, s, float(x), float(z), -N[i], floor):
                last = S[i] + (self.rng.random() - .5) * spc * cfg['vary']['jitter']
            back = s.get('back')
            if back:
                o2 = hit[0] + int((back + 4 * self.rng.random()) / RAY)
                if o2 < len(offs) and ft[i, o2]:
                    x, z = Q[i, o2]
                    if self.tree_free(x, z, spc):
                        self.tree(tid, s, float(x), float(z), -N[i], spc)

        # Accents: palms and small ornamentals the photos show among the trees.
        last = -1e9
        for i in range(1, len(P), 2):
            s = styles[i]
            acc = s and s.get('accents')
            if not acc or S[i] - last < acc['spacing']:
                continue
            hit = np.flatnonzero(ft[i, :lim])
            if not len(hit):
                continue
            rng = self.acc_rng
            sid = pick(acc['mix'], rng.random()); c = self.cat[sid]
            lo, hi = acc.get('h', {}).get(sid) or self.pl.srule(sid)['h']
            for _ in range(4):
                o = hit[0] + int((acc.get('inset', 1.0) + acc.get('scatter', 3.0) * rng.random()) / RAY)
                if o >= len(offs) or not ft[i, o]:
                    continue
                x, z = float(Q[i, o, 0]), float(Q[i, o, 1])
                h = lo + (hi - lo) * rng.random()
                fit = self.pl.fit(sid, *shaped(c, h, c.crown * h / c.height), float(self.pl.wall_dist([x], [z])[0]), allow_swap=False, floor_spread=0.7, cc=s.get('crownClearance', cfg['crownClearance']))
                if not fit:
                    continue
                _, sc, sp = fit
                if not self.tree_free(x, z, acc.get('gap', 3.5)) or self.hidden_view(x, z, c.crown * sc * sp / 2, c.height * sc, c.kind == 'palm', s.get('sightline', cfg['sightline'])):
                    continue
                self.mine_t.add(x, z, c.crown * sc * sp)
                self.emit(tid, sid, x, z, rng.random() * 6.28, sc, sp, int(rng.integers(max(c.variants - 1, 1) if sid in self.pl.R['leaners'] else c.variants)), 0, SRC_CORRIDOR)
                self.log[tid]['accents'] += 1
                last = S[i] + (rng.random() - .5) * acc['spacing'] * .8
                break

        # Beds: collect continuous runs per layer.
        front = np.full(len(P), -1)
        for i in range(len(P)):
            s = styles[i]
            if not s or not s.get('beds', True) or not s.get('layers'):
                continue
            hit = np.flatnonzero(fb[i, :lim])
            cut = s.get('patches')
            if cut and (S[i] + (17 if side == 'right' else 0)) % (cut[0] + cut[1]) > cut[0]:
                continue
            if len(hit) and not (s.get('shore') and self.M.dist('water', [Q[i, hit[0], 0]], [Q[i, hit[0], 1]])[0] < s['shore']):
                front[i] = hit[0]
        if record:
            self.survey[tid] += [(S[i], *Q[i, front[i]]) for i in range(0, len(P), 4) if front[i] >= 0]
        # Smooth the front line inside each continuous stretch.
        depth = front.astype(float)
        for i in np.flatnonzero(front >= 0):
            w = front[max(i - 2, 0):i + 3]
            w = w[(w >= 0) & (np.abs(w - front[i]) <= 4)]
            depth[i] = max(front[i], w.mean())
        nl = max([len(s['layers']) for s in styles if s and s.get('layers')] or [0])
        for j in range(nl):
            pts, face, cur = [], [], None

            def flush():
                if len(pts) >= cfg['minRun']:
                    self.run(tid, cur[0], np.array(pts), np.array(face), cur[1], cur[1][2] if len(cur[1]) > 2 else 0 if j == 0 else 1 if j == 1 else cur[0].get('backRank', cfg.get('backRank', 3)))
                pts.clear(); face.clear()
            for i in range(len(P)):
                s = styles[i]
                ok = front[i] >= 0 and j < len(s['layers'])
                if ok:
                    layer = s['layers'][j]
                    o = int(round(depth[i] + layer[1] / RAY))
                    ok = o < len(offs) and fb[i, o] and fb[i, front[i]:o + 1].mean() > .8
                if ok:
                    x, z = Q[i, o]
                    gap = s.get('bedGap', cfg['bedGap'])
                    ok = self.socc.free(x, z, 0, floor=gap) and (j > 0 or self.mine_u.free(x, z, 0, floor=gap))
                    if ok and j > 0:
                        ok = self.mine_u.free(x, z, 0, floor=.7 if 'h' in cfg['mixes'].get(layer[0], {}) else 1.0)
                if ok and pts and (cur[1] != layer or math.hypot(x - pts[-1][0], z - pts[-1][1]) > STEP * 2.2):
                    flush()
                if not ok:
                    flush(); continue
                cur = (s, layer); pts.append((x, z)); face.append(-N[i])
            flush()

    def fill(self):
        self._existing()
        tracks = [t for t in self.rt.tracks if t['id'] not in self.cfg.get('skipTracks', [])]
        allp = np.array([r[1:4:2] for t in tracks for p in t['paths'] for r in p['rows']])
        self.near = np.isfinite(cKDTree(allp).query(np.stack([self.P['x'], self.P['z']], 1), distance_upper_bound=self.cfg['search'] + 40)[0])
        for i in np.flatnonzero(self.alive & self.T & self.near):
            self.looks.add(self.P['x'][i], self.P['z'][i], 0, (self.spec[self.P['sp'][i]].id, int(self.P['variant'][i])))
        seen = Hash(12.0)
        for t in tracks:
            bands = self.bands = race_bands(t)
            self._occupy(bands)
            for n, P, D, S, wl, wr, on in self.stations(t):
                tag = (t['id'], n)
                for i in range(len(P)):
                    if on[i] and not seen.free(P[i, 0], P[i, 1], 0, floor=6) and seen.nearest(P[i, 0], P[i, 1])[1] != tag:
                        on[i] = False
                    elif on[i] and i % 2 == 0:
                        seen.add(P[i, 0], P[i, 1], 0, tag)
                if on.any():
                    self.side(t['id'], bands, P, D, S, wl, on, 'left', n == 0)
                    self.side(t['id'], bands, P, D, S, wr, on, 'right', n == 0)
        for a in self.extra:  # after every layer, so trunks and shrub centres stay clear
            if self.mine_u.free(a['x'], a['z'], 0, floor=.45) and self.mine_t.free(a['x'], a['z'], 0, floor=.9):
                tid = a.pop('tid'); self.added.append(a)
                self.log[tid]['under'] += 1; self.log[tid]['sp:' + self.spec[a['sp']].id] += 1
                self.log[tid]['infill'] += 1; self.log[tid][f"rank:{a['rank']}"] += 1
        out = {k: v[self.keep] for k, v in self.P.items()}
        if self.added:
            new = {k: np.array([a[k] for a in self.added], v.dtype) for k, v in out.items()}
            new['y'] = np.asarray(self.pl.city.ground_y(new['x'], new['z']), out['y'].dtype)
            out = {k: np.concatenate([v, new[k]]) for k, v in out.items()}
        return out


def fill_verges(pl, cor, P, path=VERGES):
    pl.verges, pl.verge_cover = {}, {}
    if not path or not getattr(pl, 'routes', None) or not os.path.exists(path):
        return P
    v = Verges(pl, cor, P, json.load(open(path)))
    out = v.fill()
    pl.verges = {k: dict(c) for k, c in v.log.items()}
    pl.verge_cover = coverage(v, out)
    return out


def coverage(v, out, step=150):
    """Share of each route's plantable edge with understory within 3 m and a tree within 12 m, before and after."""
    res = {}
    for t in v.rt.tracks:
        S = np.array(v.survey.get(t['id'], []), float).reshape(-1, 3)
        if not len(S):
            continue
        bands = race_bands(t)
        cov = []
        for Q in (v.P, out):
            ok = (v.g.at(v.L.race, Q['x'], Q['z']) == 0) & ~_hits(bands, Q['x'], Q['z'])
            T = np.array([s.is_tree for s in v.spec])[Q['sp']]
            A = np.stack([Q['x'], Q['z']], 1)
            cov.append([(cKDTree(A[ok & m]).query(S[:, 1:])[0] < r) if (ok & m).any() else np.zeros(len(S), bool) for m, r in ((~T, 3.0), (T, 12.0))])
        row = lambda m: {'under': [round(float(c[0][m].mean()), 2) for c in cov], 'trees': [round(float(c[1][m].mean()), 2) for c in cov]}
        b = (S[:, 0] // step).astype(int)
        res[t['id']] = {'all': row(np.ones(len(S), bool)), 'byMetre': {str(k * step): row(b == k) for k in np.unique(b).tolist()}}
    return res
