"""Authored planting along the race corridor and the bay frontage (corridor.json)."""
import json
import math
from collections import Counter, defaultdict

import cv2
import numpy as np
from scipy.spatial import cKDTree
from shapely.geometry import LineString

from common import FLAG_HERO, FLAG_MEDIAN, heading_facing, pick, stable_unit
from masks import EXCLUSIONS, Grid, poly
from planting import SRC_BED, SRC_CORRIDOR, SRC_SHRUB, resample


class Corridor:
    def __init__(self, pl, path):
        self.pl, self.M, self.L, self.cat = pl, pl.M, pl.city.live, pl.cat
        self.cfg = cfg = json.load(open(path))
        self.rng = np.random.default_rng(77)
        self.stretches = []
        for st in cfg['stretches']:
            st = {**cfg['default'], **st}
            st['axis'] = np.array(st.get('road') or st['line'], float)
            self.stretches.append(st)

        self.g = g = Grid(cfg['rect'], 0.5)
        # Ownership: route stretches, then frontage lines, then the band nearest the route.
        self.zone = np.full((g.h, g.w), -1, np.int16)
        route = [i for i, st in enumerate(self.stretches) if 'road' in st]
        lines = [i for i, st in enumerate(self.stretches) if 'line' in st]
        for i, reach in [(i, self.stretches[i]['reach']) for i in route + lines] + [(i, cfg['core']) for i in route]:
            self.zone[g.fill(g.empty(), [LineString(self.stretches[i]['axis']).buffer(reach, quad_segs=4)]) > 0] = i
        self._fields()
        self.log = defaultdict(Counter)
        self._palm_rows()
        pl.owned = self.inside
        pl.no_shrubs = self.inside
        pl.restyle = self.restyle

    def inside(self, x, z):
        x, z = np.atleast_1d(x), np.atleast_1d(z)
        r = self.cfg['rect']
        return (x > r[0]) & (x < r[2]) & (z > r[1]) & (z < r[3]) & (self.g.at(self.zone, x, z) >= 0)

    def at(self, x, z, img):
        return self.g.at(img, x, z)

    def _fields(self):
        g, M, L = self.g, self.M, self.L
        xs, zs = g.centers()
        X, Z = np.meshgrid(xs, zs)
        cls = L.at(X, Z)
        c0, r0 = g.x0, g.z0
        near = lambda k: [q for q in M.geoms[k] if q.bounds[2] > c0 and q.bounds[0] < c0 + g.w * .5 and q.bounds[3] > r0 and q.bounds[1] < r0 + g.h * .5]
        hard = {k: g.fill(g.empty(), near(k)) for k in ('building', 'landmark', 'plaza', 'construction', 'parking', 'pitch', 'deck', 'mrt', 'conflict')}
        dist = lambda m: cv2.distanceTransform((1 - (m > 0)).astype(np.uint8), cv2.DIST_L2, 5) * .5
        self.dist = {k: dist(v) for k, v in hard.items()}
        for k, f in M.fields.items():
            self.dist[k] = f.dist(X.ravel(), Z.ravel()).reshape(X.shape)
        lawn = g.fill(g.empty(), [q.buffer(1.5) for q in M.lawns]) > 0

        def free(kind, skip=None):
            ok = ~lawn
            for k, m in zip(EXCLUSIONS, M.mvec[kind]):
                if k == skip:
                    continue
                ok &= self.dist[k] >= m + (0.3 if k in M.fields else 0.5)
            return ok
        self.ftree, self.fshrub = free('tree'), free('shrub')
        # Planter strips carved out of the road-facing edge of a mapped open lot.
        self.reclaim = np.zeros_like(self.ftree)
        want = [(i, st['reclaim']) for i, st in enumerate(self.stretches) if st.get('reclaim')]
        if want:
            pt, ps = free('tree', 'plaza'), free('shrub', 'plaza')
            for i, dmax in want:
                r = (self.zone == i) & (self.dist['plaza'] < 1.5) & (self.dist['road'] < dmax) & ps
                self.ftree |= r & pt; self.fshrub |= r; self.reclaim |= r
        # Ground that could take a pit: everything hard except paving is clear.
        paved = np.isin(cls, [L.cls[k] for k in ('sidewalk', 'path', 'plaza', 'open', 'grass', 'verge')])
        self.fpit, self.fsqueeze = ~lawn & paved, ~lawn & paved
        for k, m in zip(EXCLUSIONS, M.mvec['tree']):
            if k not in ('path', 'plaza'):
                self.fpit &= self.dist[k] >= m + 0.4
                # Narrow strips between kerb and a landmark facade.
                self.fsqueeze &= self.dist[k] >= ({'road': 0.75, 'landmark': 0.5}.get(k, m + 0.4))
        self.median = cls == L.cls['median']
        for i, st in enumerate(self.stretches):
            if st.get('openShore'):  # bare promenade between the seawall and the planting
                bare = (self.zone == i) & (self.dist['water'] < st['openShore'])
                self.ftree &= ~bare; self.fshrub &= ~bare; self.fpit &= ~bare

        t = L.track
        rx = ((X - L.rect[0]) / t['step']).astype(int); rz = ((Z - L.rect[1]) / t['step']).astype(int)
        race = (L.race[rz, rx] > 0).astype(np.uint8)
        dress = race.copy()
        g.fill(dress, [poly({'footprint': s['footprint']}) for s in t['stands'] if s.get('footprint')])
        D = L.dressing
        ins = (D[:, 0] > g.x0) & (D[:, 0] < g.x0 + g.w * .5) & (D[:, 2] > g.z0) & (D[:, 2] < g.z0 + g.h * .5)
        r, c = g.idx(D[ins, 0], D[ins, 2]); dress[r, c] = 1
        self.race = race > 0
        self.drace = dist(dress)
        # race.bin already reaches route + margin + trunk radius; one more cell keeps added trunks past route + 2 m.
        pad = self.cfg['raceClear']
        self.ftree &= self.drace > pad
        self.fpit &= self.drace > pad
        self.fsqueeze &= self.drace > pad
        self.fbed = self.fshrub & (self.drace > 1.2)
        # Keep crowns out of the larger grandstands.
        big = [q for q in (poly({'footprint': s['footprint']}) for s in t['stands'] if s.get('footprint')) if q is not None and q.area > 400]
        if big and self.cfg.get('standClear'):
            self.ftree &= dist(g.fill(g.empty(), big)) > self.cfg['standClear']
        self.kd = {}
        self.since = 0

    def _palm_rows(self):
        """Resolve photographed palm rows to stations, optionally held at a fixed distance from the shore or kerb."""
        index = {st['id']: i for i, st in enumerate(self.stretches)}
        self.palm_rows, pts, own = [], [], []
        for row in self.cfg.get('palms', []):
            i = index[row['stretch']]
            spc = row.get('spacing', 8)
            P, D, _, total = resample(row['line'], spc, 0.0)
            end = np.array(row['line'][-1], float)
            if total - spc * (len(P) - 1) > spc * .6:
                P, D = np.vstack([P, end]), np.vstack([D, D[-1]])
            if 'keep' in row:
                field, want = row['keep']
                offs = np.arange(-14, 14.01, 0.4)
                for k in range(len(P)):
                    Q = P[k] + np.array([D[k, 1], -D[k, 0]]) * offs[:, None]
                    P[k] = Q[np.argmin(np.abs(self.at(Q[:, 0], Q[:, 1], self.dist[field]) - want) + np.abs(offs) * .02)]
            self.palm_rows.append((i, row, P, D))
            for a, b in zip(P[:-1], P[1:]):
                for q in np.linspace(a, b, max(2, int(np.hypot(*(b - a)) / 1.5))):
                    pts.append(q); own.append(len(self.palm_rows) - 1)
            pts.append(P[0]); own.append(len(self.palm_rows) - 1)
        self.palm_kd = cKDTree(np.array(pts)) if pts else None
        self.palm_own = own
        self.planted_palms = False

    def palm_row_at(self, x, z):
        if self.palm_kd is None:
            return None
        d, k = self.palm_kd.query((x, z), distance_upper_bound=12)
        if not math.isfinite(d):
            return None
        row = self.palm_rows[self.palm_own[k]][1]
        return row if d <= row.get('clear', 4.0) else None

    def palm_form(self, sid, row):
        h = self.cat[sid].height
        return row.get('forms', {}).get(sid) or row.get('form') or [h * .95, h * 1.2, 1.05]

    def palms(self):
        """Rows and clumps of palms seen in photos. They go first so later rows leave room for them."""
        pl = self.pl
        ring = np.array([(0, 0)] + [(r * math.cos(a), r * math.sin(a)) for r in np.arange(0.5, 8.1, 0.5) for a in np.linspace(0, 2 * math.pi, 12, endpoint=False)])
        rad = np.hypot(ring[:, 0], ring[:, 1])
        for n, (i, row, P, D) in enumerate(self.palm_rows):
            free = (self.fsqueeze if row.get('squeeze') else self.fpit) | self.ftree
            near = ring[rad <= row.get('snap', 3.0)]
            st = {'crownClearance': row.get('crownClearance', 0.3), 'minSpread': 0.75, 'pack': 0.25, 'tight': row.get('tight'),
                  'tightForm': [8, 10, 1.0], 'lean': 0.3}
            count = row.get('group', 1)
            for k in range(len(P)):
                lead = pick(row['mix'], stable_unit('palm', n, k // row.get('run', 4)))
                toward = np.array([D[k, 1], -D[k, 0]]) * (-1 if row.get('face') == 'right' else 1)
                for j in range(count):
                    c = P[k] + (self.rng.random(2) - .5) * row.get('jitter', 0.6)
                    if j:
                        a = 2 * math.pi * j / (count - 1) + k
                        c = c + row.get('radius', 4.0) * np.array([math.cos(a), math.sin(a)])
                    sid = lead if self.rng.random() < .8 else pick(row['mix'], self.rng.random())
                    Q = c + near
                    ok = self.at(Q[:, 0], Q[:, 1], free) & ~pl.near_pole(Q[:, 0], Q[:, 1])
                    for q in Q[ok][:24:3]:
                        soft = bool(self.at(q[0], q[1], self.ftree))
                        if not self.tree(i, st, {sid: 1}, q[0], q[1], toward, row.get('gap', 3.2), form=self.palm_form(sid, row), pit=not soft):
                            continue
                        self.log[i]['palmRows'] += 1
                        for u in range(row.get('under', 0)):  # planting around the foot of the trunk
                            a = 2 * math.pi * u / row['under'] + k
                            px, pz = q[0] + .9 * math.cos(a), q[1] + .9 * math.sin(a)
                            if self.at(px, pz, free):
                                pl.pits.add(len(pl.rows))
                                pl.emit(row.get('underSpecies', 'fern-clump'), float(px), float(pz), None, 1.1 + .3 * self.rng.random(), 1.1, 0, 1, SRC_SHRUB, 4.0)
                                self.log[i]['under'] += 1
                        break

    def restyle(self, x, z, sid, scale, spread, hero):
        row = self.palm_row_at(x, z)
        if row and not hero:
            sid = pick(row['mix'], stable_unit('svp', int(x // 20), int(z // 20)))
            return (sid, *self._size(sid, self.palm_form(sid, row), {}), row.get('crownClearance', 0.3))
        if not self.inside(x, z)[0]:
            return None
        i = int(self.at(x, z, self.zone))
        st = self.side(i, x, z)
        if hero and not st.get('restyleHeroes'):
            return None
        sid = pick(st['mix'], stable_unit('sv', st['id'], int(x // 30), int(z // 30)))
        if st.get('vary'):
            sid = self._varied(st['mix'], stable_unit('svv', round(x), round(z)) < 0.3)
        return (sid, *self._size(sid, st['form'], st), st.get('crownClearance', self.cfg['crownClearance']))

    def _varied(self, mix, second):
        """The lead species, or the runner-up."""
        order = sorted(mix, key=mix.get, reverse=True)
        return order[1] if second and len(order) > 1 else order[0]

    def side(self, i, x, z):
        """Stretch settings with the override for the side of the axis that (x, z) lies on."""
        st = self.stretches[i]
        if 'left' not in st and 'right' not in st:
            return st
        if i not in self.kd:
            P, D, _, _ = resample(st['axis'], 2.0, 0.0)
            self.kd[i] = (cKDTree(P), P, D, {s: {**st, **st.get(s, {})} for s in ('left', 'right')})
        kd, P, D, sides = self.kd[i]
        k = kd.query((x, z))[1]
        return sides['left' if D[k, 1] * (x - P[k, 0]) - D[k, 0] * (z - P[k, 1]) > 0 else 'right']

    def _size(self, sid, form, st):
        s = self.cat[sid]
        lo, hi, sp = st.get('forms', {}).get(sid, form)
        h = lo + (hi - lo) * self.rng.random()
        sc = min(max(h / s.height, 0.55), 1.45)
        sp = sp * (0.93 + 0.14 * self.rng.random())
        return sc, min(sp, 1.12) if s.kind == 'palm' else min(sp, 1.32)

    # ------------------------------------------------------------ helpers
    def tree(self, i, st, mix, x, z, toward, floor, form=None, pit=False, lean=None):
        sid = pick(mix, self.rng.random())
        pl = self.pl
        if st.get('vary') and mix is st['mix']:
            sid = self._varied(mix, self.since >= 3 or (self.since == 2 and self.rng.random() < .4))
        if self.planted_palms and self.palm_row_at(x, z):
            return False
        med = bool(self.at(x, z, self.median))
        sc, sp = self._size(sid, form or st['form'], st)
        dw = min(float(self.at(x, z, self.dist['building'])), float(self.at(x, z, self.dist['landmark'])))
        cc = st.get('crownClearance', self.cfg['crownClearance'])
        f = pl.fit(sid, sc, sp, dw, allow_swap=False, floor_spread=st.get('minSpread', 0.8), cc=cc)
        if not f:
            alt = st.get('tight')
            if not alt:
                return False
            sid = pick(alt, self.rng.random()); sc, sp = self._size(sid, st.get('tightForm', self.cfg['tightForm']), st)
            f = pl.fit(sid, sc, sp, dw, allow_swap=False, floor_spread=0.7, cc=cc)
            if not f:
                return False
        sid, sc, sp = f
        dia = self.cat[sid].crown * sc * sp
        if self.at(x, z, self.drace) <= self.cfg['raceClear'] or not pl.occ.free(x, z, dia, st.get('pack', 0.3), floor):
            return False
        pl.occ.add(x, z, dia, 3)
        if st.get('vary') and mix is st['mix']:
            self.since = 0 if sid == self._varied(mix, True) else self.since + 1
        flags = (FLAG_MEDIAN if med else 0) | (FLAG_HERO if st.get('hero') and self.cat[sid].crown * sc > 18 else 0)
        pl.emit(sid, float(x), float(z), None, sc, sp, flags, 0, SRC_CORRIDOR, 5.0)
        if pit or self.at(x, z, self.reclaim):
            pl.pits.add(len(pl.rows) - 1); self.log[i]['pits'] += pit
        pl.lean(sid, x, z, toward, st.get('lean', 0.75) if lean is None else lean)
        self.log[i]['trees'] += 1; self.log[i]['sp:' + sid] += 1
        return True

    def bed(self, i, sid, x, z, d, toward, scale=1.0, rank=0, variant=None):
        """One understory element. `sid` may name a shrub mix."""
        pl = self.pl
        flags = FLAG_MEDIAN if self.at(x, z, self.median) else 0
        if sid in self.cfg['beds']:
            spec = self.cfg['beds'][sid]
            n = spec.get('n', 2)
            placed = 0
            lead = pick(spec['mix'], stable_unit('b', i, sid, int(x // 14), int(z // 14)))
            for k in range(n):
                o = ((k + .5) / n - .5) * 3.0 + (self.rng.random() - .5) * .5
                px, pz = x + d[0] * o, z + d[1] * o
                j = (self.rng.random() - .5) * .4
                px += toward[0] * j; pz += toward[1] * j
                if not self.at(px, pz, self.fshrub) or not self.inside(px, pz)[0]:
                    continue
                s = lead if spec.get('pure') or self.rng.random() < .7 else pick(spec['mix'], self.rng.random())
                c = self.cat[s]
                k2 = spec.get('scale', 1.15) * (0.88 + 0.3 * self.rng.random())
                if not pl.socc.free(px, pz, c.crown * k2, 0.55, 0.7):
                    continue
                pl.socc.add(px, pz, c.crown * k2 * 0.8)
                if self.at(px, pz, self.reclaim):
                    pl.pits.add(len(pl.rows))
                pl.emit(s, float(px), float(pz), None, k2, spec.get('spread', 1.1), flags, rank, SRC_SHRUB, 4.0)
                placed += 1
            self.log[i]['under'] += placed
            return
        c = self.cat[sid]
        h = heading_facing(*toward)
        half = c.length * scale * .3
        if not self.at(x + np.array([-half, half]) * d[0], z + np.array([-half, half]) * d[1], self.fshrub).all():
            return
        if not pl.socc.free(x, z, 0, floor=0.8):
            return
        pl.socc.add(x, z, 1.3)
        if self.at(x, z, self.reclaim):
            pl.pits.add(len(pl.rows))
        pl.emit(sid, float(x), float(z), h, scale, 1.0, flags, rank, SRC_BED, 4.5)
        if sid == 'bed-layered':
            pl.variant[len(pl.rows) - 1] = self.stretches[i]['bedVariant'] if variant is None else variant
        self.log[i]['under'] += 1

    def calm_beds(self, P):
        """Give chosen stretches the calm bed-layered variants. Until the catalog has them the beds stay as they are."""
        bed = self.cat['bed-layered']
        index = {st['id']: i for i, st in enumerate(self.stretches)}
        zone = np.where(self.inside(P['x'], P['z']), self.at(P['x'], P['z'], self.zone), -1)
        for sid, swap in self.cfg.get('calmBeds', {}).items():
            for old, v in swap.items():
                if v >= bed.variants:
                    continue
                o = self.cat[old]
                I = np.flatnonzero((zone == index[sid]) & (P['sp'] == o.index) & (P['src'] == SRC_BED))
                P['scale'][I] *= o.length / bed.length
                P['sp'][I] = bed.index; P['variant'][I] = v
                self.pl.stats[f'calmBed:{v}'] += len(I)
        return P

    # ------------------------------------------------------------ passes
    def plant(self):
        self.palms()
        self.planted_palms = True
        for i, st in enumerate(self.stretches):
            self.rows(i, st)
        for i, st in enumerate(self.stretches):
            if 'road' in st:
                self.rows(i, st, race=True)  # beds that survive race clearance
        for i, st in enumerate(self.stretches):
            if st.get('grove'):
                self.grove(i, st)
        self.summary = {st['id']: dict(self.log[i]) for i, st in enumerate(self.stretches)}

    def runs(self, base, n, free, depth, limit):
        """Plantable intervals along outward rays: list per ray of (start, end) offsets."""
        offs = np.arange(0.0, depth, 0.4)
        Q = base[:, None, :] + n[:, None, :] * offs[None, :, None]
        ok = self.at(Q[..., 0], Q[..., 1], free)
        out = []
        for q in ok:
            e = np.diff(np.concatenate([[0], q.astype(np.int8), [0]]))
            a, b = np.flatnonzero(e == 1), np.flatnonzero(e == -1) - 1
            out.append([(offs[u], offs[v]) for u, v in zip(a, b)][:limit])
        return out

    def rows(self, i, st, race=False):
        step = 1.5
        P, D, S, _ = resample(st['axis'], step, 0.0)
        if len(P) < 2:
            return
        # Smooth tangents.
        D = np.stack([np.convolve(np.pad(D[:, k], 3, mode='edge'), np.ones(7) / 7, 'valid') for k in (0, 1)], 1)
        D /= np.linalg.norm(D, axis=1, keepdims=True)
        pl = self.pl
        for side, sign in (('left', 1), ('right', -1)):
            sp_ = {**st, **st.get(side, {})}
            N = np.stack([D[:, 1], -D[:, 0]], 1) * sign
            count = 2 if race else sp_['rows']
            depth = sp_.get('search', 40)
            ft, fs = self.ftree, self.fbed if race else self.fshrub
            beds = sp_['beds']
            srun = self.runs(P, N, fs, depth, count if not race else 1)
            trun = self.runs(P, N, ft, depth, count + 1)
            gap = self.cfg['bedGap']
            last = defaultdict(lambda: -1e9)
            for k in range(0, len(P), 2):
                for r, (a, b) in enumerate(srun[k]):
                    if r and a > srun[k][0][0] + sp_.get('deep', 30):
                        break
                    width = b - a
                    if width < 3.6 or len(beds) == 1:
                        slots = [((a + b) / 2 if width < 1.2 else a + 0.7, 0)]
                        if len(beds) > 1 and width >= 1.0:
                            slots = [(a + 0.1, 0), (min(b, a + 1.3), 1)]
                            if len(beds) > 2 and width >= 2.2:
                                slots.append((min(b, a + 2.6), 2))
                    else:
                        slots = [(a + 0.2 + gap * j, j) for j in range(len(beds))]
                    for o, j in slots:
                        q = P[k] + N[k] * o
                        if int(self.at(q[0], q[1], self.zone)) != i:
                            continue
                        if stable_unit('cover', i, side, int(S[k] // 30)) > sp_.get('bedCover', 1.0):
                            continue
                        sid = sp_['medianBeds'][j % len(sp_['medianBeds'])] if sp_.get('medianBeds') and self.at(q[0], q[1], self.median) else beds[j]
                        c = self.cat.get(sid)
                        if c is not None and c.length:
                            sc = 3.0 / c.length * 1.05
                        else:
                            sc = 1.0
                        self.bed(i, sid, q[0], q[1], D[k], -N[k], sc, 0 if (j == 0 and r == 0) else 1, sp_['bedVariant'])
                for r, (a, b) in enumerate([] if race else trun[k][:count]):
                    if r and a > trun[k][0][0] + sp_.get('deep', 30):
                        break
                    o = a + min((b - a) / 2, sp_.get('inset', 0.6) if r == 0 else 2.0)
                    spec = sp_ if r == 0 or 'back' not in sp_ else {**sp_, **sp_['back']}
                    spc = spec['spacing']
                    grp = spec.get('groups')
                    if grp and (S[k] + 7 * r) % (grp[0] + grp[1]) > grp[0]:
                        continue
                    if S[k] - last[r] < spc * (1.0 if spec.get('vary') or spec.get('even') else 0.8):
                        continue
                    o += spec.get('scatter', 0) * self.rng.random()
                    q = P[k] + N[k] * min(o, b) + D[k] * (self.rng.random() - .5) * (0 if spec.get('even') else min(3.0, spc * .3))
                    if not self.at(q[0], q[1], ft):
                        q = P[k] + N[k] * o
                    if int(self.at(q[0], q[1], self.zone)) != i:
                        continue
                    if pl.near_pole(q[0], q[1])[0] or self.rng.random() > spec.get('fill', 0.97):
                        continue
                    if self.tree(i, spec, spec['mix'], q[0], q[1], -N[k], spc * spec.get('gap', 0.75), lean=0.4 if r else None):
                        if spec.get('vary'):
                            last[r] = S[k] + (self.rng.random() - .5) * spc * .4
                        elif spec.get('even'):
                            last[r] = S[k] - 1.0
                        else:
                            last[r] = S[k] + (self.rng.random() - .3) * spc * .25
            # Second tree row inside a wide run.
            if sp_.get('second') and not race:
                spec = {**sp_, **sp_.get('back', {})}
                prev = -1e9
                for k in range(0, len(P), 2):
                    if not trun[k] or S[k] - prev < spec['spacing'] * 1.1:
                        continue
                    if spec.get('groups') and (S[k] + 4) % sum(spec['groups']) > spec['groups'][0]:
                        continue
                    a, b = trun[k][0]
                    if b - a < sp_['second'] + 1:
                        continue
                    q = P[k] + N[k] * (a + sp_['second'] + 2 * self.rng.random())
                    if int(self.at(q[0], q[1], self.zone)) == i and self.tree(i, spec, spec['mix'], q[0], q[1], -N[k], spec['spacing'] * .7, lean=.3):
                        prev = S[k] + ((self.rng.random() - .5) * spec['spacing'] * .4 if spec.get('vary') else 0)
            if sp_.get('accent') and not race:  # clump palms rising out of the back of the beds
                for k in range(3, len(P), 8):
                    for a, b in trun[k][:1]:
                        q = P[k] + N[k] * min(b, a + 1.5 + 2 * self.rng.random())
                        if int(self.at(q[0], q[1], self.zone)) == i:
                            sid = pick(sp_['accent'], self.rng.random())
                            h = self.cat[sid].height
                            self.tree(i, {**sp_, 'forms': {}}, {sid: 1}, q[0], q[1], -N[k], 3.5, form=[h * .9, h * 1.25, 1.1])
            if sp_.get('pits') and not race:
                self.pitrow(i, sp_, P, N, S, trun, sp_['pits'])

    def pitrow(self, i, st, P, N, S, trun, pit):
        """Tree pits in paving, close to the kerb (or `at` metres from the axis), only where no soft ground is near."""
        spc = pit.get('spacing', st['spacing'])
        prev = -1e9
        for k in range(0, len(P), 2):
            if S[k] - prev < spc:
                continue
            if trun[k] and trun[k][0][0] < pit.get('unless', 22):
                continue
            offs = np.arange(pit.get('from', 0), pit.get('to', 26), 0.4)
            Q = P[k] + N[k] * offs[:, None]
            onroad = self.at(Q[:, 0], Q[:, 1], self.dist['road']) == 0
            ok = self.at(Q[:, 0], Q[:, 1], self.fsqueeze if pit.get('squeeze') else self.fpit)
            if pit.get('kerb', True):
                road = np.flatnonzero(onroad[: int(pit.get('cross', 14) / .4)])
                if not len(road):
                    continue
                j = road[-1]
                while j + 1 < len(offs) and onroad[j + 1]:
                    j += 1
                cand = [u for u in range(j, min(len(offs), j + 12)) if ok[u] and self.at(Q[u, 0], Q[u, 1], self.dist['road'])>= pit.get('setback', 1.5)]
            else:
                cand = list(np.flatnonzero(ok))
            if not cand:
                continue
            q = Q[cand[0]]
            if self.pl.near_pole(q[0], q[1])[0]:
                continue
            if self.tree(i, st, pit.get('mix', st['mix']), q[0], q[1], -N[k], spc * .7, form=pit.get('form'), pit=True):
                prev = S[k]

    def grove(self, i, st):
        """Loose groups inside the zone behind the rows."""
        G = st['grove']
        r, c = np.nonzero((self.zone[::4, ::4] == i) & self.ftree[::4, ::4])
        base = st
        if not len(r):
            return
        X = self.g.x0 + (c * 4 + .5) * .5 + self.rng.random(len(c)) * 1.5
        Z = self.g.z0 + (r * 4 + .5) * .5 + self.rng.random(len(c)) * 1.5
        ev = self.M.cgrid.at(self.M.cover_wide, X, Z)
        for k in np.argsort(-(ev + self.rng.random(len(c)) * .4)):
            x, z = X[k], Z[k]
            if not self.at(x, z, self.ftree):
                continue
            cell = (int(x // 28), int(z // 28))
            u = stable_unit('grove', i, *cell)
            if u > G.get('fill', .7) * (0.7 + ev[k]):
                continue
            G = base['grove']
            st = self.side(i, x, z)
            G = st['grove']
            if not G:
                G = base['grove']; continue
            spc = G.get('spacing', 10)
            mix = G.get('mix', st.get('back', {}).get('mix', st['mix']))
            if self.rng.random() < .6:
                mix = {pick(mix, stable_unit('gm', i, *cell)): 1}
            if self.at(x, z, self.dist['road']) < G.get('fromRoad', 0):
                continue
            gs = {**st, 'forms': G['forms']} if 'forms' in G else st
            if self.tree(i, gs, mix, x, z, None, spc * (0.8 + .4 * self.rng.random()), form=G.get('form'), lean=.3) and G.get('shrubs'):
                a0 = self.rng.random() * 6.28
                for j in range(2):
                    a = a0 + j * 2
                    self.bed(i, G['shrubs'], x + 2.6 * math.cos(a), z + 2.6 * math.sin(a), (math.sin(a), -math.cos(a)), (math.cos(a), math.sin(a)), rank=1)
