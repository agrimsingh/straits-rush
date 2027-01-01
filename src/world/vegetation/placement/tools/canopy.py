"""Shared canopy pass (canopy.json): fits crown width, height and spacing to the measured canopy.

Runs over the finished placement on the stretches listed in canopy.json, which are the parts of the race
routes where measured canopy fills most of the chase view (`python3 tools/canopy.py` ranks them).
On each stretch:
  - species come from named surveyed trees, published accounts or photos of the street;
  - height follows the measured canopy height around the height seen on the street;
  - new trees close uncovered measured canopy at a spacing set by crown width and the street's spacing;
  - a corridor with `form` keeps one crown shape (width / height); elsewhere crowns grow to the measured
    extent and, where the canopy between two neighbours is continuous, far enough to overlap;
  - new trees stand only within `seen` metres of a route edge, where the chase camera sees them;
  - a side with `span` is a recorded row, filled at its recorded spacing once its grown model has landed.
Gaps that remain between such neighbours are written as joins (canopy-joins.json) for canopy-mass pieces.
Stretches owned by lookdev, hand corrections, hand layouts and heritage trees are left alone.
"""
import json
import math
import os
import sys
from collections import Counter, defaultdict

import cv2
import numpy as np
from scipy.spatial import cKDTree
from shapely.geometry import LineString, Point, Polygon

from adapters import read_bands
from common import FLAG_HERO, FLAG_MEDIAN, FLAG_SURVEYED, HOME, heading_along, heading_facing, pick, stable_hash, stable_unit
from edits import frame
from masks import GREEN_KINDS, Grid, poly
from overrides import apply_overrides, zone
from planting import SRC_BED, SRC_CORRIDOR, SRC_SHRUB, Hash, resample
from verges import VERGES, Verges, _hits, _index, race_bands

CANOPY = os.path.join(HOME, 'canopy.json')
MODELS = os.path.join(HOME, '..', 'species')
JOINS = 'canopy-joins.json'
JOIN_FIELDS = ['x', 'y', 'z', 'heading', 'length', 'width', 'depth', 'top', 'species', 'kind', 'seed', 'ax', 'az', 'bx', 'bz']
JOIN_KINDS = ['bridge', 'fill']
RAYS = np.array([(math.cos(a), math.sin(a)) for a in np.linspace(0, 2 * math.pi, 12, endpoint=False)])
REACH = np.arange(1.0, 15.0, 1.0)
ALONG = np.linspace(0.2, 0.8, 7)


def grown(cfg, cat):
    """Species from `grown` whose models have landed: the id is in the catalog and its folder in species/."""
    return {k: g for k, g in cfg.get('grown', {}).items() if k in cat and os.path.isdir(os.path.join(MODELS, g['dir']))}


def owned_areas(cfg, guides=None):
    """Areas left to lookdev integrators by id: the copy in canopy.json plus the live guide when present."""
    own = {o['id']: o for o in cfg.get('owned', [])}
    f = os.path.join(guides or '', 'stretches.json')
    if guides and os.path.exists(f):
        own.update({o['id']: o for o in json.load(open(f))})
    return {k: LineString(o['line']).buffer(o.get('halfWidth', 60)) for k, o in own.items()}


