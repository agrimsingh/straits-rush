"""Hand corrections (overrides.json), applied in order to the finished placement so they survive rebakes."""
import math

import numpy as np
import shapely
from shapely.geometry import LineString, Point, Polygon

from common import FLAG_HERO, FLAG_MEDIAN, FLAG_SURVEYED, heading_along, heading_facing, inside, pick, stable_hash, stable_unit
from edits import shaped
from masks import poly
from planting import SRC_BED, SRC_CORRIDOR, SRC_SHRUB, Hash, resample

RING = np.array([(0, 0)] + [(r * math.cos(a), r * math.sin(a)) for r in np.arange(0.5, 8.01, 0.5) for a in np.linspace(0, 2 * math.pi, 16, endpoint=False)])
RING_R = np.hypot(RING[:, 0], RING[:, 1])


def zone(e, M):
    """World-space shape of an override: poly, circle [x, z, r], band {line, reach} or a named lawn."""
    if 'poly' in e:
        g = Polygon(e['poly'])
    elif 'circle' in e:
        g = Point(e['circle'][:2]).buffer(e['circle'][2])
    elif 'line' in e:
        g = LineString(e['line']).buffer(e['reach'], cap_style='flat')
    elif 'lawn' in e:
        g = shapely.union_all([q for k, q, it in M.green if k == 'lawn' and it.get('name') == e['lawn']])
    else:
        raise ValueError(f"override {e['id']} has no zone")
    return g.buffer(e['inset'] * -1) if e.get('inset') else g


