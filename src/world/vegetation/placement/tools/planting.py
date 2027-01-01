"""Places surveyed trees, street rows, medians, beds and area infill."""
import copy
import math
from collections import defaultdict

import shapely
import numpy as np
from scipy.spatial import cKDTree
from shapely.geometry import Polygon

from common import (FLAG_HERO, FLAG_MEDIAN, FLAG_SURVEYED, SLICE_AREA, heading_along, heading_facing, inside, pick, stable_hash, stable_unit)
from masks import EXCLUSIONS, GREEN_KINDS, Grid, poly, road_level
from speciesmap import SpeciesMap

LAWN = len(GREEN_KINDS)


def merge(a, b):
    out = copy.deepcopy(a)
    for k, v in (b or {}).items():
        if isinstance(v, dict) and k in ('median',):
            out[k] = merge(out.get(k, {}), v)
        else:
            out[k] = v
    return out


def resample(pts, step, phase=0.5):
    """Points and unit tangents every `step` metres along a polyline."""
    P = np.asarray(pts, float)[:, :2]
    seg = np.diff(P, axis=0); L = np.hypot(seg[:, 0], seg[:, 1])
    keep = L > 1e-6
    if not keep.any():
        return np.zeros((0, 2)), np.zeros((0, 2)), np.zeros(0), 0.0
    A, D, L = P[:-1][keep], seg[keep] / L[keep, None], L[keep]
    cum = np.concatenate([[0], np.cumsum(L)])
    total = cum[-1]
    s = np.arange(step * phase, total, step)
    i = np.clip(np.searchsorted(cum, s, 'right') - 1, 0, len(L) - 1)
    return A[i] + D[i] * (s - cum[i])[:, None], D[i], s, total