def rank_stretches(tracks, cover, height, owned=(), length=150, far=100):
    """How much of the forward chase view measured canopy fills on each `length` metres of route.
    cover(X, Z) and height(X, Z) sample the measured canopy. Highest score first."""
    own = _index(owned)
    ang = np.radians(np.linspace(-45, 45, 31)); dist = np.arange(8, far, 4.0)
    out = []
    for t in tracks:
        p = t['paths'][0]; W = np.array(p['rows'], float)
        for s0 in range(0, int(W[-1, 0]) - 60, length):
            I = np.flatnonzero((W[:, 0] >= s0) & (W[:, 0] < s0 + length))
            if len(I) < 10:
                continue
            kind = Counter(p['tags'][i].split('|')[0] for i in I).most_common(1)[0][0]
            sc = []
            for i in I[::max(1, len(I) // 10)]:
                j = min(i + 5, len(W) - 1); d = W[j, [1, 3]] - W[i, [1, 3]]; d = d / (np.hypot(*d) + 1e-9)
                V = np.cos(ang)[:, None] * d + np.sin(ang)[:, None] * np.array([-d[1], d[0]])
                S = W[i, [1, 3]] + V[:, None] * dist[None, :, None]
                ext = np.minimum(np.arctan(height(S[..., 0], S[..., 1]) * 1.3 / dist), 0.5) * cover(S[..., 0], S[..., 1])
                sc.append(np.minimum(ext.sum(1) * 0.35, 1).mean())
            out.append(dict(track=t['id'], s0=s0, s1=s0 + length, kind=kind, score=round(float(np.mean(sc)), 3),
                            owned=round(float(_hits(own, W[I, 1], W[I, 3]).mean()), 2)))
    return sorted(out, key=lambda e: -e['score'])


class Patch:
    """Measured canopy around one stretch, on the 2 m canopy grid."""

    def __init__(self, M, bounds, cfg):
        c = M.cgrid
        r0, c0 = c.idx(bounds[0], bounds[1]); r1, c1 = c.idx(bounds[2], bounds[3])
        self.g = Grid((c.x0 + c0 * c.step, c.z0 + r0 * c.step, c.x0 + (c1 + 1) * c.step, c.z0 + (r1 + 1) * c.step), c.step)
        win = (slice(r0, r0 + self.g.h), slice(c0, c0 + self.g.w))
        self.raw = M.measured[win].astype(np.float32)
        self.cover = cv2.GaussianBlur(self.raw, (0, 0), cfg['smooth'] / c.step)
        chm = M.canopy[win].astype(np.float32)
        # Cover-weighted local mean height, so trunks at a crown's edge read the crown's height.
        w = (chm > 0).astype(np.float32); s = cfg['heightSmooth'] / c.step
        self.chm = cv2.GaussianBlur(chm, (0, 0), s) / np.maximum(cv2.GaussianBlur(w, (0, 0), s), 0.05)
        self.chm[cv2.GaussianBlur(w, (0, 0), s) < 0.05] = 0
        xs, zs = self.g.centers()
        self.X, self.Z = np.meshgrid(xs, zs)
        self.wall = M.grid.at(M.bmask, self.X, self.Z) > 0
        self.around = cv2.GaussianBlur(self.raw, (0, 0), cfg['rowSmooth'] / c.step)

    def at(self, x, z):
        return self.g.at(self.cover, x, z)

    def between(self, a, b):
        """(mean, least) cover along the line from a to b, and whether a building stands across it."""
        q = np.asarray(a) + (np.asarray(b) - np.asarray(a)) * ALONG[:, None]
        v = self.at(q[:, 0], q[:, 1])
        return float(v.mean()), float(v.min()), bool(self.g.at(self.wall, q[:, 0], q[:, 1]).any())

    def extent(self, x, z, lo):
        """Width of the measured canopy around a trunk. The upper half of the rays counts, because trunks
        often stand at the edge of a strip of canopy."""
        q = np.array([x, z]) + RAYS[:, None] * REACH[None, :, None]
        on = self.at(q[..., 0], q[..., 1]) >= lo
        # A one-metre hole doesn't end the ray.
        on[:, 1:-1] |= on[:, 2:] & on[:, :-2]
        run = np.where(on.all(1), len(REACH), np.argmin(on, 1)).astype(float)
        return 2 * float(np.percentile(run, 60))

    def stamp(self, trees):
        im = np.zeros(self.X.shape, bool)
        for t in trees:
            im |= (self.X - t['x']) ** 2 + (self.Z - t['z']) ** 2 < (t['w'] / 2) ** 2
        return im


class RaceCues:
    """Ground that new planting leaves free so the race stays readable: spectators and marshals, the start
    and finish, and the outside of corners, where the chevron boards stand."""

    def __init__(self, tracks, cfg):
        self.cfg = cfg
        crowd, gates, corners = [], [], []
        for t in tracks:
            crowd += [poly({'footprint': s['footprint']}) for s in t.get('stands', []) if s.get('footprint')]
            p = (t.get('paths') or [None])[0]
            if not p or len(p['rows']) < 8:
                continue
            W = np.array(p['rows'], float); C = W[:, [1, 3]]; n = len(C); closed = p.get('closed')
            k = lambda i: i % n if closed else min(max(i, 0), n - 1)
            for i in range(n):
                a, b = C[k(i - 3)], C[k(i + 3)]
                d0, d1 = C[i] - a, b - C[i]
                l0, l1 = np.hypot(*d0), np.hypot(*d1)
                if l0 < 1 or l1 < 1:
                    continue
                d = (b - a) / np.hypot(*(b - a)); left = np.array([d[1], -d[0]])
                hw = (W[i, 4], W[i, 5])
                quad = lambda lo, hi: Polygon([C[i] - d * 3 + left * lo, C[i] + d * 3 + left * lo, C[i] + d * 3 + left * hi, C[i] - d * 3 + left * hi])
                ends = [0.0] + [s for name, s in (p.get('anchors') or {}).items() if name in ('start', 'grid', 'finish')]
                if not closed:
                    ends.append(W[-1, 0])
                gap = min(min(abs(W[i, 0] - s), p['length'] - abs(W[i, 0] - s)) if closed else abs(W[i, 0] - s) for s in ends)
                if gap <= cfg['gate']:
                    gates.append(quad(-hw[1] - cfg['gateSide'], hw[0] + cfg['gateSide']))
                turn = math.atan2(d0[0] * d1[1] - d0[1] * d1[0], d0 @ d1)  # > 0 turns right
                if abs(turn) / ((l0 + l1) / 2) > 1 / cfg['radius']:
                    corners.append(quad(hw[0], hw[0] + cfg['corner']) if turn > 0 else quad(-hw[1] - cfg['corner'], -hw[1]))
        self.crowd, self.gates, self.corners = _index(crowd), _index(gates), _index(corners)

    def hit(self, X, Z, tree, corners=True):
        out = _hits(self.crowd, X, Z, self.cfg['crowd'][0 if tree else 1]) | _hits(self.gates, X, Z)
        return out | _hits(self.corners, X, Z) if corners else out


class Canopy:
    def __init__(self, pl, cor, P, cfg, guides=None):
        self.pl, self.M, self.cat, self.cfg = pl, pl.M, pl.cat, cfg
        self.grown = grown(cfg, pl.cat)
        vcfg = json.load(open(getattr(pl, 'verges_path', None) or VERGES))
        vcfg = dict(vcfg, **cfg.get('ground', {}))
        self.v = v = Verges(pl, cor, P, vcfg)
        self.P, self.spec = v.P, v.spec
        self.areas = owned_areas(cfg, guides)
        self.own = _index(self.areas.values())
        # Hand-placed trees, hand-opened streets and verge stretches that set their own trees keep them.
        keep = []
        for e in pl.overrides.get('zones', []):
            if e['op'] in ('remove', 'plant') or e.get('late') == 'canopy' or e.get('what') == 'under' or e['id'] in cfg.get('refit', []):
                continue
            if 'points' in e:
                keep += [Point(q[:2]).buffer(e.get('snap', 4) + 1) for q in e['points']]
            elif 'along' in e:
                keep.append(LineString([q[:2] for q in e['along']]).buffer(e.get('snap', 4) + 2))
            elif 'fill' in e:
                keep.append(Polygon(e['fill']))
            else:
                keep.append(zone(e, self.M).buffer(10 if e['op'] == 'move' else 0))
        for e in (cor.cfg.get('open', []) if cor else []):
            keep.append(LineString(e['line']).buffer(e['reach']))
        self.hand_only = _index(keep)
        verged = [LineString(e['line']).buffer(cfg['vergeKeep']) for e, (_, sides) in zip(vcfg.get('streets', []), v.streets) if any(s.get('trees') for s in sides.values())]
        self.hand = self.hand_all = _index(keep + verged)
        self.hand_beds = _index([LineString([q[:2] for q in e['along']]).buffer(1.5) for e in pl.overrides.get('zones', []) if e['op'] == 'plant' and 'along' in e and e.get('late') != 'canopy'])
        named = {t['id'] for t in pl.city.trees if t['surveyed'] and (t.get('species') or t.get('common') or t.get('mapped') or t.get('height'))}
        pts = [(r[3], r[4]) for r in pl.survey_log if r[0] in named]
        self.named = cKDTree(pts) if pts else None
        self.surveyed = [t for t in pl.city.trees if t['surveyed'] and (t.get('species') or t.get('mapped'))]
        self.tracks = {t['id']: t for t in pl.routes.tracks}
        self.cues = RaceCues(pl.routes.tracks, cfg['race'])
        # Distance from the edge of the nearest route, to spend new trees where the chase camera sees them.
        pts, hw = [], []
        for t in pl.routes.tracks:
            for p in t.get('paths', []):
                W = np.array(p['rows'], float).reshape(-1, 7) if p['rows'] else np.zeros((0, 7))
                pts.append(W[:, [1, 3]]); hw.append(W[:, 4:6].mean(1))
        self.route, self.route_hw = cKDTree(np.concatenate(pts)), np.concatenate(hw)
        self.done = set()
        self.alive = np.ones(len(P['x']), bool)
        self.beds, self.bed_at = [], Hash(6.0)
        self.added, self.joins, self.report = [], [], {}
        self.joined = Hash(8.0)
        self.is_tree = np.array([s.is_tree for s in self.spec])

    # ------------------------------------------------------------ species and size
    def drawn(self, sid):
        """The model that is drawn. `drawn` lists species rebuilt since their catalog fallback was set."""
        return sid if sid in self.cfg.get('drawn', []) or sid in self.grown else self.cat[sid].fallback or sid

    def stand_in(self, name, h, skip=None):
        """Catalog id for a species. A `standIn` list gives the preferred id first and stand-ins after it,
        each an id or [id, tallest height it serves]. An id in a list counts once it has its own model."""
        q = self.cfg['standIn'].get(name.lower(), [])
        for c in [q] if isinstance(q, str) else q:
            c, top = (c, 99) if isinstance(c, str) else c
            if c in self.cat and c != skip and self.grown.get(c, {}).get('above', 0) <= h <= top and (isinstance(q, str) or self.drawn(c) == c):
                return c
        return name if name in self.cat else self.pl.smap.lookup(name, height=h)[0]

    def mix(self, s):
        """{catalog id: (weight, height)} from {botanical name or catalog id: [weight, height]}."""
        out = {}
        for name, (wt, h) in s['species'].items():
            sid = self.stand_in(name, h)
            if sid not in self.cat:
                raise ValueError(f'canopy: no catalog species for {name}')
            sid = self.drawn(sid)
            if self.cat[sid].family != 'canopy':
                continue
            if sid in self.grown:  # a model built to true size needs less of the allowance in the sizes
                s.setdefault('spare', {})[sid] = self.stand_in(name, h, sid)
                h = s.get('tall') or h * self.grown[sid]['size']
            w0, h0 = out.get(sid, (0, 0))
            out[sid] = (w0 + wt, (w0 * h0 + wt * h) / (w0 + wt))
        return out

    def add_survey(self, mix, found):
        """Named surveyed trees beside the stretch join its mix."""
        total = sum(w for w, _ in mix.values())
        for t in found:
            h = t.get('height') or t.get('est_height') or 14
            sid = t['mapped'] if t.get('mapped') in self.cat else self.stand_in(t['species'], h) if (t['species'] or '').lower() in self.cfg['standIn'] else self.pl.smap.lookup(t['species'], t.get('common'), t.get('leaf'), h)[0]
            if sid not in self.cat:
                continue
            sid = self.drawn(sid)
            if self.cat[sid].family == 'canopy':
                w0, h0 = mix.get(sid, (0, h))
                mix[sid] = (w0 + total * 0.15, h0)

    def choose(self, mix, x, z, along, side, s, want=None):
        """Species for a trunk. Runs along a street share one; gardens mix in clumps."""
        run = s.get('run', self.cfg['run'])
        if s.get('clumps'):
            key = (int((x + 9 * math.sin(z / 17)) // run), int((z + 9 * math.sin(x / 19)) // run))
        else:
            key = (side, int((along + (run / 2 if side == 'right' else 0)) // run))
        u = stable_unit('cn', s['id'], *key) if stable_unit('cm', round(x), round(z)) < s.get('group', self.cfg['group']) else stable_unit('co', round(x), round(z))
        w = {k: m[0] for k, m in mix.items()}
        if want:  # favour the species whose natural crown is nearest the width needed
            for k, (_, h) in mix.items():
                c = self.cat[k]; r = math.log(want / (c.crown * h / c.height))
                w[k] *= 0.6 + math.exp(-(r / self.cfg['fitBias']) ** 2)
        return pick(w, u)

    def shape(self, sid, h, w, lim, s={}):
        """(scale, spread) for height h and width w, with w held under lim. None when it can't fit."""
        c, C = self.cat[sid], self.cfg
        (s0, s1), (lo, hi) = (C['formScale'], C['formSpread']) if 'form' in s else (C['scale'], C['spread'])
        if sid in self.grown:
            (s0, s1), (lo, hi) = self.grown[sid]['scale'], self.grown[sid]['spread']
        sc = min(max(h / c.height, s0), s1)
        w = min(w, lim)
        sp = w / (c.crown * sc)
        if sp < lo:
            if lim < c.crown * sc * lo:
                sc = lim / (c.crown * lo)
                if sc < max(s0, 0.85 * min(h / c.height, s1)):
                    return None
            sp = lo
        return sc, min(sp, hi)

    def limit(self, X, Z, cc):
        ex = self.pl.R['exclusions']
        return np.minimum(np.minimum(self.M.exit_dist(X, Z) / ex['exitCrown'], self.M.court_dist(X, Z) / ex['courtCrown']), self.pl.wall_dist(X, Z) / cc) * 2

    def height(self, patch, base, x, z, s):
        C = self.cfg
        m = float(patch.g.at(patch.chm, x, z))
        rel = (m / self.mid) ** s.get('follow', C['follow']) if m > 0 and self.mid > 0 else 1.0
        rel = min(max(rel, C['followRange'][0]), C['followRange'][1])
        return base * rel * (1 + C['vary'] * (2 * stable_unit('ch', round(x), round(z)) - 1))

    # ------------------------------------------------------------ ground
    def seen(self, X, Z, e={}):
        """Whether a trunk here stands in the band beside a route that the chase camera sees."""
        if not len(X):
            return np.zeros(0, bool)
        d, k = self.route.query(np.stack([X, Z], 1))
        return d - self.route_hw[k] <= e.get('view', self.cfg['seen'])

    def ground(self, X, Z, bands, s):
        """(ok, pit) for new trunks."""
        v, M, c = self.v, self.M, self.v.cfg
        ok = v.tree_ok(X, Z, bands, s.get('lawnEdge', 0))
        pit = np.zeros(len(X), bool)
        if s.get('pits', True):
            I = np.flatnonzero(~ok & (self.pl.routes.race(X, Z) > c['treeClear']) & v.L.is_(['sidewalk', 'path', 'plaza', 'open'], X, Z))
            I = I[(M.dist('road', X[I], Z[I], 20) <= s.get('pitReach', self.cfg['pitReach']))]
            if len(I):
                x, z = X[I], Z[I]
                g = (M.blocked(x, z, 'tree', 0.4, ignore=('path', 'plaza')) < 0) & ~self.pl.near_pole(x, z) & ~M.in_lawn(x, z, 1.5) & (M.court_dist(x, z) >= 4)
                g &= (M.dist('road', x, z, 5) >= c['kerbClear'])
                g &= ~(_hits(v.skip, x, z) | _hits(bands, x, z, 0.8) | _hits(v.cuts, x, z, 0.5) | _hits(v.crowd, x, z, c['crowdClear']) | _hits(v.rails, x, z, c['railClear'])
                       | _hits(v.no_tree, x, z, 0.8) | _hits(v.keep_t, x, z) | _hits(v.stands, x, z, c['standClear']))
                if v.posts is not None:
                    g &= np.isinf(v.posts.query(np.stack([x, z], 1), distance_upper_bound=c['railClear'])[0])
                if len(v.J):
                    d, k = cKDTree(v.J[:, :2]).query(np.stack([x, z], 1), k=min(3, len(v.J)))
                    corner = (d.reshape(len(x), -1) < v.J[k.reshape(len(x), -1), 2]).any(1)
                    g &= ~(corner & (M.dist('road', x, z, 20) < self.pl.R['crowns']['junction']['fromKerb']))
                pit[I[g]] = True
        free = ~(_hits(self.own, X, Z, 2) | _hits(self.hand, X, Z, 2) | self.cues.hit(X, Z, True))
        free &= ~np.isin(M.kind_at(X, Z), [GREEN_KINDS.index(k) for k in ('wetland', 'cemetery', 'golf')])
        return (ok | pit) & free, pit & free

    def row_ground(self, X, Z, bands, s):
        """(ok, pit) for trunks of a surveyed row. The row may stand in the narrow strip between race
        clearance and a facade, so the baker's spare margins shrink; what the runtime clears stays clear."""
        v, M, c, K = self.v, self.M, self.v.cfg, self.cfg['rows']
        ok, pit = np.zeros(len(X), bool), np.zeros(len(X), bool)
        I = np.flatnonzero((self.pl.routes.race(X, Z) >= K['clear']) & v.L.is_(['grass', 'verge', 'open', 'sidewalk', 'path', 'plaza'], X, Z))
        if not len(I):
            return ok, pit
        x, z = X[I], Z[I]
        g = (M.blocked(x, z, 'tree', 0.0, ignore=('path', 'plaza', 'building', 'landmark', 'road')) < 0) & (self.pl.wall_dist(x, z) >= K['wall'])
        g &= (M.dist('road', x, z, 5) >= K['kerb']) & ~self.pl.near_pole(x, z) & (M.court_dist(x, z) >= 4)
        g &= ~M.in_lawn(x, z, -s['lawnEdge'] if s.get('lawnEdge') else 1.0)
        g &= ~(_hits(v.skip, x, z) | _hits(bands, x, z, 0.8) | _hits(v.cuts, x, z, 0.5) | _hits(v.crowd, x, z, c['crowdClear']) | _hits(v.rails, x, z, 0.8)
               | _hits(v.no_tree, x, z, 0.5) | _hits(v.keep_t, x, z) | _hits(v.stands, x, z, c['standClear']))
        g &= ~(_hits(self.own, x, z, 2) | _hits(self.hand, x, z, 2) | self.cues.hit(x, z, True))
        if v.posts is not None:
            g &= np.isinf(v.posts.query(np.stack([x, z], 1), distance_upper_bound=0.8)[0])
        if len(v.J):
            d, k = cKDTree(v.J[:, :2]).query(np.stack([x, z], 1), k=min(3, len(v.J)))
            g &= ~(d.reshape(len(x), -1) < v.J[k.reshape(len(x), -1), 2] * K['junction']).any(1)
        a = self.pl.area
        g &= (x >= a[0]) & (x < a[2]) & (z >= a[1]) & (z < a[3])
        I = I[g]
        ok[I] = True
        pit[I] = ~v.L.is_(['grass', 'verge'], X[I], Z[I]) | v.paved(X[I], Z[I])
        return ok, pit

    # ------------------------------------------------------------ one stretch
    def tree(self, i):
        P, c = self.P, self.spec[self.P['sp'][i]]
        return dict(i=int(i), x=float(P['x'][i]), z=float(P['z'][i]), sid=c.id, h=c.height * P['scale'][i], w=c.crown * P['scale'][i] * P['spread'][i],
                    broad=c.family == 'canopy', fit=False)

    def linked(self, patch, a, b, s):
        mean, least, wall = patch.between((a['x'], a['z']), (b['x'], b['z']))
        return not wall and mean >= s.get('continuous', self.cfg['continuous']) and least >= self.cfg['continuousMin']

    def links(self, patch, T, s):
        """Pairs of neighbouring broadleaf trees with continuous canopy between them."""
        B = [t for t in T if t['broad']]
        if len(B) < 2:
            return B, []
        Q = np.array([(t['x'], t['z']) for t in B])
        out = []
        for a, b in sorted(cKDTree(Q).query_pairs(self.cfg['linkMax'])):
            d = float(np.hypot(*(Q[a] - Q[b])))
            # Skip pairs with a third trunk in between.
            mid = (Q[a] + Q[b]) / 2
            if (np.hypot(*(Q - mid).T) < d * 0.3).any():
                continue
            if self.linked(patch, B[a], B[b], s):
                out.append((a, b, d))
        return B, out

    def stretch(self, e):
        C, P, v = self.cfg, self.P, self.v
        self.hand = self.hand_only if e.get('overVerges') else self.hand_all
        reach = e.get('reach', C['reach'])
        line = LineString(e['line'])
        x0, z0, x1, z1 = line.buffer(reach + 25).bounds
        patch = Patch(self.M, (x0, z0, x1, z1), C)
        bands = race_bands(self.tracks.get(e['track'], {}))
        sides = {}
        for k in ('left', 'right', 'median'):
            s = {**{a: b for a, b in e.items() if a not in ('left', 'right', 'median', 'line')}, **e.get(k, {})}
            g = s.pop('grown', None)  # recorded row for a grown model
            if g and g['id'] in self.grown:
                s.update({a: b for a, b in g.items() if a not in ('id', 'spacing')}, rowGap=g['spacing'])
            s['mix'] = self.mix(s) if s.get('species') else {}
            sides[k] = s
        if 'median' not in e:
            sides['median'] = sides['right']
        log = Counter()
        for t in self.surveyed:
            if line.distance(Point(t['x'], t['z'])) <= C['surveyReach']:
                _, lf, *_ = frame(e['line'], np.array([t['x']]), np.array([t['z']]))
                s = sides['left' if lf[0] > 0 else 'right']
                if s['mix'] and 'form' not in s:
                    self.add_survey(s['mix'], [t]); log['surveyed'] += 1

        def where(X, Z):
            along, left, k, L, D, total = frame(e['line'], X, Z)
            return along, left, L[k], (along >= 0) & (along <= total) & (np.abs(left) <= reach)

        _, _, _, inside = where(patch.X.ravel(), patch.Z.ravel())
        inside = inside.reshape(patch.X.shape) & ~_hits(self.own, patch.X.ravel(), patch.Z.ravel()).reshape(patch.X.shape)
        meas = inside & (patch.raw >= 0.4)
        chm = patch.chm[meas & (patch.chm > 0)]
        self.mid = float(np.median(chm)) if len(chm) else 0.0

        I = np.flatnonzero(self.is_tree[P['sp']] & (P['x'] > x0) & (P['x'] < x1) & (P['z'] > z0) & (P['z'] < z1))
        X, Z = P['x'][I], P['z'][I]
        I = I[(v.g.at(v.L.race, X, Z) == 0) & ~_hits(v.no_tree, X, Z) & ~_hits(bands, X, Z)]
        T = [self.tree(i) for i in I] + [dict(t, fit=False) for t in self.added if x0 < t['x'] < x1 and z0 < t['z'] < z1]
        before = patch.stamp(T)
        X, Z = P['x'][I], P['z'][I]
        along, left, near, ins = where(X, Z)
        free = ins & ~_hits(self.own, X, Z) & ~_hits(self.hand, X, Z) & ~_hits(v.skip, X, Z)
        if self.named is not None and len(I):
            free &= ~(((P['flags'][I] & FLAG_SURVEYED) > 0) & (self.named.query(np.stack([X, Z], 1))[0] < 3))
        lim = self.limit(X, Z, e.get('crownClearance', C['crownClearance']))
        held = Hash(20.0)
        for n in np.argsort(np.abs(left), kind='stable'):  # the front row claims its spacing first
            i = I[n]
            t = T[n]; side = 'left' if left[n] > 0 else 'right'
            if 'median' in e and (P['flags'][i] & FLAG_MEDIAN or v.L.is_(['median', 'hardmedian'], t['x'], t['z'])):
                side = 'median'
            s = sides[side]
            if not (free[n] and t['broad'] and s['mix']) or int(i) in self.done or (P['flags'][i] & (FLAG_HERO | FLAG_SURVEYED)) == (FLAG_HERO | FLAG_SURVEYED):
                continue
            self.done.add(int(i))
            if s.get('thin'):  # spaced crowns: crowded generated trunks give way
                if not held.free(t['x'], t['z'], 0, floor=s['thin']) and not P['flags'][i] & FLAG_SURVEYED:
                    self.alive[i] = False; t['gone'] = True; log['thinned'] += 1
                    continue
                held.add(t['x'], t['z'], 0)
            cov = float(patch.at(t['x'], t['z']))
            ext = patch.extent(t['x'], t['z'], C['edge'])
            t.update(fit=True, s=s, cov=cov, ext=ext, old=(t['sid'], t['h'], t['w']), lim=max(float(lim[n]), t['w']), toward=near[n] - (t['x'], t['z']))
            t['sid'] = self.choose(s['mix'], t['x'], t['z'], along[n], side, s, max(ext, 8))
            t['h'] = max(self.height(patch, s['mix'][t['sid']][1], t['x'], t['z'], s), t['h'] * s.get('keepHeight', C['keepHeight']))
            t['w'] = self.base_width(t)

        gone = [t for t in T if t.get('gone')]
        T = [t for t in T if not t.get('gone')]
        self.fill(e, sides, patch, bands, T, where, log)

        # Merge: neighbours under continuous canopy share the distance between them, with overlap.
        B, L = self.links(patch, T, e)
        need = defaultdict(list)
        for a, b, d in L:
            A_, B_ = B[a], B[b]
            if d > e.get('mergeMax', C['mergeMax']):
                continue
            tot = d * C['overlap']; share = A_['w'] / (A_['w'] + B_['w'])
            for me, other, k, sh in ((A_, B_, a, share), (B_, A_, b, 1 - share)):
                r = tot * sh if other['fit'] else tot - other['w'] / 2
                need[k].append(2 * r)
        for k, t in enumerate(B):
            if not t['fit']:
                continue
            if need[k]:
                # Reach the nearest two neighbours; farther ones get a join.
                t['w'] = max(t['w'], max(sorted(need[k])[:3]))
            if 'old' in t and 'form' not in t['s']:  # standing crowns don't shrink much, so no view ends up emptier
                t['w'] = max(t['w'], t['old'][2] * C['keep'])
            if 'form' in t['s']:  # one crown shape for the whole corridor
                t['w'] = self.base_width(t) * (0.92 + 0.16 * stable_unit('cf', round(t['x']), round(t['z'])))
            c = self.cat[t['sid']]
            t['w'] = min(t['w'], t['s'].get('wMax', C['wMax']), c.crown * t['h'] / c.height * t['s'].get('spreadMax', C['spread'][1]))
            self.settle(t)

        self.close(e, sides, patch, bands, T, where, log)

        for t in T:
            if not t['fit']:
                continue
            if 'sc' not in t:
                continue
            c = self.cat[t['sid']]
            if t.get('i') is None:
                self.added.append(t); log['added'] += 1; log['pits'] += t['pit']
            else:
                i = t['i']; old = self.spec[P['sp'][i]]
                lean = self.pl.R['leaners']
                if 'form' in t['s'] and t['sid'] in lean and P['variant'][i] == c.variants - 1 and t['sid'] == old.id:
                    P['variant'][i] = self.variant(t)
                if t['sid'] != old.id:
                    if 'form' in t['s']:
                        P['variant'][i] = self.variant(t)
                    elif t['sid'] in lean and old.id in lean and P['variant'][i] == old.variants - 1:
                        P['variant'][i] = c.variants - 1
                    else:
                        P['variant'][i] = self.variant(t)
                    P['flags'][i] &= ~FLAG_HERO
                    log['respecies'] += 1
                P['sp'][i], P['scale'][i], P['spread'][i], P['rank'][i] = c.index, t['sc'], t['sp'], 0
                log['refitted'] += 1
            log['sp:' + t['sid']] += 1
        T = [t for t in T if t.get('i') is not None or 'sc' in t]
        after = patch.stamp(T)
        n0 = len(self.joins)
        self.join(e, patch, T)
        log['joins'] = len(self.joins) - n0

        def merged(trees):
            B, L = self.links(patch, trees, e)
            return round(float(sum((B[a]['w'] + B[b]['w']) / 2 >= d for a, b, d in L) / max(len(L), 1)), 2)
        old = [dict(t, sid=t['old'][0], h=t['old'][1], w=t['old'][2]) if 'old' in t else t for t in T if t.get('i') is not None] + gone
        area = max(int(meas.sum()), 1)
        fitted = [t for t in T if t['fit'] and 'sc' in t]
        self.report[e['id']] = dict(log, cover=[round(float((m & meas).sum() / area), 2) for m in (before, after)], merged=[merged(old), merged(T)],
                                    height=round(float(np.median([t['h'] for t in fitted])), 1) if fitted else 0,
                                    width=round(float(np.median([t['w'] for t in fitted])), 1) if fitted else 0)

    def close(self, e, sides, patch, bands, T, where, log):
        """Close what gaps remain between linked crowns with the trees themselves: first wider crowns,
        then a tree planted in the gap. `open` is the share of gaps a street keeps."""
        K, C = self.cfg['close'], self.cfg
        live = [t for t in T if t.get('i') is not None or 'sc' in t]
        B, L = self.links(patch, live, dict(e, continuous=min(e.get('continuous', C['continuous']), K['cover'])))
        occ = Hash(20.0)
        for t in live:
            occ.add(t['x'], t['z'], t['w'] if t['broad'] else 0.0)
        for x, z, big in self.v.site:
            if big:
                occ.add(x, z, 8.0)
        for a, b, d in sorted(L, key=lambda q: q[2]):
            A_, B_ = B[a], B[b]
            mine = [t for t in (A_, B_) if t['fit'] and 'sc' in t]
            if not mine or d > K['reach'] or any('form' in t['s'] for t in mine):
                continue
            s = mine[0]['s']; want = d * s.get('close', K['overlap'])
            mx, mz = (A_['x'] + B_['x']) / 2, (A_['z'] + B_['z']) / 2
            if (A_['w'] + B_['w']) / 2 >= want or stable_unit('cg', round(mx), round(mz)) < s.get('open', K['open']):
                continue
            for t in mine:
                c = self.cat[t['sid']]; q = t['s']
                short = 2 * (want - (A_['w'] + B_['w']) / 2) / len(mine)
                w = min(t['w'] + short, t['lim'], q.get('wMax', C['wMax']) * K['grow'], c.crown * t['sc'] * K['spread'])
                if w <= t['w'] + 0.2 or self.crowds_race(t, w) or self.v.hidden_view(t['x'], t['z'], w / 2, t['h'], False, q.get('sightline', self.v.cfg['sightline'])):
                    continue
                t['w'], t['sp'] = w, w / (c.crown * t['sc']); log['widened'] += 1
            if (A_['w'] + B_['w']) / 2 >= d * K['below'] or d < K['infill'][0] or not s.get('fill', True):
                continue
            # A tree in the gap or just behind it, where it still closes the view through the row.
            n = np.array([B_['z'] - A_['z'], A_['x'] - B_['x']]) / d
            u = -1 if n @ mine[0]['toward'] > 0 else 1
            Q = np.array([mx, mz]) + n * (np.array([1.5, 3.5, 5.5, 7.5, -1.5, -3.5]) * u)[:, None]
            along, left, near, ins = where(Q[:, 0], Q[:, 1])
            ok, pit = self.ground(Q[:, 0], Q[:, 1], bands, e)
            for k in np.flatnonzero(ok & ins & self.seen(Q[:, 0], Q[:, 1], e)):
                x, z = float(Q[k, 0]), float(Q[k, 1])
                q = sides['left' if left[k] > 0 else 'right']
                if not q['mix'] or 'form' in q or not q.get('fill', True) or not occ.free(x, z, 0, floor=K['infill'][1]):
                    continue
                lim = float(self.limit([x], [z], e.get('crownClearance', C['crownClearance']))[0])
                if lim < q.get('wMin', C['wMin']):
                    continue
                sid = mine[0]['sid'] if mine[0]['sid'] in q['mix'] else self.choose(q['mix'], x, z, along[k], 'left', q)
                t = dict(i=None, x=x, z=z, broad=True, fit=True, s=q, cov=1.0, ext=d, lim=lim, pit=bool(pit[k]), toward=near[k] - (x, z), sid=sid)
                t['h'] = (A_['h'] + B_['h']) / 2 * K['infillHeight']
                c = self.cat[sid]
                t['w'] = min(max(d - (A_['w'] + B_['w']) / 2 + 6, d * 0.7), q.get('wMax', C['wMax']), c.crown * t['h'] / c.height * q.get('spreadMax', C['spread'][1]))
                self.settle(t)
                if 'sc' in t:
                    occ.add(x, z, t['w']); T.append(t); log['infilled'] += 1
                    break

    def base_width(self, t):
        c, C, s = self.cat[t['sid']], self.cfg, t['s']
        if 'form' in s:
            if t['sid'] in self.grown:
                return t['h'] * (s.get('ratio') or s['form'] * self.grown[t['sid']]['width'])
            return t['h'] * s['form']
        nat = c.crown * t['h'] / c.height * s.get('wide', 1.0)
        if t['cov'] < C['edge'] and t['ext'] < 4:
            # No measured canopy here: keep a modest crown.
            return nat * C['bare']
        k = C['extentWeight']
        return min(max((1 - k) * nat + k * t['ext'], nat * 0.95), nat * C['spread'][1])

    def settle(self, t):
        """Turn the wanted size into scale and spread, trying the stretch's other species when one can't fit."""
        s = t['s']
        order = [t['sid']] + sorted((k for k in s['mix'] if k != t['sid']), key=lambda k: self.cat[k].crown / self.cat[k].height)
        spare = s.get('spare', {}).get(t['sid'])
        for sid in order + ([spare] if spare else []):
            h = t['h'] * s['mix'][sid][1] / s['mix'][t['sid']][1] if sid in s['mix'] else t['h'] / self.grown[t['sid']]['size']
            f = self.shape(sid, h, t['w'], t['lim'], s)
            if not f:
                continue
            c = self.cat[sid]; w = c.crown * f[0] * f[1]; h = c.height * f[0]
            grown = 'old' not in t or w > t['old'][2] * 1.05 or h > t['old'][1] * 1.05
            if grown and (self.v.hidden_view(t['x'], t['z'], w / 2, h, False, s.get('sightline', self.v.cfg['sightline'])) or self.crowds_race(t, w)):
                if 'old' not in t:
                    return
                f = self.shape(sid, min(h, t['old'][1]), min(w, t['old'][2]), t['lim'], s)
                if not f:
                    continue
                w, h = c.crown * f[0] * f[1], c.height * f[0]
            t.update(sid=sid, sc=f[0], sp=f[1], w=w, h=h)
            return

    def crowds_race(self, t, w):
        """Whether a grown crown would hang over spectators or the start and finish."""
        X, Z = np.array([t['x']]), np.array([t['z']])
        return bool(_hits(self.cues.crowd, X, Z, w * 0.35)[0] or _hits(self.cues.gates, X, Z)[0])

    def variant(self, t):
        c = self.cat[t['sid']]
        n = max(c.variants - 1, 1) if t['sid'] in self.pl.R['leaners'] else c.variants
        if t['sid'] in self.grown:  # variant 0 is the narrower form and 1 the broader; one in five mixes in the other
            broad = bool(t['s']['variant']) if 'variant' in t['s'] else self.base_width(t) / t['h'] > c.crown / c.height
            return int(broad != (stable_unit('cw', round(t['x']), round(t['z'])) < 0.2))
        return stable_hash('cv', round(t['x']), round(t['z'])) % n

    def fill(self, e, sides, patch, bands, T, where, log):
        C = self.cfg
        st = 1.5
        rng = np.random.default_rng(stable_hash('fill', e['id']))
        x0, z0, x1, z1 = LineString(e['line']).buffer(e.get('reach', C['reach'])).bounds
        gx, gz = np.meshgrid(np.arange(x0, x1, st), np.arange(z0, z1, st))
        X = (gx + rng.random(gx.shape) * st).ravel(); Z = (gz + rng.random(gz.shape) * st).ravel()
        along, left, near, ins = where(X, Z)
        cov = patch.at(X, Z)
        occ, small = Hash(20.0), Hash(8.0)
        for t in T:
            (occ if t['broad'] else small).add(t['x'], t['z'], t['w'])
        for x, z, big in self.v.site:
            if big and x0 - 20 < x < x1 + 20 and z0 - 20 < z < z1 + 20:
                occ.add(x, z, 8.0)
        T += self.row(e, sides, patch, bands, occ, small)
        rows = self.recorded_rows(e, sides, patch, bands, T, where, occ, small)
        T += rows
        if rows:
            log['rows'] = len(rows)
        K = np.flatnonzero(ins & (cov >= e.get('fillCover', C['fillCover'])))
        K = K[self.seen(X[K], Z[K], e)]
        ok, pit = self.ground(X[K], Z[K], bands, e)
        K, pit = K[ok], pit[ok]
        if not len(K):
            return
        X, Z, along, left, near, cov = X[K], Z[K], along[K], left[K], near[K], cov[K]
        lim = self.limit(X, Z, e.get('crownClearance', C['crownClearance']))
        # Densest canopy and the edge nearest the route first; turf before paving.
        score = cov - np.abs(left) * C['nearBias'] - pit * 0.15 + rng.random(len(X)) * 0.1
        for n in np.argsort(-score):
            side = 'left' if left[n] > 0 else 'right'; s = sides[side]
            if not s['mix'] or not s.get('fill', True) or not s.get('scatter', True) or lim[n] < s.get('wMin', C['wMin']):
                continue
            x, z = float(X[n]), float(Z[n])
            gap = s.get('spacing', C['spacing'])
            if not occ.free(x, z, 0, floor=gap * s.get('tight', 0.75)) or not small.free(x, z, 0, floor=3.0):
                continue
            ext = patch.extent(x, z, C['edge'])
            t = dict(i=None, x=x, z=z, broad=True, fit=True, s=s, cov=float(cov[n]), ext=ext, lim=float(lim[n]), pit=bool(pit[n]), toward=near[n] - (x, z))
            t['sid'] = self.choose(s['mix'], x, z, along[n], side, s, max(ext, 8))
            t['h'] = self.height(patch, s['mix'][t['sid']][1], x, z, s)
            t['w'] = min(self.base_width(t), t['lim'])
            # Wider crowns stand farther apart.
            sp_ = min(max(0.5 * gap + 0.5 * C['pack'] * t['w'], gap * s.get('tight', 0.75)), gap * 1.25)
            if not occ.free(x, z, t['w'], C['pack'] * 0.8, sp_):
                continue
            occ.add(x, z, t['w']); T.append(t)

    def row(self, e, sides, patch, bands, occ, small):
        """The front row beside the route. Race clearance often covers the real trunks' strip, so the row
        stands on the first free ground behind it wherever measured canopy is close by."""
        C = self.cfg
        L, D, S, _ = resample(e['line'], 2.0, 0.5)
        offs = np.arange(4.0, C['rowSearch'], 1.0)
        out = []
        for side, sg in (('left', 1), ('right', -1)):
            s = sides[side]
            if not s['mix'] or not s.get('fill', True) or not s.get('row', True):
                continue
            N = np.stack([D[:, 1], -D[:, 0]], 1) * sg
            Q = L[:, None] + N[:, None] * offs[None, :, None]
            X, Z = Q[..., 0].ravel(), Q[..., 1].ravel()
            near = patch.g.at(patch.around, X, Z) >= s.get('rowCover', C['rowCover'])
            ok, pit = np.zeros(len(X), bool), np.zeros(len(X), bool)
            near &= self.seen(X, Z, e)
            ok[near], pit[near] = self.ground(X[near], Z[near], bands, e)
            ok, pit = ok.reshape(Q.shape[:2]), pit.reshape(Q.shape[:2])
            gap = s.get('spacing', C['spacing'])
            last = -1e9
            for i in range(len(L)):
                if S[i] - last < gap * 0.9:
                    continue
                hit = np.flatnonzero(ok[i])
                if not len(hit):
                    continue
                for o in hit[s.get('back', 0):][:3]:
                    x, z = float(Q[i, o, 0]), float(Q[i, o, 1])
                    if not occ.free(x, z, 0, floor=gap * s.get('tight', 0.75)) or not small.free(x, z, 0, floor=3.0):
                        continue
                    lim = float(self.limit([x], [z], e.get('crownClearance', C['crownClearance']))[0])
                    if lim < s.get('wMin', C['wMin']):
                        continue
                    ext = max(patch.extent(x, z, C['edge']), gap)
                    t = dict(i=None, x=x, z=z, broad=True, fit=True, s=s, cov=max(float(patch.at(x, z)), C['edge']), ext=ext, lim=lim, pit=bool(pit[i, o]), toward=-N[i] * offs[o])
                    t['sid'] = self.choose(s['mix'], x, z, S[i], side, s, ext)
                    t['h'] = self.height(patch, s['mix'][t['sid']][1], x, z, s)
                    t['w'] = min(self.base_width(t) if 'form' in s else max(self.base_width(t), gap * C['overlap']), lim)
                    occ.add(x, z, t['w']); out.append(t)
                    last = S[i] + (stable_unit('cj', round(x), round(z)) - .5) * gap * 0.3
                    break
        return out

    def recorded_rows(self, e, sides, patch, bands, T, where, occ, small):
        """Close the gaps left in each side's recorded row (`span`, in route metres) at its recorded spacing."""
        K, out = self.cfg.get('rows'), []
        if not K:
            return out
        L, D, S, _ = resample(e['line'], 1.0, 0.5)
        offs = np.arange(4.0, K['far'], 0.5)
        for side, sg in (('left', 1), ('right', -1)):
            s = sides[side]
            if 'span' not in s or not s['mix']:
                continue
            J = np.flatnonzero((e['s'][0] + S >= s['span'][0]) & (e['s'][0] + S <= s['span'][1]))
            if not len(J):
                continue
            gap = s['rowGap']
            N = np.stack([D[J, 1], -D[J, 0]], 1) * sg
            Q = L[J][:, None] + N[:, None] * offs[None, :, None]
            X, Z = Q[..., 0].ravel(), Q[..., 1].ravel()
            ok, pit = self.row_ground(X, Z, bands, s)
            ok, pit = (ok & self.seen(X, Z, s)).reshape(Q.shape[:2]), pit.reshape(Q.shape[:2])
            B = [t for t in T if t['broad']]
            al, lf = np.zeros(0), np.zeros(0)
            if B:
                al, lf, *_ = where(np.array([t['x'] for t in B]), np.array([t['z'] for t in B]))
                lf = lf * sg
            last = -1e9
            for n, i in enumerate(J):
                hit = np.flatnonzero(ok[n])
                if S[i] - last < gap or not len(hit):
                    continue
                ahead = al[(lf > 0) & (lf < offs[hit[0]] + K['behind'])] - S[i]
                if (np.abs(ahead) < gap * K['keep']).any():
                    continue
                for o in hit[hit <= hit[0] + K['depth'] * 2][::2]:
                    x, z = float(Q[n, o, 0]), float(Q[n, o, 1])
                    if not occ.free(x, z, 0, floor=gap * K['keep']) or not small.free(x, z, 0, floor=3.0):
                        continue
                    lim = float(self.limit([x], [z], s.get('crownClearance', self.cfg['crownClearance']))[0])
                    if lim < s.get('wMin', self.cfg['wMin']):
                        continue
                    t = dict(i=None, x=x, z=z, broad=True, fit=True, s=s, cov=1.0, ext=gap, lim=lim, pit=bool(pit[n, o]), toward=-N[n] * offs[o])
                    t['sid'] = self.choose(s['mix'], x, z, S[i], side, s)
                    t['h'] = self.height(patch, s['mix'][t['sid']][1], x, z, s)
                    t['w'] = min(self.base_width(t), lim)
                    self.settle(t)
                    if 'sc' not in t:
                        continue
                    occ.add(x, z, t['w']); out.append(t)
                    last = S[i] - 0.5 + (stable_unit('cj', round(x), round(z)) - .5) * gap * 0.15
                    break
        return out

    # ------------------------------------------------------------ joins
    def join(self, e, patch, T):
        J = self.cfg['joins']
        B, L = self.links(patch, T, e)
        self.dominant = Counter(t['sid'] for t in B)
        used = Counter()
        cand = []
        for a, b, d in L:
            A_, B_ = B[a], B[b]
            if not (A_['fit'] or B_['fit']) or not J['apart'][0] <= d <= J['apart'][1]:
                continue
            r = (A_['w'] + B_['w']) / 2 / d
            if r > J['below'] or d * (1 - r) > J['gap']:
                continue
            cand.append((r, a, b, d))
        for r, a, b, d in sorted(cand):
            if used[a] >= 2 or used[b] >= 2:
                continue
            A_, B_ = B[a], B[b]
            if self.emit_join(A_, B_, ((A_['x'] + B_['x']) / 2, (A_['z'] + B_['z']) / 2), d, 'bridge'):
                used[a] += 1; used[b] += 1
        # Holes enclosed by three or more crowns.
        nb = defaultdict(set)
        for a, b, d in L:
            nb[a].add(b); nb[b].add(a)
        for a in sorted(nb):
            for b in sorted(q for q in nb[a] if q > a):
                for c in sorted(q for q in nb[a] & nb[b] if q > b):
                    G = [B[a], B[b], B[c]]
                    if not any(t['fit'] for t in G):
                        continue
                    m = (sum(t['x'] for t in G) / 3, sum(t['z'] for t in G) / 3)
                    if patch.at(*m) < self.cfg['continuous'] or any(math.hypot(t['x'] - m[0], t['z'] - m[1]) < t['w'] * 0.33 for t in G):
                        continue
                    G.sort(key=lambda t: math.hypot(t['x'] - m[0], t['z'] - m[1]))
                    d = math.hypot(G[0]['x'] - G[2]['x'], G[0]['z'] - G[2]['z'])
                    if J['apart'][0] <= d <= J['apart'][1] and d - (G[0]['w'] + G[2]['w']) / 2 <= J['gap']:
                        self.emit_join(G[0], G[2], m, d * 0.8, 'fill')

    def emit_join(self, a, b, m, length, kind):
        J = self.cfg['joins']
        x, z = m
        if len(self.joins) >= J['max'] or not self.joined.free(x, z, 0, floor=J['spacing']):
            return False
        top = 0.5 * (a['h'] + b['h']) * J['top']
        length = min(max(length, 8.0), 20.0)
        # The kit meets depth / length between 0.4 and 1 exactly.
        lo, hi = length * 0.4, length
        depth = min(max(top * J['depth'], lo), hi, top - J['under'])
        if depth < lo:
            return False
        width = min(max(0.7 * min(a['w'], b['w']), 6.0), 16.0)
        X, Z = np.array([x]), np.array([z])
        if _hits(self.own, X, Z, width / 2)[0] or _hits(self.v.skip, X, Z, width / 2)[0] or _hits(self.v.keep_t, X, Z)[0] or _hits(self.v.no_tree, X, Z)[0]:
            return False
        if self.pl.wall_dist(X, Z)[0] < width * 0.35 or self.M.exit_dist(X, Z)[0] < width / 2 or self.M.dist('deck', X, Z, 10)[0] < 2:
            return False
        if self.cues.hit(X, Z, True)[0] or self.v.hidden_view(x, z, width / 2, top, False, self.v.cfg['sightline']):
            return False
        self.joined.add(x, z, 0)
        big = max((a, b), key=lambda t: (self.dominant[t['sid']], t['w']))  # one of the two joined trees
        self.joins.append(dict(x=x, z=z, heading=heading_along(b['x'] - a['x'], b['z'] - a['z']), length=length, width=width, depth=depth, top=top,
                               species=big['sid'], kind=JOIN_KINDS.index(kind), seed=stable_hash('cj', round(x), round(z)) % 256, ax=a['x'], az=a['z'], bx=b['x'], bz=b['z']))
        return True

    # ------------------------------------------------------------ verges
    def bed_ground(self, X, Z, bands, look={}):
        """(ok, paved): turf, or the paved strip beside a kerb where a planted verge is photographed."""
        v, M = self.v, self.M
        lawn, reach = look.get('lawn', 0), look.get('reach', self.cfg['bedReach'])
        soft = v.bed_ok(X, Z, bands, lawn)
        kinds = ['open', 'sidewalk', 'plaza'] + (['grass', 'verge'] if 'reach' in look else [])
        I = np.flatnonzero(~soft & (self.pl.routes.race(X, Z) > v.cfg['bedClear']) & v.L.is_(kinds, X, Z))
        hard = np.zeros(len(X), bool)
        if len(I):
            x, z = X[I], Z[I]
            g = (M.blocked(x, z, 'shrub', 0.2, ignore=('path', 'plaza')) < 0) & ~M.in_lawn(x, z, -lawn if lawn else 1.5) & (M.dist('road', x, z, max(20, reach + 1)) < reach)
            g &= ~(_hits(v.skip, x, z) | _hits(bands, x, z, 0.8) | _hits(v.cuts, x, z, 0.5) | _hits(v.crowd, x, z, 1.0) | _hits(v.no_under, x, z, 0.4)
                   | _hits(v.keep_u, x, z) | _hits(v.stands, x, z, 1.0) | _hits(v.walks, x, z, 0.3))
            hard[I[g]] = True
        free = ~(_hits(self.own, X, Z, 2) | _hits(self.hand_beds, X, Z) | self.cues.hit(X, Z, False, 'behind' not in look) | _hits(v.crowd, X, Z, self.cfg['race']['crowd'][1]))
        return (soft | hard) & free, hard & free

    def verge(self, e):
        """One unbroken planted strip along each side of the route that photos show planted."""
        V, P, C = self.cfg['verges'], self.P, self.cfg
        L, D, S, _ = resample(e['line'], 1.5, 0.5)
        bands = race_bands(self.tracks.get(e['track'], {}))
        offs = np.arange(3.0, C['bedSearch'], 0.5)
        x0, z0 = L.min(0) - 45; x1, z1 = L.max(0) + 45
        I = np.flatnonzero((P['x'] > x0) & (P['x'] < x1) & (P['z'] > z0) & (P['z'] < z1) & self.alive)
        trunks = [(P['x'][i], P['z'][i]) for i in I[self.is_tree[P['sp'][I]]]] + [(t['x'], t['z']) for t in self.added]
        trunks = cKDTree(trunks) if trunks else None
        U = I[~self.is_tree[P['sp'][I]] & ((P['flags'][I] & FLAG_SURVEYED) == 0)]
        U = U[~_hits(self.own, P['x'][U], P['z'][U], 2) & ~_hits(self.hand_beds, P['x'][U], P['z'][U])]
        rep = self.report.setdefault(e['id'], {})
        for side, sg in (('left', 1), ('right', -1)):
            name = e.get(side, {}).get('verge', e.get('verge'))
            if not name:
                continue
            look = V[name]
            N = np.stack([D[:, 1], -D[:, 0]], 1) * sg
            Q = L[:, None] + N[:, None] * offs[None, :, None]
            ok, hard = self.bed_ground(Q[..., 0].ravel(), Q[..., 1].ravel(), bands, look)
            ok, hard = ok.reshape(Q.shape[:2]), hard.reshape(Q.shape[:2])
            if 'behind' in look:  # a low strip may run behind a corner's chevron boards
                corner = _hits(self.cues.corners, Q[..., 0].ravel(), Q[..., 1].ravel()).reshape(ok.shape)
                ok &= ~(corner & (offs[None] < offs[np.argmax(ok, 1)][:, None] + look['behind']))
            front = np.where(ok.any(1), np.argmax(ok, 1), -1)
            # Split into runs wherever the edge jumps.
            runs, cur = [], []
            for i in range(len(L)):
                if front[i] < 0 or (cur and abs(front[i] - front[cur[-1]]) > look.get('jump', 5)):
                    runs.append(cur); cur = []
                if front[i] >= 0:
                    cur.append(i)
            runs.append(cur)
            for R in runs:
                if len(R) < look.get('minRun', 5):
                    continue
                f = front[R].astype(float)
                sm = np.maximum(f, np.convolve(np.pad(f, 2, mode='edge'), np.ones(5) / 5, 'valid'))
                F = L[R] + N[R] * (3.0 + sm * 0.5)[:, None]
                if len(U):  # scattered and coloured shrubs give way to the strip
                    d, k = cKDTree(F).query(np.stack([P['x'][U], P['z'][U]], 1))
                    rel = ((np.stack([P['x'][U], P['z'][U]], 1) - F[k]) * N[R][k]).sum(1)
                    gone = (d < look.get('clear', 4)) & (rel > -2)
                    rep['cleared'] = rep.get('cleared', 0) + int((self.alive[U[gone]]).sum())
                    self.alive[U[gone]] = False
                for layer in look['layers']:
                    kind, back, h = layer[:3]; rank = layer[3] if len(layer) > 3 else 0
                    h *= e.get(side, {}).get('vergeH', 1.0)
                    o = np.minimum(np.round(sm + back / 0.5).astype(int), len(offs) - 1)
                    good = ok[R, o]
                    pts = L[R] + N[R] * (3.0 + sm * 0.5 + back)[:, None]
                    n = self.strip(kind, h, rank, pts, N[R], good, hard[R, o], trunks, look)
                    rep['verge'] = rep.get('verge', 0) + n
                if 'accents' in look:
                    rep['accents'] = rep.get('accents', 0) + self.accents(look['accents'], L[R], N[R], 3.0 + sm * 0.5, bands, e, trunks)

    def accents(self, a, L, N, off, bands, e, trunks):
        """Small palms standing in the strip now and then."""
        count, step = 0, max(int(a['every'] / 1.5), 1)
        for k in range(min(step // 2, len(L) // 2), len(L), step):
            x, z = map(float, L[k] + N[k] * (off[k] + a['back']))
            key = (round(x), round(z))
            ok, pit = self.ground(np.array([x]), np.array([z]), bands, e)
            if not ok[0] or (trunks is not None and trunks.query([x, z])[0] < 3):
                continue
            c = self.cat[pick(a['mix'], stable_unit('ca', *key))]
            h = a['h'][0] + (a['h'][1] - a['h'][0]) * stable_unit('cb', *key)
            self.beds.append(dict(sp=c.index, x=x, z=z, y=0.0, heading=stable_unit('cc', *key) * 6.28, scale=min(max(h / c.height, .5), 1.5), spread=1.0,
                                  flags=0, rank=0, src=SRC_CORRIDOR, variant=stable_hash('cd', *key) % c.variants, pit=bool(pit[0]), seed=stable_hash('ce', *key) % 64))
            count += 1
        return count

    def strip(self, kind, h, rank, pts, N, good, hard, trunks, look):
        c = self.cat.get(kind); mix = self.cfg['beds'].get(kind)
        step = c.length if c is not None else mix['step']
        seg = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(pts, axis=0).T))])
        n = max(int(round(seg[-1] / step)), 1); step = seg[-1] / n
        at = lambda t: np.array([np.interp(t, seg, pts[:, 0]), np.interp(t, seg, pts[:, 1])])
        count, last = 0, None
        phase = stable_unit('bp', round(pts[0][0]), round(pts[0][1])) * 6.28
        for j in range(n):
            t = (j + .5) * step
            k = min(int(np.searchsorted(seg, t)), len(pts) - 1)
            if not (good[k] and good[max(k - 1, 0)]):
                continue
            x, z = at(t); key = (round(x * 2), round(z * 2))
            u = stable_unit('bu', *key)
            wob = 1 + (0.08 * math.sin(t / 6 + phase) + 0.08 * (u - .5)) * look.get('vary', 1)
            if c is not None:
                if not self.bed_at.free(x, z, 0, floor=look.get('apart', 1.0)):
                    continue
                d = at(t + 1) - at(t - 1); nrm = np.array([d[1], -d[0]])
                if nrm @ N[k] > 0:
                    nrm = -nrm
                sc = h * wob / c.height
                sp = min(max(step * 1.08 / (c.length * sc), 0.6), 1.6); sc = step * 1.08 / (c.length * sp)
                sid, head, var, src = kind, heading_facing(*nrm), look.get('variant', 0) % c.variants, SRC_BED
            else:
                x, z = np.array([x, z]) + N[k] * (0.5 * u + 0.3 * math.sin(t / 4.5 + phase))
                if not self.bed_at.free(x, z, 0, floor=0.7) or (trunks is not None and trunks.query([x, z])[0] < 0.8):
                    continue
                lead = pick(mix['mix'], stable_unit('bd', kind, int(x // 7), int(z // 7)))
                sid = lead if stable_unit('bg', *key) < .7 else pick(mix['mix'], stable_unit('bm', *key))
                q = self.cat[sid]
                sc = min(max(h * (0.85 + 0.3 * stable_unit('bh', *key)) / q.height, 0.45), 1.9)
                sp = min(max(mix['w'] * (0.9 + 0.2 * u) / (q.crown * sc), 0.7), 1.5)
                free = [m for m in mix.get('variants', {}).get(sid, range(q.variants)) if (sid, m) != last] or [0]
                var = free[stable_hash('bv', *key) % len(free)]; last = (sid, var)
                head, src = u * 6.28, SRC_SHRUB
            self.bed_at.add(x, z, 0)
            self.beds.append(dict(sp=self.cat[sid].index, x=float(x), z=float(z), y=0.0, heading=head, scale=min(max(sc, .4), 1.9), spread=sp,
                                  flags=FLAG_MEDIAN if self.v.L.is_(['median'], x, z) else 0, rank=rank, src=src, variant=var,
                                  pit=bool(hard[k]) or bool(self.M.dist('plaza', [x], [z], 3)[0] < 1.5), seed=stable_hash('bs', *key) % 64))
            count += 1
        return count

    # ------------------------------------------------------------ output
    def run(self):
        for e in self.cfg['stretches']:
            self.stretch(e)
        for e in self.cfg['stretches'] + self.cfg.get('edges', []):
            self.verge(e)
        out = {k: v[self.alive] for k, v in self.P.items()}
        if self.beds:
            new = {k: np.array([b[k] for b in self.beds], v.dtype) for k, v in out.items()}
            new['y'] = np.asarray(self.pl.city.ground_y(new['x'], new['z']), out['y'].dtype)
            out = {k: np.concatenate([v, new[k]]) for k, v in out.items()}
        if self.added:
            X = np.array([t['x'] for t in self.added]); Z = np.array([t['z'] for t in self.added])
            Y = self.pl.city.ground_y(X, Z)
            rows = []
            for t, y in zip(self.added, Y):
                c = self.cat[t['sid']]; key = (round(t['x']), round(t['z']))
                head, var = stable_unit('cr', *key) * 2 * math.pi, self.variant(t)
                d = np.hypot(*t['toward'])
                if t['sid'] in self.pl.R['leaners'] and 1 < d < 25 and stable_unit('cl', *key) < t['s'].get('lean', self.cfg['lean']):
                    head, var = heading_facing(*(t['toward'] / d)), c.variants - 1
                rows.append(dict(sp=c.index, x=t['x'], z=t['z'], y=y, heading=head, scale=t['sc'], spread=t['sp'],
                                 flags=FLAG_MEDIAN if self.v.L.is_(['median'], t['x'], t['z']) else 0, rank=0, src=SRC_CORRIDOR, variant=var,
                                 pit=t['pit'] or bool(self.M.dist('plaza', [t['x']], [t['z']], 3)[0] < 1.5), seed=stable_hash('cs', *key) % 64))
            out = {k: np.concatenate([v, np.array([r[k] for r in rows], v.dtype)]) for k, v in out.items()}
        return out

    def joins_doc(self):
        names = sorted({j['species'] for j in self.joins})
        if self.joins:
            Y = self.pl.city.ground_y(np.array([j['x'] for j in self.joins]), np.array([j['z'] for j in self.joins]))
            for j, y in zip(self.joins, Y):
                j['y'] = float(y); j['species'] = names.index(j['species'])
        rows = [[j[f] if isinstance(j[f], int) else round(float(j[f]), 2) for f in JOIN_FIELDS] for j in self.joins]
        return dict(version=1, fields=JOIN_FIELDS, species=names, kinds=JOIN_KINDS, joins=rows)


def fit_canopy(pl, cor, P, path=CANOPY, guides=None):
    pl.canopy, pl.canopy_joins = {}, None
    if not path or not getattr(pl, 'routes', None) or not os.path.exists(path) or pl.city.canopy is None or getattr(pl, 'held', None):
        return P
    c = Canopy(pl, cor, P, json.load(open(path)), guides)
    out = c.run()
    pl.canopy, pl.canopy_joins = c.report, c.joins_doc()
    for k in ('refitted', 'respecies', 'added', 'widened', 'infilled', 'rows', 'thinned', 'accents', 'joins', 'verge', 'cleared'):
        pl.stats['canopy:' + k] = sum(r.get(k, 0) for r in c.report.values())
    return correct(pl, out, c.own, pl.overrides, c.grown, c.areas)


def _correct(pl, P, own, zones):
    Q = apply_overrides(pl, P, {'zones': zones}, late='canopy')
    if Q is P:
        return P
    a, b = _hits(own, P['x'], P['z']), _hits(own, Q['x'], Q['z'])
    return {k: np.concatenate([Q[k][~b], P[k][a]]) for k in P}


def correct(pl, P, own, cfg, live={}, areas={}):
    """Hand corrections to the fitted canopy (late "canopy"). Lookdev stretches keep what they had,
    except for corrections that name that `stretch`, which lookdev asked for and which run last.
    A correction's `grown` fields replace its own once every species in their mix has landed."""
    zones = cfg.get('zones', [])
    if live:
        zones = [dict(e, **e['grown']) if 'grown' in e and all(k in live for k in e['grown']['mix']) else e for e in zones]
    P = _correct(pl, P, own, [e for e in zones if 'stretch' not in e])
    for name in dict.fromkeys(e['stretch'] for e in zones if 'stretch' in e):
        P = _correct(pl, P, _index(g for k, g in areas.items() if k != name), [e for e in zones if e.get('stretch') == name])
    return P


if __name__ == '__main__':
    # Rank route stretches by canopy in the chase view: canopy.py <live dir> <canopy.json> [stretches.json]
    doc = json.load(open(sys.argv[2]))
    B = read_bands(sys.argv[2], doc['raster'])
    own = [LineString(o['line']).buffer(o.get('halfWidth', 60)) for o in json.load(open(sys.argv[3]))] if len(sys.argv) > 3 else []
    for r in rank_stretches(json.load(open(os.path.join(sys.argv[1], 'live.json')))['tracks'], lambda x, z: B['cover'].sample(x, z, fill=0.), lambda x, z: B['height'].sample(x, z, fill=0.), own):
        print(json.dumps(r))