class Overrides:
    def __init__(self, pl, P):
        self.pl, self.M, self.P = pl, pl.M, {k: np.array(v) for k, v in P.items()}
        self.spec = list(pl.cat.values())
        self.keep = np.ones(len(P['x']), bool)
        self.added = []
        L = self.live = pl.city.live
        self.stands = shapely.union_all([poly({'footprint': s['footprint']}) for s in L.track['stands'] if s.get('footprint')]) if L else Polygon()

    def select(self, e):
        P = self.P
        g = zone(e, self.M)
        x0, z0, x1, z1 = g.bounds if not g.is_empty else (0, 0, 0, 0)
        I = np.flatnonzero(self.keep & (P['x'] >= x0) & (P['x'] <= x1) & (P['z'] >= z0) & (P['z'] <= z1))
        I = I[shapely.contains_xy(g, P['x'][I], P['z'][I])] if len(I) else I
        what = e.get('what', 'trees')
        out = []
        for i in I:
            s = self.spec[P['sp'][i]]
            if (what == 'trees' and not s.is_tree) or (what == 'canopy' and s.family != 'canopy') or (what == 'under' and s.is_tree):
                continue
            if 'only' in e and s.id not in e['only']:
                continue
            if e.get('keepSurveyed') and P['flags'][i] & FLAG_SURVEYED:
                continue
            if e.get('keepHeroes') and P['flags'][i] & (FLAG_HERO | FLAG_SURVEYED) == (FLAG_HERO | FLAG_SURVEYED):
                continue
            out.append(i)
        return np.array(out, int)

    def free(self, X, Z, pit=False, edge=0):
        M = self.M
        ok = (M.blocked(X, Z, 'tree', 0.1, ignore=('path', 'plaza') if pit else ()) < 0) & ~M.in_lawn(X, Z, -edge if edge else 1.5) & ~self.pl.near_pole(X, Z)
        L = self.live
        if L:
            c = np.clip(((X - L.rect[0]) / L.track['step']).astype(int), 1, L.race.shape[1] - 2)
            r = np.clip(((Z - L.rect[1]) / L.track['step']).astype(int), 1, L.race.shape[0] - 2)
            for dr in (-1, 0, 1):
                for dc in (-1, 0, 1):
                    ok &= L.race[r + dr, c + dc] == 0
            ok &= L.is_(['sidewalk', 'path', 'plaza', 'open', 'grass', 'verge'], X, Z) if pit else L.at(X, Z, L.soft)
            if not self.stands.is_empty:
                ok &= shapely.distance(self.stands, shapely.points(X, Z)) > 3
        return ok

    def snap(self, x, z, reach, pit=False, edge=0):
        Q = RING[RING_R <= reach] + (x, z)
        ok = np.flatnonzero(self.free(Q[:, 0], Q[:, 1], pit, edge))
        return Q[ok[0]] if len(ok) else None

    def size(self, e, s, x, z, h, w):
        """Height and crown for one tree, varied per position and held off facades, shelters and courts."""
        u = stable_unit('ov', e['id'], round(x), round(z)); v = stable_unit('ow', e['id'], round(x), round(z))
        if 'h' in e:
            h = e['h'][0] + (e['h'][1] - e['h'][0]) * u
        if 'w' in e:
            w = e['w'][0] + (e['w'][1] - e['w'][0]) * (0.5 * u + 0.5 * v)
        elif 'h' in e:
            w = s.crown * h / s.height
        h, w = h * e.get('scale', 1.0), w * e.get('scale', 1.0) * e.get('spread', 1.0)
        ex = self.pl.R['exclusions']
        lim = min(self.pl.wall_dist([x], [z])[0] / e.get('crownClearance', ex['crownClearance']),
                  self.M.exit_dist([x], [z])[0] / ex['exitCrown'], self.M.court_dist([x], [z])[0] / ex['courtCrown']) * 2
        return shaped(s, h, max(min(w, lim), 1.0))

    def species(self, e, s, x, z):
        if 'mix' in e and (s is None or s.id not in e['mix'] or e.get('remix')):
            return self.pl.cat[pick(e['mix'], stable_unit('om', e['id'], round(x), round(z)))]
        return s

    def variant(self, s, x, z):
        n = max(s.variants - 1, 1) if s.id in self.pl.R['leaners'] else s.variants
        return stable_hash('ovv', round(x), round(z)) % n

    def remove(self, e):
        I = self.select(e)
        if 'gap' in e:  # thin to a minimum spacing, surveyed trees first
            held, gone = Hash(20.0), []
            for i in sorted(I, key=lambda i: (not self.P['flags'][i] & FLAG_SURVEYED, stable_hash(round(self.P['x'][i]), round(self.P['z'][i])))):
                if held.free(self.P['x'][i], self.P['z'][i], 0, floor=e['gap']):
                    held.add(self.P['x'][i], self.P['z'][i], 0)
                else:
                    gone.append(i)
            I = np.array(gone, int)
        self.keep[I] = False
        return len(I)

    def resize(self, e):
        P = self.P; I = self.select(e)
        for i in I:
            old = self.spec[P['sp'][i]]; x, z = P['x'][i], P['z'][i]
            if e.get('each') and old.length:  # a row of loose shrubs takes the segment's place
                self.keep[i] = False
                n, L = e['each'], old.length * P['scale'][i] * P['spread'][i]
                dx, dz = math.cos(P['heading'][i]), -math.sin(P['heading'][i])
                for k in range(n):
                    t = ((k + .5) / n - .5) * L; px, pz = float(x + dx * t), float(z + dz * t)
                    s = self.species(e, None, px, pz); lo, hi = e['h']
                    sc = min(max((lo + (hi - lo) * stable_unit('ov', e['id'], round(px, 1), round(pz, 1))) / s.height, 0.4), 1.9)
                    vs = e.get('variants', list(range(s.variants)))
                    self.added.append(dict(sp=s.index, x=px, z=pz, y=float(P['y'][i]), heading=stable_unit('oh', px, pz) * 6.28, scale=sc,
                                           spread=min(max(e.get('w', L / n) / (s.crown * sc), 0.6), 1.6), flags=int(P['flags'][i]) & ~FLAG_HERO,
                                           rank=int(P['rank'][i]), src=SRC_SHRUB, variant=vs[stable_hash('ovw', round(px, 1), round(pz, 1)) % len(vs)] % s.variants,
                                           pit=bool(P['pit'][i]), seed=stable_hash('os', px, pz) % 64))
                continue
            s = self.species(e, old, x, z)
            h = old.height * P['scale'][i]; w = old.crown * P['scale'][i] * P['spread'][i]
            if s.is_tree:
                P['scale'][i], P['spread'][i] = self.size(e, s, x, z, h, w)
            else:  # understory keeps its footprint, so runs stay joined
                lo, hi = e.get('h', [h, h])
                h = (lo + (hi - lo) * stable_unit('ov', e['id'], round(x), round(z))) * e.get('scale', 1.0)
                sc = min(max(h / s.height, 0.4), 1.9)
                P['scale'][i], P['spread'][i] = sc, min(max(w * e.get('spread', 1.0) / (s.crown * sc), 0.6), 1.6)
            if s is not old:
                P['sp'][i] = s.index; P['variant'][i] = self.variant(s, x, z)
            if 'variants' in e:
                vs = e['variants']; P['variant'][i] = vs[stable_hash('ovw', round(x), round(z)) % len(vs)] % s.variants
            P['flags'][i] &= ~FLAG_HERO
        return len(I)

    def move(self, e):
        P = self.P; n = 0
        for i in self.select(e):
            q = self.snap(*(e['to'] if 'to' in e else (P['x'][i] + e['by'][0], P['z'][i] + e['by'][1])), e.get('snap', 3.0))
            if q is None:
                self.keep[i] = False
                continue
            s = self.spec[P['sp'][i]]
            P['x'][i], P['z'][i] = q; P['y'][i] = self.pl.city.ground_y([q[0]], [q[1]])[0]; P['pit'][i] = False
            P['flags'][i] &= ~FLAG_MEDIAN
            if s.is_tree:
                P['scale'][i], P['spread'][i] = self.size(e, s, q[0], q[1], s.height * P['scale'][i], s.crown * P['scale'][i] * P['spread'][i])
            n += 1
        return n

    def add(self, e):
        edge = e.get('lawnEdge', 0)
        if 'points' in e:
            pts = np.array(e['points'], float)
        elif 'fill' in e:  # scatter over the free ground of a polygon
            g = Polygon(e['fill']); x0, z0, x1, z1 = g.bounds
            rng = np.random.default_rng(stable_hash('fill', e['id']))
            pts = rng.uniform((x0, z0), (x1, z1), (int(g.area / 4) + 1, 2))
            pts = pts[shapely.contains_xy(g, pts[:, 0], pts[:, 1])]
            pts = pts[self.free(pts[:, 0], pts[:, 1], e.get('pit', False), edge)]
        else:
            pts = resample(e['along'], e.get('spacing', 10), 0.0)[0]
        P = self.P; n = 0
        t = np.flatnonzero(self.keep & np.array([s.is_tree for s in self.spec])[P['sp']])
        mine = Hash(20.0)
        for x, z in pts:
            if 'fill' in e and not mine.free(x, z, 0, floor=e.get('spacing', 10)):
                continue
            q = (x, z) if 'fill' in e or e.get('fixed') else self.snap(x, z, e.get('snap', 3.0), e.get('pit', False), edge)
            if q is None or not inside(q[0], q[1], self.pl.area):
                continue
            x, z = float(q[0]), float(q[1])
            near = np.hypot(P['x'][t] - x, P['z'][t] - z)
            if e.get('replace'):  # generated neighbours make way
                gone = (near < e.get('gap', 4.0)) & ((P['flags'][t] & FLAG_SURVEYED) == 0)
                self.keep[t[gone]] = False
                t, near = t[~gone], near[~gone]
            if len(near) and near.min() < e.get('gap', 4.0):
                continue
            s = self.species(e, None, x, z)
            sc, sp = self.size(e, s, x, z, s.height, s.crown)
            if 'fill' in e:
                if s.crown * sc * sp < e.get('wMin', 0):
                    continue
                mine.add(x, z, 0)
            med = bool(self.live and self.live.is_(['median'], x, z))
            head, var = stable_unit('oh', x, z) * 6.28, self.variant(s, x, z)
            if 'face' in e:  # lean the crown that way
                head = heading_facing(*e['face'])
                if s.id in self.pl.R['leaners']:
                    var = s.variants - 1
            if 'variants' in e:
                vs = e['variants']; var = vs[stable_hash('ovw', round(x), round(z)) % len(vs)] % s.variants
            self.added.append(dict(sp=s.index, x=x, z=z, y=float(self.pl.city.ground_y([x], [z])[0]), heading=head,
                                   scale=sc, spread=sp, flags=FLAG_MEDIAN if med else 0, rank=0, src=SRC_CORRIDOR,
                                   variant=var, pit=bool(e.get('pit')), seed=stable_hash('os', x, z) % 64))
            n += 1
        return n

    def plant(self, e):
        """Understory along a line or at points: joined hedge or bed segments, or varied shrubs."""
        rng = np.random.default_rng(stable_hash('plant', e['id']))
        first = self.pl.cat[next(iter(e['mix']))]
        lo, hi = e.get('h', [first.height, first.height])
        pit = bool(e.get('pit'))
        if 'along' in e:
            g = LineString(e['along'])
            step = e.get('spacing', first.length * (lo + hi) / 2 / first.height if first.length else 1.2)
            n = max(1, round(g.length / step)); step = g.length / n
            ts = [(i + .5) * step for i in range(n)]
            pts = [g.interpolate(t).coords[0] for t in ts]
            dirs = [np.subtract(g.interpolate(t + .3).coords[0], g.interpolate(t - .3).coords[0]) for t in ts]
        else:
            pts, dirs, step = e['points'], [None] * len(e['points']), 0
        X, Z = np.array(pts, float).T
        ok = self.M.blocked(X, Z, 'shrub', 0.0, ignore=('path', 'plaza') if pit else ()) < 0
        L = self.live
        if L:
            c = np.clip(((X - L.rect[0]) / L.track['step']).astype(int), 0, L.race.shape[1] - 1)
            r = np.clip(((Z - L.rect[1]) / L.track['step']).astype(int), 0, L.race.shape[0] - 1)
            ok &= L.race[r, c] == 0
            ok &= L.is_(['sidewalk', 'path', 'plaza', 'open', 'grass', 'verge', 'median'], X, Z) if pit else L.at(X, Z, L.soft)
        Y = self.pl.city.ground_y(X, Z)
        run_var = e.get('variant', int(rng.integers(first.variants)))
        last, n = None, 0
        for i in np.flatnonzero(ok):
            x, z = float(X[i]), float(Z[i])
            s = self.pl.cat[pick(e['mix'], rng.random())]
            sc = min(max((lo + (hi - lo) * rng.random()) / s.height, 0.45), 1.9)
            if s.length and dirs[i] is not None:
                head, var = heading_along(*dirs[i]), run_var % s.variants
                sp = min(max(step * 1.05 / (s.length * sc), 0.7), 1.4)
            else:
                head = rng.random() * 2 * math.pi
                pool = e.get('variants', list(range(s.variants)))
                free = [v for v in pool if (s.id, v) != last] or pool[:1]
                var = free[int(rng.integers(len(free)))]; last = (s.id, var)
                sp = min(max(e['w'] / (s.crown * sc), 0.6), 1.4) if 'w' in e else 0.9 + 0.25 * rng.random()
            self.added.append(dict(sp=s.index, x=x, z=z, y=float(Y[i]), heading=head, scale=sc, spread=sp, flags=0, rank=0,
                                   src=SRC_BED if s.length else SRC_SHRUB, variant=var, pit=pit, seed=int(rng.integers(64))))
            n += 1
        return n

    def result(self):
        out = {k: v[self.keep] for k, v in self.P.items()}
        if self.added:
            out = {k: np.concatenate([v, np.array([a[k] for a in self.added], v.dtype)]) for k, v in out.items()}
        return out


def apply_overrides(pl, P, cfg, late=False):
    """Apply the corrections in order. Those marked late wait until the verge fill is done, and those
    marked late "canopy" until the canopy pass is done."""
    stage = lambda e: 'canopy' if e.get('late') == 'canopy' else bool(e.get('late'))
    todo = [e for e in cfg.get('zones', []) if stage(e) == late]
    if not todo:
        return P
    o = Overrides(pl, P)
    ops = {'remove': o.remove, 'move': o.move, 'resize': o.resize, 'add': o.add, 'plant': o.plant}
    for e in todo:
        pl.stats[f"override:{e['id']}"] = ops[e['op']](e)
    return o.result()