class Hash:
    def __init__(self, cell=16.0):
        self.c = cell; self.d = defaultdict(list)

    def add(self, x, z, r, tag=0):
        self.d[(int(x // self.c), int(z // self.c))].append((x, z, r, tag))

    def free(self, x, z, r, k=1.0, floor=0.0):
        i, j = int(x // self.c), int(z // self.c)
        n = 1 if max(r * k, floor) <= self.c else 2
        for a in range(i - n, i + n + 1):
            for b in range(j - n, j + n + 1):
                for (px, pz, pr, _) in self.d.get((a, b), ()):
                    lim = max((r + pr) * 0.5 * k, floor)
                    if (px - x) ** 2 + (pz - z) ** 2 < lim * lim:
                        return False
        return True

    def nearest(self, x, z):
        best = (1e9, 0)
        i, j = int(x // self.c), int(z // self.c)
        for a in (i - 1, i, i + 1):
            for b in (j - 1, j, j + 1):
                for (px, pz, pr, t) in self.d.get((a, b), ()):
                    d = math.hypot(px - x, pz - z)
                    if d < best[0]:
                        best = (d, t)
        return best


def kind_rank(s):
    return s.height >= 1.4


# origin codes
SRC_SURVEY, SRC_ROAD, SRC_MEDIAN, SRC_AREA, SRC_BED, SRC_SHRUB, SRC_CORRIDOR, SRC_MASS = range(8)


class Planter:
    def __init__(self, city, masks, rules, cat, area, seed=1):
        self.city, self.M, self.R, self.cat, self.area = city, masks, rules, cat, area
        self.rng = np.random.default_rng(seed)
        self.smap = SpeciesMap(cat)
        self.rows = []  # sp,x,z,heading,scale,spread,flags,rank,src,prio
        self.variant = {}   # row index -> forced variant
        self.pits = set()   # row indices allowed on paving (surveyed plaza trees, authored pits)
        self.owned = None   # optional corridor predicate (x, z) -> bool arrays
        self.restyle = None
        self._group = {}
        self.no_shrubs = None
        self.grove_settle = None
        self.grove_ok = None  # optional (x, z, road) -> bool arrays inside canopy-led regions
        self.dropped = set()  # row indices removed by a later correction
        self.occ = Hash(20.0)
        self.socc = Hash(8.0)
        self.stats = defaultdict(int)
        self.survey_log = []
        self.unmapped = defaultdict(int)
        self.districts = rules['districts']
        g = self.dgrid = Grid(city.coverage, 4.0)
        self.dmask = g.empty()
        for i in reversed(range(len(self.districts))):
            g.fill(self.dmask, [Polygon(self.districts[i]['poly'])], i + 1)
        self._sites_done = False
        self.use_geo = city.has_inferred
        self.road_cache = {}
        self.poles = cKDTree(np.array(city.poles)[:, :2]) if city.poles else None
        self.pole_r = np.array(city.poles)[:, 2] if city.poles else None

    # ------------------------------------------------------------ helpers
    def mix(self, m):
        return self.R['mixes'][m] if isinstance(m, str) else m

    def district(self, x, z):
        i = int(self.dgrid.at(self.dmask, x, z))
        return self.districts[i - 1] if i else {}

    def in_slice(self, x, z):
        """Whether full-detail planting applies here."""
        return self.R['areas'].get('citywide', False) or inside(x, z, SLICE_AREA)

    def detail(self, X, Z):
        if self.R['areas'].get('citywide', False):
            return np.ones(np.shape(X), bool)
        return (X >= SLICE_AREA[0]) & (X < SLICE_AREA[2]) & (Z >= SLICE_AREA[1]) & (Z < SLICE_AREA[3])

    def srule(self, sid):
        return self.R['species'].get(sid, {'h': [self.cat[sid].height * .85, self.cat[sid].height * 1.15], 'spacing': 8})

    def emit(self, sid, x, z, heading=None, scale=1.0, spread=1.0, flags=0, rank=0, src=SRC_AREA, prio=0.5):
        if heading is None:
            heading = self.rng.random() * 2 * math.pi
        self.rows.append((self.cat[sid].index, x, z, heading, scale, spread, flags, rank, src, prio))

    def size(self, sid, hmul=1.0, target=None, u=None):
        s, r = self.cat[sid], self.srule(sid)
        lo, hi = r['h']
        V = self.R['variety']
        h = (lo + (hi - lo) * (self.rng.random() if u is None else u)) * hmul
        if target:
            h = min(max(0.5 * h + 0.5 * target, lo * 0.8), hi * 1.1)
        if u is None:
            h *= 1 + V['height'] * (2 * self.rng.random() - 1)
        scale = min(max(h / s.height, 0.6), 1.4)
        return scale, r.get('spread', 1.0) * (1 + V['spread'] * (2 * self.rng.random() - 1))

    def formed(self, sid, form):
        lo, hi, sp = form
        s = self.cat[sid]
        h = lo + (hi - lo) * self.rng.random()
        V = self.R['variety']
        h *= 1 + V['height'] * (2 * self.rng.random() - 1)
        return min(max(h / s.height, 0.5), 1.5), sp * (1 + V['spread'] * (2 * self.rng.random() - 1))

    def lean(self, sid, x, z, toward=None, share=None):
        """Point the last emitted tree at `toward` (unit vector), using the asymmetric variant where one exists."""
        i = len(self.rows) - 1
        if sid != 'travellers-palm' and sid not in self.R['leaners']:
            return
        if toward is None:
            # Down the gradient of the distance-to-road field.
            g, d = self.M.grid, self.M.droad
            v = np.array([g.at(d, x - 3, z) - g.at(d, x + 3, z), g.at(d, x, z - 3) - g.at(d, x, z + 3)], float)
            n = np.hypot(*v)
            if n < 1e-3 or g.at(d, x, z) > 20:
                return
            toward = v / n
        r = list(self.rows[i])
        if sid == 'travellers-palm':  # the fan lies in local X, so its face looks along -Z
            r[3] = heading_facing(*toward) + (self.rng.random() - .5) * 0.3
        elif self.rng.random() < (self.R['leanShare'] if share is None else share):
            r[3] = heading_facing(*toward) + (self.rng.random() - .5) * 0.4
            self.variant[i] = self.cat[sid].variants - 1
        self.rows[i] = tuple(r)

    def _glade(self, x, z, share):
        """Irregular open glades in parks, except under the densest measured canopy."""
        if GREEN_KINDS[min(int(self.M.kind_at(x, z)), LAWN - 1)] not in ('park', 'grass'):
            return False
        v = math.sin(x / 23 + 1.3 * math.sin(z / 31)) * math.sin(z / 27 + 1.1 * math.sin(x / 37))
        return v > 0.85 - share * 2.2 and self.M.cgrid.at(self.M.cover_near, x, z) < 0.85

    def shrubs_off(self, x, z):
        return np.zeros(np.shape(np.atleast_1d(x)), bool) if self.no_shrubs is None else self.no_shrubs(x, z)

    def grove_allows(self, x, z, road=False):
        return np.ones(np.shape(np.atleast_1d(x)), bool) if self.grove_ok is None else self.grove_ok(x, z, road)

    def is_owned(self, x, z):
        return np.zeros(np.shape(np.atleast_1d(x)), bool) if self.owned is None else self.owned(x, z)

    def fit(self, sid, scale, spread, dwall, key='', allow_swap=True, floor_spread=0.62, cc=None):
        """Shrink or swap so the crown doesn't cut deeply into a facade. Returns (sid, scale, spread) or None."""
        cc = cc or self.R['exclusions']['crownClearance']
        limit = dwall / cc * 2  # max crown diameter

        def try_fit(sid, scale, spread):
            c = self.cat[sid].crown
            if c * scale * spread <= limit:
                return sid, scale, spread
            if c * scale * floor_spread <= limit:
                return sid, scale, limit / (c * scale)
            lo = max(0.6, scale * 0.8)
            if c * lo * floor_spread <= limit:
                sc = max(lo, min(scale, limit / (c * floor_spread)))
                return sid, sc, max(floor_spread, limit / (c * sc))
            return None
        f = try_fit(sid, scale, spread)
        if f or not allow_swap:
            return f
        subs = self.R['tightSubstitutes']
        k0 = stable_hash(key) % self.R['variety']['substitutes']
        for sub in subs[k0:] + subs[:k0]:
            sc, sp = self.size(sub, u=0.3 + 0.5 * self.rng.random())
            f = try_fit(sub, sc, sp)
            if f:
                return f
        return None

    def tree(self, sid, x, z, dwall, k, hmul=1.0, target=None, flags=0, src=SRC_AREA, key='', u=None, spread_mul=1.0, allow_swap=True, floor=3.5, form=None, cc=None):
        if not inside(x, z, self.area):
            return False
        if isinstance(form, dict):
            form = form.get(sid) or form.get('*')
        scale, spread = self.formed(sid, form) if form else self.size(sid, hmul, target, u)
        spread *= spread_mul
        f = self.fit(sid, scale, spread, dwall, key, allow_swap, cc=cc)
        if not f:
            return False
        sid, scale, spread = f
        s = self.cat[sid]
        d = s.crown * scale * spread
        if not self.occ.free(x, z, d, k, floor):
            return False
        self.occ.add(x, z, d, 1)
        small = s.height * scale < 7
        rank = 1 if small and not (flags & FLAG_HERO) and src == SRC_AREA else 0
        prio = (0.6 if inside(x, z, SLICE_AREA) else 0.2) + 0.2 * self.rng.random() + (0.5 if flags else 0)
        self.emit(sid, x, z, None, scale, spread, flags, rank, src, prio)
        self.last = (sid, x, z)
        return True

    def near_pole(self, x, z):
        x = np.atleast_1d(x); z = np.atleast_1d(z)
        if self.poles is None or not len(x):
            return np.zeros(len(x), bool)
        d, i = self.poles.query(np.stack([x, z], 1), k=3, distance_upper_bound=4.5)
        i = np.minimum(i, len(self.pole_r) - 1)
        return (d < self.pole_r[i]).any(1)

    def wall_dist(self, x, z):
        return np.minimum(self.M.dist('building', x, z), self.M.dist('landmark', x, z))

    # ------------------------------------------------------------ surveyed
    def survey(self, holdout=False):
        T = [t for t in self.city.trees if inside(t['x'], t['z'], self.area)]
        self.held = []
        self.inferred = [t for t in T if not t['surveyed']]
        T = [t for t in T if t['surveyed']]
        if holdout:
            # Geo-inferred trees were generated around the surveyed ones, so fall back to our own fill.
            self.held, self.inferred, self.use_geo = T, [], False
            T = []
        if not T:
            return
        x = np.array([t['x'] for t in T]); z = np.array([t['z'] for t in T])
        blk = self.M.blocked(x, z, 'tree', 0.02)
        lawn = self.M.in_lawn(x, z)
        nudge = self.R['exclusions']['nudge']
        ring = [(r * math.cos(a), r * math.sin(a), r) for r in np.arange(0.5, 6.0, 0.5) for a in np.linspace(0, 2 * math.pi, 16, endpoint=False)]
        ring = np.array(ring)
        pos = np.stack([x, z], 1)
        ok = np.ones(len(T), bool)
        for i in np.flatnonzero(blk >= 0):
            lim = nudge.get(EXCLUSIONS[blk[i]], nudge['default'])
            if T[i]['hero']:
                lim = max(lim, 4.5)
            cand = ring[ring[:, 2] <= lim]
            cx, cz = x[i] + cand[:, 0], z[i] + cand[:, 1]
            free = np.flatnonzero(self.M.blocked(cx, cz, 'tree', 0.02) < 0)
            if len(free):
                pos[i] = cx[free[0]], cz[free[0]]
            else:
                ok[i] = False
        dw = self.wall_dist(pos[:, 0], pos[:, 1])
        chm = self.M.cgrid.at(self.M.chm_max, x, z)
        A = self.R['areas']
        # Surveyed trees in paved plazas stand in pits at their surveyed spot.
        pit = np.zeros(len(T), bool)
        cand = np.flatnonzero(blk >= 0)
        if len(cand) and self.city.live:
            cand = cand[self.M.blocked(x[cand], z[cand], 'tree', 0.02, ignore=('plaza',)) < 0]
            pos[cand, 0], pos[cand, 1] = x[cand], z[cand]; ok[cand] = pit[cand] = True
            dw[cand] = self.wall_dist(x[cand], z[cand]); self.stats['surveyPits'] += len(cand)
        survey_dedupe = Hash(8.0)
        for i, t in enumerate(T):
            if not ok[i] or (lawn[i] and not t['hero']):
                self.stats[f'surveyDropped:{EXCLUSIONS[blk[i]] if not ok[i] else "lawn"}'] += t['surveyed']
                continue
            px, pz = pos[i]
            if not survey_dedupe.free(px, pz, 0, floor=2.0 if not t['surveyed'] or t['source'].startswith('osm') else 1.5):
                self.stats['surveyDuplicate'] += 1
                continue
            sid = t['mapped'] if t.get('mapped') in self.cat else None
            est = t['height'] or (t['est_height'] * self.R['geoTrees']['heightGain'] if t['est_height'] else None) \
                or (chm[i] * A['chmGain'] + A['chmBias'] if chm[i] > 3 else None)
            if not sid:
                sid, how = self.smap.lookup(t['species'], t['common'], t['leaf'], est or 14, t['hero'])
                self.stats[f'mapped:{how}'] += 1
                if not sid and t['species']:
                    self.unmapped[t['species']] += 1
            if not sid and t.get('kind') in ('palm', 'frangipani', 'shrub-tree'):
                sid = self.smap.m['geoKind'][t['kind']]
            named = sid is not None
            if not sid:
                kind = GREEN_KINDS[min(int(self.M.kind_at(px, pz)), LAWN - 1)]
                m = self.mix(self.district(px, pz).get('areaMix') or A['kinds'][kind]['mix'])
                grp = t['id'].split(':')[0].split('.')[0] if 'row' in t['source'] else (int(px // 40), int(pz // 40))
                u = stable_unit('row', grp) if self.rng.random() < self.R['variety']['group'] else self.rng.random()
                sid = pick(m, u)
            s = self.cat[sid]
            if not s.is_tree:
                if pit[i]:
                    continue
                self.emit(sid, px, pz, scale=1.0, flags=FLAG_SURVEYED if t['surveyed'] else 0, rank=1, src=SRC_SHRUB)
                continue
            if t['height']:
                scale = min(max(t['height'] / s.height, 0.4), 1.8); spread = 1.0
            elif t['hero']:
                scale, spread = 1.15 + 0.2 * self.rng.random(), 1.0
            else:
                scale, spread = self.size(sid, target=est)
            if t['crown']:
                spread = min(max(t['crown'] / (s.crown * scale), 0.6), 1.6)
            pickd = self.restyle(px, pz, sid, scale, spread, t['hero']) if self.restyle else None
            if pickd:
                sid, scale, spread, cc = pickd; s = self.cat[sid]; named = True
            f = self.fit(sid, scale, spread, dw[i], key=grp if not named else '', allow_swap=not named, cc=cc if pickd else None)
            if not f:
                if not t['surveyed']:
                    self.stats['inferredDroppedNearWall'] += 1
                    continue
                lim = dw[i] / self.R['exclusions']['crownClearance'] * 2
                sc = min(scale, max(0.55, math.sqrt(max(lim, 1) / s.crown)))
                f = (sid, sc, min(spread, max(0.6, lim / (s.crown * sc))))
            sid, scale, spread = f
            flags = (FLAG_SURVEYED if t['surveyed'] else 0) | (FLAG_HERO if t['hero'] else 0) | (FLAG_MEDIAN if t.get('context') == 'median' else 0)
            survey_dedupe.add(px, pz, 0)
            self.occ.add(px, pz, self.cat[sid].crown * scale * spread, 2)
            self.emit(sid, px, pz, None, scale, spread, flags, 0, SRC_SURVEY, 10.0 if t['surveyed'] else 1.0)
            if pit[i]:
                self.pits.add(len(self.rows) - 1)
            self.lean(sid, px, pz, share=0.3 if pickd else None)
            if t['surveyed']:
                self.survey_log.append((t['id'], t['x'], t['z'], float(px), float(pz), t['source']))

    # ------------------------------------------------------------ geo-inferred trees
    def geo_trees(self, roadside):
        G = self.R['geoTrees']
        T = [t for t in self.inferred if (t.get('context') in ('street', 'median') or bool(t.get('road'))) == roadside and t['source'] not in G['skipSources']]
        if not T:
            return
        self._site_rules()
        edges = {g: e for e in self.city.roads for g in e.get('geoIds', [e['id']])}
        T = [t for t, o in zip(T, self.is_owned([t['x'] for t in T], [t['z'] for t in T])) if not o]
        if not T:
            return
        T.sort(key=lambda t: (G['order'].get(t['source'], 5), -(t['est_height'] or 0)))
        # Shift blocked positions a little so detected crowns near kerbs and paths survive.
        X = np.array([t['x'] for t in T]); Z = np.array([t['z'] for t in T])
        blk = (self.M.blocked(X, Z, 'tree', 0.02) >= 0) | self.near_pole(X, Z)
        for r in (0.8, 1.6, 2.4):
            for a in np.linspace(0, 2 * math.pi, 8, endpoint=False):
                I = np.flatnonzero(blk)
                if not len(I):
                    break
                cx, cz = X[I] + r * math.cos(a), Z[I] + r * math.sin(a)
                f = (self.M.blocked(cx, cz, 'tree', 0.02) < 0) & ~self.near_pole(cx, cz)
                X[I[f]], Z[I[f]] = cx[f], cz[f]; blk[I[f]] = False
        self.stats['geoBlocked'] += int(blk.sum())
        if self.grove_settle and not roadside:
            X, Z = self.grove_settle(X, Z)
        blk |= self.M.in_lawn(X, Z, self.R['lawns']['pad']) | ~self.grove_allows(X, Z, roadside)
        dw = self.wall_dist(X, Z)
        site = self.M.grid.at(self.M.site, X, Z)
        for i, t in enumerate(T):
            if blk[i]:
                continue
            x, z = float(X[i]), float(Z[i])
            sl = self.in_slice(x, z)
            if not sl and stable_unit('keep', t['id']) > G['outerKeep']:
                continue
            est = t['est_height'] or 11
            sid, how = self.smap.lookup(t['species'], t['common'], t['leaf'], est)
            self.stats[f'mapped:{how}'] += 1
            if not sid and t['species']:
                self.unmapped[t['species']] += 1
            kind = t.get('kind')
            if kind == 'shrub-tree' and (not sid or self.cat[sid].height > 9):
                sid = 'bucida'
            sid = sid or self.smap.m['geoKind'].get(kind, 'tembusu')
            sid = G['swap'].get(sid, sid)
            rb = G['rebalance']
            if stable_unit('rb', int(x // 25), int(z // 25)) < rb.get(sid, 0) and not (sid == 'sea-almond' and x > self.R['areas']['coastFromX']):
                sid = rb['to']
            if not roadside and not t.get('hero') and self._glade(x, z, G['glades']):
                continue
            sp_ = self.cat[sid]
            if not sp_.core and sp_.family == 'canopy' and sid not in G['built']:  # keep later-round species in moderation
                if stable_unit('mod', int(x // 80), int(z // 80), sid) > G['nonCoreKeep']:
                    sid = G['moderate'].get(sid if (sid != 'bucida' or est < 5.5) else 'bucida-tall', G['moderate'].get(sid, sp_.fallback))
            hmul, smul, flags, form = 1.0, 1.0, 0, None
            d = self.district(x, z)
            if roadside:
                e = edges.get(t.get('road'))
                r = self.road_rule(e, x, z) if e else None
                med = t.get('context') == 'median'
                flags = FLAG_MEDIAN if med else 0
                src, k = (SRC_MEDIAN if med else SRC_ROAD), 0.5
                key = (r['name'] if r else '', int(x // 40), int(z // 40))
                cc = r.get('crownClearance') if r else None
                if r:
                    over = self.R['roads'].get(e.get('name') or '')
                    custom = over and ('mix' in over or (med and 'mix' in over.get('median', {})))
                    if est > 13 and not custom and not d.get('road', {}).get('mix') and sl and e.get('class') in ('trunk', 'primary') and not med and stable_unit('wide', int(x // 90), int(z // 90)) < 0.5:
                        hmul = 1.1; sid = 'rain-tree' if sid in ('tembusu', 'sea-almond', 'trumpet-tree') else sid
                    if custom or (not over and 'mix' in d.get('road', {}) and e.get('class') not in ('service', 'motorway')):
                        form = r.get('form')
                        mix = (r['median'].get('mix') if med else None) or r['mix']
                        lead, m, drift, key = self._lead(r, mix, x, z, 'm' if med else 'v')
                        sid = self._row_species(r, lead, m)
                        if r.get('hero') and sid == lead and not (med and r['median'].get('mix')):
                            flags |= FLAG_HERO
                        hmul = (r['median'].get('heights', r['heights']) if med else r['heights']) * drift
                    else:
                        hmul *= r['heights']
                floor = 5.5
                sp = ((r['median'].get('spacing') if med else None) or r.get('spacing')) if r else None
                if sp:
                    floor = max(floor, sp * 0.8)
            else:
                src, floor, cc = SRC_AREA, 3.5, None
                sr = self.site_rules[site[i]] or self.R['areas']['kinds']['none']
                over = sr.get('_over') or {}
                key = (int((x + 9 * math.sin(z / 17)) // 30), int((z + 9 * math.sin(x / 19)) // 30))
                mix = over.get('mix') or (d.get('areaMix') if d.get('overrideGeo') and kind not in ('palm',) else None)
                if mix:
                    sid = pick(self.mix(mix), stable_unit('c', *key) if self.rng.random() < self.R['variety']['group'] else self.rng.random())
                elif sp_.kind == 'tree' and self.rng.random() < self.R['variety']['group'] * 0.8:
                    # Loose single-species groups: lead per patch, drawn from the surrounding geo mix.
                    sid = self._group.setdefault(key, sid)
                k = max(sr['pack'] * G['packScale'], 0.5)
                hmul, smul = sr.get('heights', 1.0), sr.get('spread', 1.0)
                if sr.get('hero') and self.rng.random() < 0.5:
                    flags |= FLAG_HERO
            if self.tree(sid, x, z, dw[i], k, hmul, est * G['heightGain'], flags, src, key, spread_mul=smul, floor=floor, allow_swap=True, form=form, cc=cc):
                self.stats['geoKept'] += 1
                if roadside:
                    self.lean(self.last[0], x, z)

    def geo_planting(self):
        """Shrub beds and strips suggested by the geo planting layer."""
        G = self.R['geoTrees']
        pts, own = [], []
        items = []
        beds = []
        for it in self.city.planting:
            ctx, kind = it.get('context'), it.get('kind')
            if ctx in ('street', 'median') and it.get('palette') != 'natureway':
                continue  # the street pass already owns these verges and knows each road's rule
            if it.get('points'):
                p0 = it['points'][0]
            elif it.get('footprint'):
                p0 = it['footprint'][0]
            else:
                continue
            if not inside(p0[0], p0[1], self.area):
                continue
            sl = self.in_slice(*p0[:2])
            if not sl and stable_unit('gp', it.get('id')) > G['outerPlanting']:
                continue
            name = self.smap.m['geoPalettes'].get(it.get('palette'), 'shrub-tropic')
            m = self.mix(self.district(p0[0], p0[1]).get('shrubMix') if it.get('palette') in ('tropical', 'garden') and self.district(p0[0], p0[1]).get('shrubMix') else name)
            lead = pick(m, stable_unit('gl', it.get('id')))
            if it.get('points'):
                if kind == 'hedge':
                    sid = 'hedge-tall' if (it.get('height') or 1) > 1.6 else 'hedge-low'
                    L = self.cat[sid].length
                    P, D, _, _ = resample(it['points'], L)
                    if len(P):
                        left = np.stack([D[:, 1], -D[:, 0]], 1)
                        field = self.M.dbuild if ctx == 'courtyard' else self.M.droad
                        a, b = P + left * 3, P - left * 3
                        flip = self.M.grid.at(field, a[:, 0], a[:, 1]) < self.M.grid.at(field, b[:, 0], b[:, 1])
                        if ctx == 'courtyard':
                            flip = ~flip  # face away from the building
                        for (x, z), (dx, dz), fl in zip(P, D, flip):
                            s = 1 if fl else -1
                            self._bed(beds, x, z, heading_along(dx * s, dz * s), sid, 1.0, 0, 1 if sl else 2, sl)
                    continue
                w = it.get('width') or 1.5
                P, D, _, _ = resample(it['points'], G['stripStep'])
                N = np.stack([D[:, 1], -D[:, 0]], 1)
                for row in ((0.5, -0.5) if w >= 2.2 else (0.0,)):
                    Q = P + N * (row * w / 2 + (self.rng.random(len(P)) - .5) * 0.5)[:, None] + D * (self.rng.random(len(P)) - .3)[:, None]
                    pts.append(Q); own += [len(items)] * len(Q)
            else:
                g = poly(it)
                if g is None:
                    continue
                n = int(g.area / G['bedArea'] * 1.0)
                x0, z0, x1, z1 = g.bounds
                cand = int(n * (x1 - x0) * (z1 - z0) / max(g.area, 1)) + 1
                Q = np.stack([x0 + self.rng.random(cand) * (x1 - x0), z0 + self.rng.random(cand) * (z1 - z0)], 1)
                Q = Q[shapely.contains_xy(g, Q[:, 0], Q[:, 1])]
                pts.append(Q); own += [len(items)] * len(Q)
            items.append((m, lead, sl, it.get('height') or 1.2, FLAG_MEDIAN if ctx == 'median' else 0))
        self._place_beds(beds)
        if not pts or not sum(len(p) for p in pts):
            return
        P = np.concatenate(pts)
        ok = (self.M.blocked(P[:, 0], P[:, 1], 'shrub', 0.02) < 0) & ~self.M.in_lawn(P[:, 0], P[:, 1], 1.0) & ~self.shrubs_off(P[:, 0], P[:, 1])
        for j in np.flatnonzero(ok):
            x, z = float(P[j, 0]), float(P[j, 1])
            m, lead, sl, h, fl = items[own[j]]
            sid = lead if self.rng.random() < self.R['variety']['shrubGroup'] else pick(m, self.rng.random())
            s = self.cat[sid]
            scale = min(max(0.6 + 0.4 * h / s.height, 0.8), 1.25) * (0.9 + 0.3 * self.rng.random())
            dia = s.crown * scale
            if not inside(x, z, self.area) or not self.socc.free(x, z, dia, 0.7) or not self.occ.free(x, z, 0, floor=1.1):
                continue
            self.socc.add(x, z, dia)
            self.stats['geoShrubs'] += 1
            rank = (1 if kind_rank(s) and sl else 2) if self.rng.random() < 0.7 else 3
            self.emit(sid, x, z, None, scale, 1.0, fl, 3 if s.kind == 'groundcover' else rank, SRC_SHRUB, (0.5 if sl else 0.15) + 0.2 * self.rng.random())

    # ------------------------------------------------------------ streets
    def road_rule(self, e, x, z):
        cls = 'link' if e.get('link') else e.get('class')
        name = e.get('name')
        d = self.district(x, z)
        key = (cls, name, d.get('id'))
        if key not in self.road_cache:
            r = merge(self.R['default'], self.R['classes'].get(cls, {}))
            if cls not in ('motorway', 'service', 'link'):
                r = merge(r, d.get('road'))
            if name in self.R['roads'] and cls != 'link':
                r = merge(r, self.R['roads'][name])
            r['name'] = name or e.get('way') or e['id']
            bv = self.R['bedVariants']
            if name in bv['roads']:
                r['bedVariant'] = bv['roads'][name]
            elif d.get('id') in bv['districts']:
                r['bedVariant'] = bv['districts'][d['id']]
            else:
                r['bedVariant'] = bv['other'][stable_hash('bv', r['name']) % len(bv['other'])]
            r['cls'] = cls
            V = self.R['variety']
            if not r.get('uniform'):
                r['continuity'] = min(r['continuity'], V['heroContinuity'] if r.get('hero') else V['continuity'])
                r['runLength'] = min(r['runLength'], V['runLength'])
                r['mix'] = self.broaden(r['mix'])
                if r['median'].get('mix'):
                    r['median']['mix'] = self.broaden(r['median']['mix'])
            if self.city.live:
                sb = self.R['live']['setback']
                own = self.R['roads'].get(name, {}).get('setback') if cls != 'link' else None
                # A road's own setback is measured like the class defaults; carry its difference onto the live kerb.
                extra = max(0.0, own - self.R['live']['setbackFrom']) if own else 0.0
                r['setback'] = r.get('kerbGap', sb.get(cls, sb['default']) + extra)
            if name in self.R['roads'] and cls != 'link':
                r.setdefault('topUp', self.R['geoTrees']['topUp']['named'])
            self.road_cache[key] = r
        return self.road_cache[key]

    def broaden(self, mix):
        """Give a narrow canopy mix companion species, so a row never reads as one cloned tree."""
        m, V = self.mix(mix), self.R['variety']
        if len(m) >= V['minSpecies'] or any(self.cat[k].family != 'canopy' for k in m):
            return m
        out = dict(m)
        share = V['companionShare'] * sum(m.values())
        for k in V['companions']:
            if len(out) >= V['minSpecies']:
                break
            out.setdefault(k, share)
        return out

    def _row_species(self, r, lead, m):
        return lead if self.rng.random() < r['continuity'] else pick(m, self.rng.random())

    def bed_variant(self, v, x, z):
        """A list of variants changes from one stretch of bed to the next."""
        if not isinstance(v, list):
            return v
        n = self.R['bedVariants']['run']
        return v[stable_hash('bvr', int(x // n), int(z // n)) % len(v)]

    def _lead(self, r, mix, x, z, salt):
        m = self.mix(mix)
        L = r['runLength']
        run = (int((x + 0.37 * L) // L), int((z + 0.21 * L) // L))
        u = stable_unit(r['name'], salt, *run)
        top = max(m, key=m.get)
        # The heaviest species leads at least every other run, so a short road shows its signature tree.
        lead = top if (run[0] + run[1]) % 2 == 0 and len(m) > 1 else pick(m, u)
        drift = 1.0 + 0.2 * (stable_unit('h', r['name'], *run) - 0.5)
        return lead, m, drift, (r['name'], salt) + run

    def streets(self):
        M = self.M
        self.geo_trees(True)
        prio = {'trunk': 0, 'primary': 1, 'secondary': 2, 'tertiary': 3, 'motorway': 4, 'residential': 5, 'unclassified': 5}
        edges = [e for e in self.city.roads if road_level(e) == 'grade' and len(e['points']) >= 2]
        edges_sorted = sorted(range(len(edges)), key=lambda i: (prio.get(edges[i]['class'], 9 if edges[i]['class'] == 'service' else 6), edges[i]['id']))

        STEP = 2.0
        info = []
        for i in edges_sorted:
            e = edges[i]
            cls = e.get('class')
            if cls == 'service' and (not e.get('name') and e.get('service') in ('parking_aisle', 'alley') or e.get('service') == 'parking_aisle'):
                continue
            if e.get('service') in ('drive-through',):
                continue
            if e.get('live', {}).get('inner') or (cls not in self.R['classes'] and not e.get('link')):
                continue
            P, D, S, total = resample(e['points'], STEP)
            if not len(P):
                continue
            info.append((i, P, D, S, total))

        # Concatenate to batch geometry queries.
        AP = np.concatenate([q[1] for q in info]); AD = np.concatenate([q[2] for q in info])
        AE = np.concatenate([np.full(len(q[1]), q[0]) for q in info])
        AS = np.concatenate([q[3] for q in info])
        hw = np.array([(edges[i].get('width') or 6) / 2 for i in range(len(edges))])[AE]
        oneway = np.array([1 if e.get('oneway') == 1 else 0 for e in edges])[AE]
        keep = (AP[:, 0] > self.area[0] - 20) & (AP[:, 0] < self.area[2] + 20) & (AP[:, 1] > self.area[1] - 20) & (AP[:, 1] < self.area[3] + 20)
        AP, AD, AE, AS, hw, oneway = AP[keep], AD[keep], AE[keep], AS[keep], hw[keep], oneway[keep]
        right = np.stack([-AD[:, 1], AD[:, 0]], 1)

        # Median detection: probe right of oneway travel for another carriageway.
        medw = np.full(len(AP), np.inf)
        idx = np.flatnonzero(oneway == 1)
        svc = np.array([e.get('class') == 'service' for e in edges])
        idx = idx[~svc[AE[idx]]]
        for off in np.arange(0.5, 24.5, 0.75):
            open_ = idx[np.isinf(medw[idx])]
            q = AP[open_] + right[open_] * (hw[open_] + off)[:, None]
            hit = M.grid.at(M.rmask, q[:, 0], q[:, 1]) > 0
            medw[open_[hit]] = off

        # Bed placement batches collected, then validated.
        beds = []  # (x,z,heading,sid,scale,flags,rank,prio)
        cuts = np.flatnonzero(np.diff(AE) != 0) + 1
        bounds = np.concatenate([[0], cuts, [len(AP)]])

        # Precompute candidate lateral positions on each side for trees.
        cand_off = np.array([0.0, 0.4, 0.8, 1.4, 2.2, 3.0, 4.0, 5.0, 6.0, 7.5]) if self.city.live else np.array([0.0, 0.8, -0.6, 1.6, 3.0, 4.5, 6.0])
        rules = {}
        for a, b in zip(bounds[:-1], bounds[1:]):
            rules[a] = self.road_rule(edges[AE[a]], AP[(a + b) // 2, 0], AP[(a + b) // 2, 1])
        setb = np.zeros(len(AP)); rep = np.zeros(len(AP), int)
        for a, b in zip(bounds[:-1], bounds[1:]):
            setb[a:b] = rules[a]['setback']; rep[a:b] = a

        for sign in (-1, 1):  # -1 left, +1 right
            N = right * sign
            sel = np.ones(len(AP), bool)
            if sign == 1:
                sel &= medw > 14  # wider gaps between carriageways are planted as verges from both sides
            self._verge(AP, AD, N, AS, hw, setb, rep, rules, sel, cand_off, beds, sign < 0)

        # Medians
        msel = (medw <= 14)
        self._median(AP, AD, right, AS, hw, medw, rep, rules, msel, beds)

        self._place_beds(beds)

    def _place_beds(self, beds):
        M = self.M
        if beds:
            B = np.array([b[:3] + (b[4],) for b in beds])
            L = np.array([self.cat[b[3]].length for b in beds]) * B[:, 3] * 0.45
            W = np.array([self.cat[b[3]].crown for b in beds]) * B[:, 3] * 0.3
            ax, az = np.cos(B[:, 2]), -np.sin(B[:, 2])
            ok = M.blocked(B[:, 0], B[:, 1], 'shrub', 0.02) < 0
            for t in (-1, 1):
                ok &= M.blocked(B[:, 0] + ax * L * t * 0.8, B[:, 1] + az * L * t * 0.8, 'shrub', -0.2) < 0
                ok &= M.blocked(B[:, 0] - az * W * t, B[:, 1] + ax * W * t, 'shrub', -0.35) < 0
            ok &= ~M.in_lawn(B[:, 0], B[:, 1], self.R['lawns']['pad']) & ~self.shrubs_off(B[:, 0], B[:, 1])
            for j, b in enumerate(beds):
                if not ok[j]:
                    continue
                if not inside(b[0], b[1], self.area) or not self.socc.free(b[0], b[1], L[j], 1.0):
                    continue
                self.socc.add(b[0], b[1], L[j])
                self.emit(b[3], b[0], b[1], b[2], b[4], 1.0, b[5], b[6], SRC_BED, b[7])
                if b[8] is not None and b[3] == 'bed-layered':
                    self.variant[len(self.rows) - 1] = b[8]

    def _verge(self, AP, AD, N, AS, hw, setb, rep, rules, sel, cand_off, beds, left):
        M, A = self.M, self.R['areas']
        # Choose tree slots first.
        slots = []
        cuts = np.flatnonzero(np.diff(rep) != 0) + 1
        for a, b in zip(np.concatenate([[0], cuts]), np.concatenate([cuts, [len(AP)]])):
            r = rules[a]
            x0, z0 = AP[a]
            lead, mix, drift, key = self._lead(r, r['mix'], x0, z0, 'v')
            sp = r.get('spacing') or self.srule(lead)['spacing']
            phase = stable_unit(r['name'], int(x0 // 7), int(z0 // 7), left)
            k = (AS[a:b] - phase * sp) / sp
            slot_i = np.flatnonzero((np.floor(k) != np.floor(k - 2.0 / sp)) & sel[a:b]) + a
            for j in slot_i:
                slots.append((j, lead, mix, drift, key, sp))
        J = np.array([s[0] for s in slots], int)
        if len(J):
            V = self.R['variety']
            jit = (self.rng.random(len(J)) - .5) * 2 * np.array([s[5] for s in slots]) * V['jitter']
            base = AP[J] + AD[J] * jit[:, None] + N[J] * hw[J, None]
            offs = np.maximum(setb[J, None] + self.rng.random((len(J), 1)) * V['scatter'] + cand_off[None, :], 1.0 if self.city.live else 1.3)
            # Only reach far when the near slot is blocked by a path in front.
            C = base[:, None, :] + N[J][:, None, :] * offs[:, :, None]
            flat = C.reshape(-1, 2)
            blk = M.blocked(flat[:, 0], flat[:, 1], 'tree', 0.02).reshape(offs.shape)
            lawn = (M.in_lawn(flat[:, 0], flat[:, 1], self.R['lawns']['pad']) | self.near_pole(flat[:, 0], flat[:, 1]) | self.is_owned(flat[:, 0], flat[:, 1])).reshape(offs.shape)
            pid = EXCLUSIONS.index('path')
            choice = np.full(len(J), -1)
            for c in range(len(cand_off)):
                free = (choice < 0) & (blk[:, c] < 0) & ~lawn[:, c]
                if c >= 3:
                    free &= ((blk[:, :3] == pid) | ((blk[:, :3] == 1) & bool(self.city.live))).any(1)
                choice[free] = c
            narrow = np.zeros(len(J), bool)
            if self.city.live:
                # Verges too narrow for the usual margins still carry trees on main streets.
                N_ = np.array([g for g in np.flatnonzero(choice < 0) if rules[rep[J[g]]]['cls'] in self.R['live']['narrowVerge']], int)
                if len(N_):
                    Qn = base[N_, None, :] + N[J[N_]][:, None, :] * np.arange(0.5, 3.01, 0.25)[None, :, None]
                    qx, qz = Qn[..., 0].ravel(), Qn[..., 1].ravel()
                    ok = M.narrow_ok(qx, qz) & ~M.in_lawn(qx, qz, self.R['lawns']['pad']) & ~self.near_pole(qx, qz) & ~self.is_owned(qx, qz)
                    ok = ok.reshape(Qn.shape[:2])
                    for n in np.flatnonzero(ok.any(1)):
                        hit = np.flatnonzero(ok[n])
                        C[N_[n], 0] = Qn[n, hit[len(hit) // 2]]; choice[N_[n]] = 0; narrow[N_[n]] = True
            good = np.flatnonzero(choice >= 0)
            Q = C[good, choice[good]]
            dw = self.wall_dist(Q[:, 0], Q[:, 1])
            near = M.cgrid.at(M.cover_near, base[good, 0] + N[J[good], 0] * 4, base[good, 1] + N[J[good], 1] * 4)
            wide = M.cgrid.at(M.cover_wide, Q[:, 0], Q[:, 1])
            chm = M.cgrid.at(M.chm_max, Q[:, 0], Q[:, 1])
            for n, g in enumerate(good):
                j, lead, mix, drift, key, sp = slots[g]
                r = rules[rep[j]]
                x, z = Q[n]
                sl = self.in_slice(x, z)
                evid = min(1.0, near[n] * 1.6 + wide[n] * 1.2)
                gain = r['canopyGain'] if sl else max(r['canopyGain'], 0.8)
                p = r['fill'] * ((1 - gain) + gain * evid * 1.25)
                if not sl:
                    p *= 0.85
                if self.use_geo:
                    p *= r.get('topUp', self.R['geoTrees']['topUp'].get(r['cls'] if sl else 'outer', 0.3))
                p = min(p, 0.95)  # occasional gap
                if self.rng.random() > p or self._row_gap(r, x, z):
                    continue
                sid = self._row_species(r, lead, mix)
                tgt = chm[n] * A['chmGain'] + A['chmBias'] if chm[n] > 4 else None
                flags = FLAG_HERO if r.get('hero') and sid == lead else 0
                if self.tree(sid, x, z, dw[n], 0.42, r['heights'] * drift, tgt, flags, SRC_ROAD, key + (int(x // 40), int(z // 40)), u=None, floor=min(sp, 13) * (0.7 if self.use_geo else 0.6), form=r.get('form'), cc=r.get('crownClearance')):
                    if narrow[g]:
                        self.pits.add(len(self.rows) - 1); self.stats['narrowVergeTrees'] += 1
                    self.lean(self.last[0], x, z, -N[j])
        self._verge_beds(AP, AD, N, AS, hw, rep, rules, sel, beds, left)

    def _row_gap(self, r, x, z):
        """Irregular breaks in generated rows."""
        V = self.R['variety']
        if r.get('uniform'):
            return False
        return stable_unit('gap', r['name'], int((x + 0.4 * z) // V['gapCell']), int((z - 0.4 * x) // V['gapCell'])) < r.get('gaps', V['gaps'])

    def _verge_beds(self, AP, AD, N, AS, hw, rep, rules, sel, beds, left):
        """Kerb beds every 4 m. Each station takes the first free lateral slot: a full bed if it
        fits, else a narrow hedge; on main avenues in the slice a second layer goes behind."""
        M, A = self.M, self.R['areas']
        J = [j for j in np.flatnonzero(sel & (np.mod(AS // 2, 2) == 0)) if rules[rep[j]]['bedCover'] > 0]
        keep = []
        for j in J:
            r = rules[rep[j]]
            x, z = AP[j] + N[j] * (hw[j] + 1.5)
            sl = self.in_slice(x, z)
            cov = r['bedCover'] if sl else r['bedCover'] * A['outerBed'] * (1.0 if r['cls'] in ('trunk', 'primary', 'secondary', 'tertiary') else 0.5)
            run = (int(x // 60), int(z // 60))
            if cov < 0.6:
                cov *= min(1.5, 0.4 + float(M.cgrid.at(M.cover_wide, x, z)) * 2.5)
            if stable_unit('bed', r['name'], *run) <= cov:
                keep.append((j, sl))
        if not keep:
            return
        J = np.array([k[0] for k in keep])
        off = self.shrubs_off(AP[J, 0] + N[J, 0] * (hw[J] + 2), AP[J, 1] + N[J, 1] * (hw[J] + 2))
        keep = [k for k, o in zip(keep, off) if not o]
        if not keep:
            return
        J = J[~off]
        base, n, d = AP[J] + N[J] * hw[J, None], N[J], AD[J]

        def fits(offs, reach):
            """(stations, offsets) mask of free slots."""
            C = base[:, None, :] + n[:, None, :] * offs[None, :, None]
            ok = M.blocked(C[..., 0].ravel(), C[..., 1].ravel(), 'shrub', 0.02) < 0
            for vec, amt, slack in ((d, 1.5, -0.2), (d, -1.5, -0.2), (n, reach, -0.25), (n, -reach, -0.25)):
                Q = (C + vec[:, None, :] * amt).reshape(-1, 2)
                ok &= M.blocked(Q[:, 0], Q[:, 1], 'shrub', slack) < 0
            ok &= ~M.in_lawn(C[..., 0].ravel(), C[..., 1].ravel(), self.R['lawns']['pad'])
            return ok.reshape(C.shape[:2])

        deep = np.array([1.25, 1.6, 2.1, 2.7, 3.4, 4.2, 5.0, 5.8, 6.8, 8.0])
        thin = np.array([0.75, 1.0, 1.4, 1.9, 2.5, 3.3, 4.2, 5.2])
        f_deep, f_thin = fits(deep, 0.4), fits(thin, 0.2)
        for i, (j, sl) in enumerate(keep):
            r = rules[rep[j]]
            sid = r['bed']
            layered = sl and r.get('layers', 2 if r['cls'] in A['layeredClasses'] else 1) > 1
            if layered and sid == 'bed-layered' and stable_unit('hedged', r['name'], int(base[i, 0] // 90), int(base[i, 1] // 90)) < r.get('hedged', A['hedged']):
                sid = 'hedge-low'  # a clipped front edge with mixed planting behind
            first = deep[np.argmax(f_deep[i])] if f_deep[i].any() else None
            near = thin[np.argmax(f_thin[i])] if f_thin[i].any() else None
            sg = -1 if left else 1
            h = heading_along(d[i, 0] * sg, d[i, 1] * sg)
            put = lambda o, sp, rk: self._bed(beds, *(base[i] + n[i] * o), h, sp, 4.0 / self.cat[sp].length, 0, rk, sl, r.get('bedVariant'))
            rk = 1 if sl else 2
            if sid == 'hedge-low' and near is not None:
                put(near, 'hedge-low', rk); used = near
            elif first is not None and (near is None or first < near + 1.0):
                put(first, sid, rk); used = first
            elif near is not None:
                put(near, 'hedge-low', rk); used = near
            else:
                continue
            if layered:
                back = np.flatnonzero(f_deep[i] & (deep >= used + (1.5 if sid == 'hedge-low' else 2.2)))
                if len(back) and deep[back[0]] <= used + 3.6:
                    put(deep[back[0]], 'bed-layered', 2)

    def _bed(self, beds, x, z, h, sid, scale, flags, rank, sl, variant=None):
        beds.append((float(x), float(z), h, sid, scale, flags, rank, (0.7 if sl else 0.3) + 0.2 * stable_unit('p', int(x // 60), int(z // 60)), self.bed_variant(variant, x, z)))

    def _median(self, AP, AD, N, AS, hw, medw, rep, rules, msel, beds):
        M = self.M
        J = np.flatnonzero(msel)
        if not len(J):
            return
        # One side owns each median: the carriageway heading into the half-plane x>0.
        own = (AD[J, 0] > 0.02) | ((np.abs(AD[J, 0]) <= 0.02) & (AD[J, 1] > 0))
        J = J[own]
        w = medw[J]
        C = AP[J] + N[J] * (hw[J] + w / 2)[:, None]
        # Refine on the exact geometry, staying between the two kerbs that bound this median.
        offs = np.arange(-1.0, w.max() + 3.0, 0.5)
        G = AP[J][:, None, :] + N[J][:, None, :] * (hw[J, None] + offs)[..., None]
        rd = M.dist('road', G[..., 0].ravel(), G[..., 1].ravel(), 20).reshape(G.shape[:2])
        peak = np.argmax(np.where(offs[None, :] <= w[:, None] + 1.0, rd, -1), 1)
        C = G[np.arange(len(J)), peak]
        half = rd[np.arange(len(J)), peak]
        w = half * 2
        ok = M.blocked(C[:, 0], C[:, 1], 'tree', 0.02) < 0
        ok &= ~M.in_lawn(C[:, 0], C[:, 1], self.R['lawns']['pad']) & ~self.near_pole(C[:, 0], C[:, 1]) & ~self.is_owned(C[:, 0], C[:, 1])
        dw = self.wall_dist(C[:, 0], C[:, 1])
        self.median_samples = (C, w)
        lastk = {}
        lead_c = {}
        for n, j in enumerate(J):
            r = rules[rep[j]]
            mr = r['median']
            if w[n] < 1.0:
                continue
            x, z = C[n]
            if rep[j] not in lead_c:
                lead_c[rep[j]] = self._lead(r, mr.get('mix') or r['mix'], x, z, 'm')
            lead, mix, drift, key = lead_c[rep[j]]
            sl = self.in_slice(x, z)
            sp = mr.get('spacing') or r.get('spacing') or self.srule(lead)['spacing']
            k = int(AS[j] // sp)
            if ok[n] and w[n] >= mr['minWidth'] and lastk.get(rep[j]) != k and (AS[j] % sp) >= 2 * self.R['variety']['jitter'] * sp * stable_unit('mj', r['name'], rep[j], k):
                sid = self._row_species(r, lead, mix)
                # Narrow strips take slimmer crowns.
                hm = mr.get('heights', r['heights']) * drift * (0.88 if w[n] < 3.5 else 1.0)
                p = mr['fill'] * (1 if sl else max(0.35, 1 - r['canopyGain']))
                lastk[rep[j]] = k
                if self.rng.random() < p and not self._row_gap(r, x, z):
                    flags = FLAG_MEDIAN | (FLAG_HERO if r.get('hero') and not mr.get('mix') and sid == lead else 0)
                    self.tree(sid, x, z, dw[n], 0.6, hm, None, flags, SRC_MEDIAN, key, spread_mul=0.9 if w[n] < 3.5 else 1.0, floor=min(sp, 10) * 0.7, form=r.get('form'))
            cov = mr['bedCover'] * (1 if sl else self.R['areas']['outerBed'])
            run = (int(x // 60), int(z // 60))
            if stable_unit('mbed', r['name'], *run) > cov:
                continue
            sid = mr['bed'] if w[n] >= 2.9 else 'hedge-low'
            seg = self.cat[sid].length
            if (AS[j] // seg) == ((AS[j] - 2.0) // seg):
                continue
            cx, cz = C[n] - AD[j] * (AS[j] % seg)
            depth = self.cat[sid].crown
            h_fwd = heading_along(AD[j, 0], AD[j, 1]); h_back = h_fwd + math.pi
            rank = 1 if sl else 2
            if w[n] > 7:
                o = w[n] / 2 - 0.5 - depth / 2
                a = np.array((cx, cz)) - N[j] * o; b = np.array((cx, cz)) + N[j] * o
                self._bed(beds, a[0], a[1], h_fwd, sid, 1.0, FLAG_MEDIAN, rank, sl, mr.get('bedVariant', r.get('bedVariant')))
                self._bed(beds, b[0], b[1], h_back, sid, 1.0, FLAG_MEDIAN, rank, sl, mr.get('bedVariant', r.get('bedVariant')))
            else:
                self._bed(beds, cx, cz, h_fwd, sid, 1.0, FLAG_MEDIAN, rank, sl, mr.get('bedVariant', r.get('bedVariant')))
        self.stats['medianSamples'] = len(J)

    def accents(self):
        """A second, looser layer of shrubs behind roadside beds in the slice."""
        S = [r for r in self.rows if r[8] == SRC_BED and not (r[6] & FLAG_MEDIAN) and self.in_slice(r[1], r[2])]
        pts = []
        for r in S[::2]:
            h = r[3]
            bx, bz = math.sin(h), math.cos(h)  # backwards
            if self.rng.random() < 0.45:
                o = 1.6 + self.rng.random() * 1.4
                pts.append((r[1] + bx * o, r[2] + bz * o))
        # Clumps around roadside trunks give a second, taller layer behind the kerb bed.
        for r in self.rows:
            if r[8] == SRC_ROAD and self.in_slice(r[1], r[2]) and self.rng.random() < 0.7:
                a = self.rng.random() * 6.283
                for k in range(self.rng.integers(1, 4)):
                    o = 1.3 + self.rng.random() * 2.0
                    pts.append((r[1] + math.cos(a + k * 1.1) * o, r[2] + math.sin(a + k * 1.1) * o))
        if not pts:
            return
        P = np.array(pts)
        ok = (self.M.blocked(P[:, 0], P[:, 1], 'shrub', 0.05) < 0) & ~self.M.in_lawn(P[:, 0], P[:, 1], 1)
        for (x, z), good in zip(P, ok):
            if not good or not inside(x, z, self.area) or not self.occ.free(x, z, 0, floor=1.0) or not self.socc.free(x, z, 1.2, 0.8):
                continue
            m = self.mix(self.district(x, z).get('shrubMix', 'shrub-bed'))
            sid = pick(m, stable_unit('acc', int(x // 10), int(z // 10)) if self.rng.random() < self.R['variety']['shrubGroup'] else self.rng.random())
            self.socc.add(x, z, 1.2)
            self.emit(sid, x, z, None, 0.85 + .5 * self.rng.random(), 1.0, 0, 2 if self.rng.random() < .6 else 3, SRC_SHRUB, 0.5 + .2 * self.rng.random())

    # ------------------------------------------------------------ areas
    def _site_rules(self):
        if self._sites_done:
            return
        self._sites_done = True
        A = self.R['areas']
        self.site_rules = [None]
        for it in self.M.sites[1:]:
            k = it.get('kind') if it.get('kind') in A['kinds'] else 'grass'
            k = self.R.get('designations', {}).get(it.get('designation') or '', k)
            over = self.R['sites'].get(it.get('name') or '', {})
            self.site_rules.append(dict(A['kinds'][k], **over, _over=over, _kind=k))

    def _area_mix(self, kind, sr, d):
        if sr and 'mix' in sr['_over']:
            return sr['mix']
        if d.get('areaMix') and kind not in ('meadow', 'wood', 'none'):
            return d['areaMix']
        if d.get('areaMix') and d['id'] == 'gardens':
            return d['areaMix']
        return (sr or self.R['areas']['kinds'][kind])['mix']

    def areas(self):
        M, A = self.M, self.R['areas']
        self._site_rules()
        self.geo_trees(False)
        x0, z0, x1, z1 = self.area
        st = 4.5
        gx, gz = np.meshgrid(np.arange(x0, x1, st), np.arange(z0, z1, st))
        X = (gx + self.rng.random(gx.shape) * st).ravel(); Z = (gz + self.rng.random(gz.shape) * st).ravel()
        kind = M.kind_at(X, Z)
        keep = (M.grid.at(M.dbuild, X, Z) >= 2) & (M.grid.at(M.droad, X, Z) >= 3) & (kind != LAWN)
        chm = M.cgrid.at(M.canopy, X, Z); cnear = M.cgrid.at(M.cover_near, X, Z)
        site = M.grid.at(M.site, X, Z)
        base_by_site = np.array([A['kinds']['none']['base']] + [s['base'] for s in self.site_rules[1:]])
        base = base_by_site[site] * (st * st / 1e4)
        meas = (chm >= A['canopyMin']) & (cnear > 0.45)
        if self.use_geo:
            # Detected crowns cover the canopy; only hand-tuned gardens keep some extra fill.
            keepers = np.array([0.0] + [self.R['geoTrees']['siteTopUp'] * ('base' in s['_over']) for s in self.site_rules[1:]])
            base = base * keepers[site]
            meas = np.zeros_like(meas)
        keep &= meas | (self.rng.random(len(X)) < base)
        X, Z, kind, chm, site, meas, cnear = X[keep], Z[keep], kind[keep], chm[keep], site[keep], meas[keep], cnear[keep]
        sl = self.detail(X, Z)
        # Outside the slice drop some base fill.
        thin = sl | meas | (self.rng.random(len(X)) < A['outerDensity'] * 1.2)
        order = np.flatnonzero(thin)
        order = order[np.argsort(-(chm[order] + 6 * self.rng.random(len(order)) + 4 * meas[order]))]
        X, Z, kind, chm, site, meas, sl = X[order], Z[order], kind[order], chm[order], site[order], meas[order], sl[order]
        ok = (M.blocked(X, Z, 'tree', 0.02) < 0) & ~M.in_lawn(X, Z, self.R['lawns']['pad']) & ~self.near_pole(X, Z) & ~self.is_owned(X, Z) & self.grove_allows(X, Z)
        dw = self.wall_dist(X, Z)
        shore = M.grid.at(M.dwater, X, Z)
        for i in np.flatnonzero(ok):
            x, z = float(X[i]), float(Z[i])
            if not self.occ.free(x, z, 0, floor=4.0):
                continue
            sr = self.site_rules[site[i]] or A['kinds']['none']
            kname = GREEN_KINDS[kind[i]]
            d = self.district(x, z)
            sr_ = sr if site[i] else None
            mix = self._area_mix(kname, sr_, d)
            if shore[i] < 18 and not (sr_ and 'mix' in sr_['_over']) and x > A['coastFromX']:
                mix = 'coast'
            m = self.mix(mix)
            cell = (int(x // 35), int(z // 35))
            sid = pick(m, stable_unit('c', *cell) if self.rng.random() < self.R['variety']['group'] else self.rng.random())
            if self._glade(x, z, self.R['geoTrees']['glades']):
                continue
            tgt = None
            if meas[i]:
                tgt = chm[i] * A['chmGain'] + A['chmBias']
                if tgt < 7 and self.cat[sid].height > 12 and self.rng.random() < 0.4 and kname in ('none', 'garden'):
                    sid = pick(self.mix('garden-ornamental'), self.rng.random())
            k = sr['pack'] * (0.95 if sl[i] else 0.95 / math.sqrt(A['outerDensity'])) / math.sqrt(d.get('boost', 1.0) if meas[i] else 1.0)
            flags = FLAG_HERO if sr.get('hero') and self.rng.random() < 0.5 else 0
            self.tree(sid, x, z, dw[i], k, sr.get('heights', 1.0) * (1 if meas[i] else 0.92), tgt, flags, SRC_AREA, cell, spread_mul=sr.get('spread', 1.0))

        self._shrubs()

    def _shrubs(self):
        M, A = self.M, self.R['areas']
        x0, z0, x1, z1 = self.area
        st = 5.0
        lo, hi = A['clumpShrubs']; avg = (lo + hi) / 2
        gx, gz = np.meshgrid(np.arange(x0, x1, st), np.arange(z0, z1, st))
        X = (gx + self.rng.random(gx.shape) * st).ravel(); Z = (gz + self.rng.random(gz.shape) * st).ravel()
        kind = M.kind_at(X, Z); site = M.grid.at(M.site, X, Z)
        dens = np.array([A['kinds']['none']['shrubs']] + [s['shrubs'] for s in self.site_rules[1:]])[site].astype(float)
        cov = M.cgrid.at(M.cover_near, X, Z)
        # Shrubs gather under and around trees; untouched open turf stays mostly clear.
        mod = np.where(kind == GREEN_KINDS.index('flowerbed'), 1.0, np.where(kind == GREEN_KINDS.index('garden'), 1.0, 0.35 + 1.5 * cov))
        mod = np.where(kind == 0, cov * 2.5, mod)
        led = np.array([False] + [bool(s.get('ledShrubs')) for s in self.site_rules[1:]])[site]
        mod = np.where(led, np.where(cov > 0.3, 1.3, 0.05), mod)
        sl = self.detail(X, Z)
        shrub_boost = np.array([1.0] + [d.get('shrubBoost', 1.0) for d in self.districts])
        per_clump = dens * mod * (st * st / 1e4) / avg * np.where((X >= SLICE_AREA[0]) & (X < SLICE_AREA[2]) & (Z >= SLICE_AREA[1]) & (Z < SLICE_AREA[3]), A.get('sliceShrubs', 1.3), A.get('outerShrubs', 0.5)) * shrub_boost[self.dgrid.at(self.dmask, X, Z)]
        keep = (self.rng.random(len(X)) < per_clump) & (M.grid.at(M.hard, X, Z) == 0) & (kind != LAWN)
        P, own = [], []
        for i in np.flatnonzero(keep):
            n = self.rng.integers(lo, hi + 1)
            pts = np.stack([X[i] + self.rng.normal(0, 1.8, n), Z[i] + self.rng.normal(0, 1.8, n)], 1)
            P.append(pts); own += [i] * n
        if not P:
            return
        P = np.concatenate(P); own = np.array(own)
        ok = (M.blocked(P[:, 0], P[:, 1], 'shrub', 0.05) < 0) & ~M.in_lawn(P[:, 0], P[:, 1], 1.0) & ~self.shrubs_off(P[:, 0], P[:, 1])
        cur, lead, m = -1, None, None
        for (x, z), i, good in zip(P, own, ok):
            if not good or not inside(x, z, self.area):
                continue
            if i != cur:
                cur = i
                sr = self.site_rules[site[i]] or A['kinds']['none']
                d = self.district(x, z)
                name = (sr.get('_over') or {}).get('shrubMix') or d.get('shrubMix') or sr.get('shrubMix') or 'shrub-tropic'
                m = self.mix(name); lead = pick(m, self.rng.random())
            sid = lead if self.rng.random() < self.R['variety']['shrubGroup'] + 0.1 else pick(m, self.rng.random())
            s = self.cat[sid]
            scale = 0.85 + 0.45 * self.rng.random()
            dia = s.crown * scale
            if not self.socc.free(x, z, dia, 0.75) or not self.occ.free(x, z, 0, floor=0.9 + dia * 0.3):
                continue
            self.socc.add(x, z, dia)
            rank = 1 if (s.height >= 1.5 and sl[i]) else (2 if self.rng.random() < (0.6 if sl[i] else 0.3) else 3)
            if s.kind == 'groundcover':
                rank = 3
            self.emit(sid, x, z, None, scale, 1.0, 0, rank, SRC_SHRUB, (0.4 if sl[i] else 0.1) + 0.3 * self.rng.random())

    # ------------------------------------------------------------ output
    def _mend_beds(self, R, var, keep, ids):
        """Join neighbouring segments end to end and swap lone segments, which show cut ends, for shrubs."""
        B = np.flatnonzero(keep & (R[:, 8] == SRC_BED))
        if not len(B):
            return
        sp = R[B, 0].astype(int)
        L = np.array([s.length for s in ids])[sp] * R[B, 4]
        P, h = R[B, 1:3], R[B, 3]
        ax = np.stack([np.cos(h), -np.sin(h)], 1)
        pairs = cKDTree(P).query_pairs(6.5, output_type='ndarray').reshape(-1, 2)
        a, b = pairs[:, 0], pairs[:, 1]
        rel = P[b] - P[a]
        along = np.abs((rel * ax[a]).sum(1)); across = np.abs(rel[:, 0] * ax[a, 1] - rel[:, 1] * ax[a, 0])
        avg = (L[a] + L[b]) / 2
        link = (sp[a] == sp[b]) & (np.abs((ax[a] * ax[b]).sum(1)) > 0.8) & (along > 0.5 * avg) & (along < 1.45 * avg) & (across < 1.0)
        a, b, gap = a[link], b[link], (along / avg)[link]
        # Stretch slightly short segments so runs close up.
        stretch = np.ones(len(B))
        np.maximum.at(stretch, a, np.minimum(gap, 1.25)); np.maximum.at(stretch, b, np.minimum(gap, 1.25))
        R[B, 4] *= stretch
        # One rank and variant per run, so thinning never leaves single segments.
        parent = list(range(len(B)))
        def root(i):
            while parent[i] != i:
                parent[i] = parent[parent[i]]; i = parent[i]
            return i
        for i, j in zip(a.tolist(), b.tolist()):
            ri, rj = root(i), root(j)
            if ri != rj:
                parent[max(ri, rj)] = min(ri, rj)
        rt = np.array([root(i) for i in range(len(B))])
        np.minimum.at(R[:, 7], B[rt], R[B, 7])
        R[B, 7] = R[B[rt], 7]
        # Long runs keep the change of variant between stretches, in whole blocks.
        n = self.R['bedVariants']['run']
        block = {}
        for k in range(len(B)):
            var[B[k]] = block.setdefault((rt[k], int(P[k, 0] // n), int(P[k, 1] // n)), var[B[k]])
        size = np.bincount(rt, minlength=len(B))[rt]
        swap = self.R['bedVariants']['lone']
        for k in np.flatnonzero(size == 1):
            i = B[k]
            name = ids[sp[k]].id
            m = swap.get(f'{name}:{var[i]}', swap.get(name, swap['default']))
            s = self.cat[pick(m, stable_unit('lone', round(P[k, 0]), round(P[k, 1])))]
            R[i, 0] = s.index; R[i, 4] = min(max(ids[sp[k]].height / s.height, 0.85), 1.25); R[i, 5] = 1.15; R[i, 8] = SRC_SHRUB
            var[i] = int(self.rng.integers(s.variants))
            self.stats['loneSegmentsSwapped'] += 1

    def finish(self):
        R = np.array(self.rows, float)
        B = self.R['budget']
        ids = list(self.cat.values())
        is_t = np.array([s.is_tree for s in ids])[R[:, 0].astype(int)]
        keep = np.ones(len(R), bool)
        keep[list(self.dropped)] = False
        nv = np.array([s.variants for s in ids])[R[:, 0].astype(int)]
        leaner = np.array([s.id in self.R['leaners'] for s in ids])[R[:, 0].astype(int)]
        # Later bed-layered variants are only ever chosen on purpose.
        nv = np.where(R[:, 0] == self.cat['bed-layered'].index, np.minimum(nv, 4), nv)
        var = (self.rng.random(len(R)) * np.where(leaner, np.maximum(nv - 1, 1), nv)).astype(int)
        for i, v in self.variant.items():
            var[i] = v
        pit = np.zeros(len(R), bool); pit[list(self.pits)] = True
        if self.city.live:
            # Belt and braces: nothing but deliberate pits off soft live ground.
            stray = ~self.city.live.at(R[:, 1], R[:, 2], self.city.live.soft) & ~pit
            self.stats['strayDropped'] = int(stray.sum()); keep &= ~stray
        R[self.is_owned(R[:, 1], R[:, 2]), 7] = np.minimum(R[self.is_owned(R[:, 1], R[:, 2]), 7], 1)
        ti = np.flatnonzero(is_t & keep)
        if len(ti) > B['maxTrees']:
            keep[ti[np.argsort(-R[ti, 9])[B['maxTrees']:]]] = False
            self.stats['trimmedTrees'] = len(ti) - B['maxTrees']
        room = B['maxPlants'] - int((keep & is_t).sum())
        si = np.flatnonzero(~is_t & keep)
        if len(si) > room:
            keep[si[np.argsort(-R[si, 9])[room:]]] = False
            self.stats['trimmedShrubs'] = len(si) - room
        self._mend_beds(R, var, keep, ids)
        R = R[keep]
        sp = R[:, 0].astype(int)
        return dict(sp=sp, x=R[:, 1], z=R[:, 2], y=self.city.ground_y(R[:, 1], R[:, 2]), heading=R[:, 3], scale=R[:, 4],
                    spread=R[:, 5], flags=R[:, 6].astype(int), rank=R[:, 7].astype(int), src=R[:, 8].astype(int),
                    variant=var[keep], pit=pit[keep], seed=self.rng.integers(0, 64, len(R)))
