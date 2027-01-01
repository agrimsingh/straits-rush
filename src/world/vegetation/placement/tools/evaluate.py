#!/usr/bin/env python3
"""Metrics and map overlays for a bake. Run after bake.py with the same --work."""
import argparse
import json
import math
import os
from collections import Counter

import numpy as np
from scipy.spatial import cKDTree
from shapely.geometry import box

from bake import complete, furnish, open_city
from common import BAKE_AREA, COVER, FLAG_HERO, FLAG_MEDIAN, FLAG_SURVEYED, HOME, REPO, SLICE_AREA, load_catalog
from compare import corridor_metrics, fix_metrics, load, maps
from encode import decode_ground, decode_plants
from maps import render
from masks import Masks, road_level
from planting import resample
from sightlines import measure

STEP = 3.0
SRC = ['surveyed', 'roadside', 'median', 'area', 'bed', 'shrub', 'corridor', 'canopyMass']
VIEWS = [  # name, rect, KartaView frame taken inside it
    ('whole-area', BAKE_AREA, None),
    ('marina-bay-core', (-900, -1300, 1900, 275), None),
    ('padang-civic', (-440, -1120, 460, -614), 'kartaview-1877737641'),
    ('bayfront-gardens', (460, -80, 1360, 426), 'kartaview-1881334345'),
    ('central-boulevard', (-100, 290, 700, 740), 'kartaview-1881255865'),
    ('marina-boulevard-detail', (250, 300, 530, 458), 'kartaview-1881229049'),
]


def in_rect(x, z, r):
    return (x >= r[0]) & (x < r[2]) & (z >= r[1]) & (z < r[3])


class RoadFrame:
    """At-grade carriageway samples; measures what lines one side of a stretch, following bends."""

    def __init__(self, city, steplen=STEP):
        P, D, L, R, N = [], [], [], [], []
        self.names = []
        for e in city.roads:
            if road_level(e) != 'grade' or e.get('class') == 'service':
                continue
            p, d, _, _ = resample(e['points'], steplen)
            if not len(p):
                continue
            l = r = (e.get('width') or 6) / 2
            P.append(p); D.append(d); L += [l] * len(p); R += [r] * len(p); N += [len(self.names)] * len(p)
            self.names.append((e.get('name'), e.get('class'), bool(e.get('link'))))
        self.P, self.D = np.concatenate(P), np.concatenate(D)
        self.L, self.R, self.N = np.array(L), np.array(R), np.array(N)
        self.main = np.array([not n[2] for n in self.names])[self.N]
        self.kd = cKDTree(self.P)

    def trace(self, i, flip, lo, hi):
        """Samples (index, direction sign, along) walking along the road from i."""
        out = [(i, flip, 0.0)]
        for way, lim in ((1, hi), (-1, -lo)):
            j, f, s = i, flip, 0.0
            while s < lim:
                d = self.D[j] * f * way
                q = self.P[j] + d * STEP
                near = np.array(self.kd.query_ball_point(q, STEP), int)
                near = near[(np.abs(self.D[near] @ d) > 0.8) & (((self.P[near] - self.P[j]) @ d) > STEP * 0.4)] if len(near) else near
                if not len(near):
                    break
                pen = np.hypot(*(self.P[near] - q).T) + 3 * ~self.main[near] + (self.N[near] != self.N[j])
                k = near[np.argmin(pen)]
                s += float((self.P[k] - self.P[j]) @ d)
                f = way * (1 if self.D[k] @ d > 0 else -1); j = k
                out.append((j, f, s * way))
        out.sort(key=lambda t: t[2])
        return np.array(out)

    def lining(self, tr, pts, kd, left, depth):
        """(along, beyond-kerb, index) of points within `depth` of the kerb on that side of the trace."""
        I, f, s = tr[:, 0].astype(int), tr[:, 1], tr[:, 2]
        cand = sorted({c for q in kd.query_ball_point(self.P[I[::4]], 40) for c in q})
        if not cand:
            return np.zeros(0), np.zeros(0), np.zeros(0, int)
        cand = np.array(cand)
        _, k = cKDTree(self.P[I]).query(pts[cand])
        e = I[k]; d = self.D[e] * f[k, None]
        rel = pts[cand] - self.P[e]
        a = (rel * d).sum(1)
        lat = (rel * np.stack([d[:, 1], -d[:, 0]], 1)).sum(1) * (1 if left else -1)
        geo_left = (f[k] > 0) == left
        lat = lat - np.where(geo_left, self.L[e], self.R[e])
        m = (lat > -0.5) & (lat < depth) & (np.abs(a) < STEP)
        return s[k][m] + a[m], lat[m], cand[m]


def row_gaps(along, lat):
    """Gaps between neighbours of the front row."""
    if len(along) < 2:
        return np.zeros(0)
    g = np.diff(np.sort(along[lat < np.median(lat) + 3]))
    return g[(g > 4) & (g < 25)]


def share(along, a, b, pad=0.0):
    return float(np.mean([((along >= q - pad) & (along < q + 10 + pad)).any() for q in range(a, b, 10)]))


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--work', default=os.path.join(REPO, 'out/placement'))
    ap.add_argument('--out', default=None, help='dir for metrics.json and views.json (default --work)')
    ap.add_argument('--no-holdout', action='store_true')
    ap.add_argument('--no-maps', action='store_true')
    ap.add_argument('--prev', help='earlier plants.bin: compare corridors and draw before/after maps')
    ap.add_argument('--interim', help='interim plants.bin added to the correction metrics')
    a = ap.parse_args()
    out = a.out or a.work
    os.makedirs(out, exist_ok=True)
    meta = json.load(open(os.path.join(a.work, 'bake.json')))
    A = meta['args']; area = tuple(meta['area'])
    cat = load_catalog(); ids = list(cat); spec = list(cat.values())
    city, rules = open_city(A)
    M = Masks(city, rules)

    pb = open(os.path.join(meta['out'], 'plants.bin'), 'rb').read()
    gb = open(os.path.join(meta['out'], 'ground.bin'), 'rb').read()
    head, Q = decode_plants(pb)
    res, hres, tiles = decode_ground(gb)
    remap = np.array([cat[s].index for s in head['species']])
    Q['sp'] = remap[Q['sp']]
    raw = dict(np.load(os.path.join(a.work, 'plants.npz')))
    _, j = cKDTree(np.stack([raw['x'], raw['z']], 1)).query(np.stack([Q['x'], Q['z']], 1))
    Q['src'] = raw['src'][j]
    pit = raw['pit'][j] if 'pit' in raw else np.zeros(len(j), bool)

    x, z = Q['x'], Q['z']
    is_t = np.array([s.is_tree for s in spec])[Q['sp']]
    core = np.array([s.core for s in spec])[Q['sp']]
    crown = np.array([s.crown for s in spec])[Q['sp']] * Q['scale'] * Q['spread']
    height = np.array([s.height for s in spec])[Q['sp']] * Q['scale']
    sl = in_rect(x, z, SLICE_AREA)
    m = {'bakeSeconds': meta['seconds'], 'inputs': meta['report'], 'stats': meta['stats']}
    m['files'] = {'plantsMB': round(len(pb) / 1e6, 3), 'groundMB': round(len(gb) / 1e6, 3),
                  'totalMB': round((len(pb) + len(gb)) / 1e6, 3), 'groundRes': res, 'groundHres': hres, 'groundTiles': len(tiles)}
    m['totals'] = {'plants': len(x), 'trees': int(is_t.sum()), 'understory': int((~is_t).sum()),
                   'nonCoreShareTrees': round(float(1 - core[is_t].mean()), 3), 'nonCoreShareUnderstory': round(float(1 - core[~is_t].mean()), 3),
                   'byOrigin': {SRC[k]: v for k, v in sorted(Counter(Q['src'].tolist()).items())},
                   'flags': {n: int(((Q['flags'] & f) > 0).sum()) for n, f in (('surveyed', FLAG_SURVEYED), ('median', FLAG_MEDIAN), ('hero', FLAG_HERO))},
                   'rank': {str(k): v for k, v in sorted(Counter(Q['rank'].tolist()).items())},
                   'treeHeightM': dict(zip(('p10', 'p50', 'p90'), np.percentile(height[is_t], [10, 50, 90]).round(1).tolist())),
                   'maxPlantsPerTile': max(t[3] for t in head['tiles'])}

    def region(r):
        msk = in_rect(x, z, r); ha = (r[2] - r[0]) * (r[3] - r[1]) / 1e4
        land = max(M.land.intersection(box(*r)).area / 1e4, 1e-6)
        return {'ha': round(ha, 1), 'landHa': round(land, 1), 'trees': int((msk & is_t).sum()), 'plants': int(msk.sum()),
                'treesPerHa': round((msk & is_t).sum() / ha, 2), 'treesPerLandHa': round((msk & is_t).sum() / land, 2),
                'plantsPerHa': round(msk.sum() / ha, 2)}
    m['density'] = {'all': region(area), 'slice': region(SLICE_AREA)}
    cnt_all = Counter(Q['sp'].tolist()); cnt_sl = Counter(Q['sp'][sl].tolist())
    m['species'] = {ids[k]: {'count': v, 'perHa': round(v / m['density']['all']['ha'], 3), 'slice': cnt_sl[k],
                             'slicePerHa': round(cnt_sl[k] / m['density']['slice']['ha'], 3)} for k, v in cnt_all.most_common()}
    cc = Counter()
    for c, _ in tiles.values():
        cc.update({int(k): int(v) for k, v in zip(*np.unique(c >> 4, return_counts=True))})
    m['groundHa'] = {n: round(cc[k] * (256 / res) ** 2 / 1e4, 1) for n, k in COVER.items() if k}

    # Exclusions, checked on the decoded (quantised) positions.
    m['violations'] = {'_doc': 'Decoded positions inside each exclusion and inside its safety margin (1 cm quantisation slack).',
                       'pitsOnPaving': int(pit.sum()),
                       'trees': M.violations(x[is_t & ~pit], z[is_t & ~pit], 'tree', 0.01), 'understory': M.violations(x[~is_t & ~pit], z[~is_t & ~pit], 'shrub', 0.01)}
    m['violations']['totalInside'] = sum(v['inside'] for k in ('trees', 'understory') for v in m['violations'][k].values())
    m['violations']['openLawns'] = {'heroSurveyed': int((M.in_lawn(x, z) & ((Q['flags'] & 9) == 9)).sum()), 'other': int((M.in_lawn(x, z) & ((Q['flags'] & 9) != 9)).sum())}
    dw = np.minimum(M.dist('building', x[is_t], z[is_t]), M.dist('landmark', x[is_t], z[is_t]))
    deep = dw < crown[is_t] / 2 * rules['exclusions']['crownClearance'] - 0.15
    sv = (Q['flags'][is_t] & 1) > 0
    authored = Q['src'][is_t] == 6
    m['violations']['crownsDeepInFacade'] = {'limitFractionOfRadius': rules['exclusions']['crownClearance'],
                                             'generated': int((deep & ~sv & ~authored).sum()), 'surveyed': int((deep & sv).sum()), 'authoredCorridor': int((deep & authored).sum())}

    # Beds facing the road.
    b = np.flatnonzero((Q['src'] == 4) & ((Q['flags'] & FLAG_MEDIAN) == 0))
    b = b[M.dist('road', x[b], z[b], 10) < 8]
    fx, fz = -np.sin(Q['heading'][b]), -np.cos(Q['heading'][b])
    front = M.dist('road', x[b] + fx * .5, z[b] + fz * .5); back = M.dist('road', x[b] - fx * .5, z[b] - fz * .5)
    m['bedsFacingRoad'] = round(float((front < back).mean()), 3)

    T = np.stack([x[is_t], z[is_t]], 1); kt = cKDTree(T)
    B = np.stack([x[~is_t], z[~is_t]], 1); kb = cKDTree(B)

    # Surveyed agreement.
    log = np.array([r[1:5] for r in meta['survey']], float).reshape(-1, 4)
    shift = np.hypot(log[:, 0] - log[:, 2], log[:, 1] - log[:, 3])
    total = sum(1 for t in city.trees if t['surveyed'] and in_rect(t['x'], t['z'], area))
    m['surveyed'] = {'inArea': total, 'kept': len(log), 'keptShare': round(len(log) / max(total, 1), 3),
                     'exactShare': round(float((shift < 0.01).sum() / max(total, 1)), 3), 'nudged': int((shift > 0.01).sum()),
                     'meanShiftWhenNudgedM': round(float(shift[shift > 0.01].mean()) if (shift > 0.01).any() else 0, 2),
                     'dropped': {k.split(':')[1]: v for k, v in meta['stats'].items() if k.startswith('surveyDropped')},
                     'unmappedNames': meta['unmapped']}
    if not a.no_holdout and total:
        pl, cor = furnish(city, M, rules, cat, A)
        pl.survey(holdout=True)
        if cor:
            cor.plant()
        pl.streets(); pl.areas()
        H = complete(pl, cor)
        ht = np.array([s.is_tree for s in spec])[H['sp']]
        HP = np.stack([H['x'][ht], H['z'][ht]], 1); kh = cKDTree(HP)
        G = np.array([(t['x'], t['z']) for t in pl.held])
        G = G[M.blocked(G[:, 0], G[:, 1], 'tree', 0.0) < 0]

        def agree(pts):
            d, i = kh.query(pts)
            hr = np.array([s.crown for s in spec])[H['sp'][ht][i]] * H['scale'][ht][i] * H['spread'][ht][i] / 2
            return {'medianDistM': round(float(np.median(d)), 1), 'within5m': round(float((d < 5).mean()), 3),
                    'within10m': round(float((d < 10).mean()), 3), 'underGeneratedCrown': round(float((d < hr).mean()), 3)}
        rng = np.random.default_rng(0)
        R = rng.uniform(area[:2], area[2:], (60000, 2))
        R = R[(M.blocked(R[:, 0], R[:, 1]) < 0)][:5000]
        # Local density: ratio of generated to surveyed trees within 25 m, only where the survey is dense.
        kg = cKDTree(G)
        ng = np.array([len(q) for q in kg.query_ball_point(G, 25)]); nh = np.array([len(q) for q in kh.query_ball_point(G, 25)])
        dense = ng >= 6
        m['surveyHoldout'] = {'_doc': 'Rebake without surveyed trees (and without geo-inferred trees, which leave holes around them), using only rules and canopy; distance from each surveyed position on plantable ground to the nearest generated tree. Geo canopy may include crowns of surveyed trees, which flatters this. Surveys are sparse and clustered, so precision cannot be measured.',
                              'n': len(G), **agree(G), 'randomPlantableBaseline': agree(R),
                              'denseClusters': {'n': int(dense.sum()), 'medianGeneratedToSurveyedRatio25m': round(float(np.median(nh[dense] / ng[dense])), 2) if dense.any() else None}}

    # Roadside density per named road and photo agreement.
    F = RoadFrame(city)
    obs = json.load(open(os.path.join(HOME, 'observations.json')))['observations']
    rows = []
    for o in obs:
        br = math.radians(o['bearingDeg']); f = np.array([math.sin(br), -math.cos(br)])
        near = np.array(F.kd.query_ball_point((o['x'], o['z']), 20), int)
        if not len(near):
            continue
        al = F.D[near] @ f
        score = np.hypot(*(F.P[near] - (o['x'], o['z'])).T) + 40 * (1 - np.abs(al))
        score = score + 10 * ~F.main[near]
        i = near[np.argmin(score)]
        tr = F.trace(i, 1 if F.D[i] @ f > 0 else -1, 40, 110)
        t_al, t_lat, _ = F.lining(tr, T, kt, o['side'] == 'left', 14)
        b_al, _, _ = F.lining(tr, B, kb, o['side'] == 'left', 9)
        g = row_gaps(t_al, t_lat)
        end = int(min(70, max(30, tr[-1, 2] // 10 * 10)))
        cov = share(t_al, 10, end, 5); bed = share(b_al, 10, end)
        rows.append({'ref': o['ref'], 'road': o['road'], 'side': o['side'], 'obsSpacing': o['spacing'],
                     'bakedSpacing': round(float(np.median(g)), 1) if len(g) >= 2 else None,
                     'obsCover': o['treeCover'], 'bakedCover': round(cov, 2), 'obsBeds': o['beds'], 'bakedBeds': round(bed, 2)})
    se = np.array([(r['bakedSpacing'] - r['obsSpacing'], r['obsSpacing']) for r in rows if r['obsSpacing'] and r['bakedSpacing']]).reshape(-1, 2)
    ce = np.array([r['bakedCover'] - r['obsCover'] for r in rows])
    be = [(r['bakedBeds'] >= 0.4) == bool(r['obsBeds']) for r in rows if r['obsBeds'] is not None]
    m['photoAgreement'] = {'_doc': 'KartaView frames, stretch 10-70 m ahead on one side. Observations are visual estimates (observations.json). Cover = share of 10 m bins with a tree trunk within ~5 m of the bin and 14 m of the kerb, following the road; spacing = median gap in the front row.',
                           'n': len(rows),
                           'spacing': {'n': len(se), 'maeM': round(float(np.abs(se[:, 0]).mean()), 1) if len(se) else None,
                                       'meanAbsPct': round(float(100 * (np.abs(se[:, 0]) / se[:, 1]).mean()), 1) if len(se) else None,
                                       'biasM': round(float(se[:, 0].mean()), 1) if len(se) else None},
                           'treeCover': {'mae': round(float(np.abs(ce).mean()), 2), 'bias': round(float(ce.mean()), 2),
                                         'correlation': round(float(np.corrcoef([r['obsCover'] for r in rows], [r['bakedCover'] for r in rows])[0, 1]), 2)},
                           'bedPresenceAgreement': round(float(np.mean(be)), 2),
                           'bedsWhereSeen': round(float(np.mean([r['bakedBeds'] >= 0.4 for r in rows if r['obsBeds'] == 1])), 2),
                           'bedsWhereNotSeen': round(float(np.mean([r['bakedBeds'] >= 0.4 for r in rows if r['obsBeds'] == 0])), 2), 'perView': rows}

    per = {}
    tid = np.array([ids[k] for k in Q['sp'][is_t]])
    ind = in_rect(F.P[:, 0], F.P[:, 1], area)
    for i in np.flatnonzero(ind)[::25]:
        name, cls, link = F.names[F.N[i]]
        if link or (name not in rules['roads'] and cls not in ('trunk', 'primary', 'secondary')):
            continue
        tr = F.trace(i, 1, 30, 30)
        al, lat, ix = F.lining(tr, T, kt, True, 10)
        bal, _, _ = F.lining(tr, B, kb, True, 8)
        key = name if name in rules['roads'] else f'({cls})'
        e = per.setdefault(key, [[], [], [], [], Counter()])
        g = row_gaps(al, lat); e[0] += g.tolist(); e[1] += lat.tolist()
        e[2].append(len(al) / (max(tr[-1, 2] - tr[0, 2], 6) / 100))
        e[3].append(share(bal, int(tr[0, 2]), max(int(tr[-1, 2]) - 9, int(tr[0, 2]) + 1)))
        e[4].update(tid[ix].tolist())
    m['roads'] = {'_doc': 'Left kerb of each carriageway: median trunk gap, median setback from kerb, trees per 100 m, share with understory.',
                  **{k: {'spacingM': round(float(np.median(v[0])), 1) if v[0] else None, 'setbackM': round(float(np.median(v[1])), 1) if v[1] else None,
                         'treesPer100m': round(float(np.mean(v[2])), 1), 'bedCover': round(float(np.mean(v[3])), 2),
                         'top': [s for s, _ in v[4].most_common(3)]} for k, v in sorted(per.items())}}
    if a.prev and city.live:
        pl, cor = furnish(city, M, rules, cat, A)
        before = load(a.prev, cat)
        m['corridor'] = corridor_metrics(cor, cat, {'before': before, 'after': Q})
        sets = {'before': before, **({'interim': load(a.interim, cat)} if a.interim else {}), 'after': Q}
        m['corrections'] = fix_metrics(cor, pl.groves, cat, sets)
        m['corridor']['placed'] = meta.get('corridor')
        views_ = pl.overrides.get('sightlines')
        if views_:
            got = {k: measure(views_, cat, s) for k, s in sets.items()}
            m['sightlines'] = {'_doc': 'Share of rays from each fixed viewpoint to the landmark face that pass through a crown. uncorrected = this bake before overrides.json.',
                               **{v['id']: {'ref': v['ref'], 'to': v['to'], 'seen': v['seen'], **{k: g[v['id']] for k, g in got.items()},
                                            'uncorrected': meta.get('sightlines', {}).get(v['id'], {}).get('before')} for v in views_['views']}}
    json.dump(m, open(os.path.join(out, 'metrics.json'), 'w'), indent=1)
    print(json.dumps({k: v for k, v in m.items() if k not in ('species', 'inputs')}, separators=(',', ':'))[:600])

    if a.prev and city.live and not a.no_maps:
        views = maps(out, cor, M, cat, np.load(os.path.join(a.work, 'cover.npy')), meta['grid'], Q, before)
        json.dump(views, open(os.path.join(out, 'views.json'), 'w'), indent=1)
    elif not a.no_maps:
        cover = np.load(os.path.join(a.work, 'cover.npy'))
        os.makedirs(os.path.join(out, 'shots'), exist_ok=True)
        views = []
        for name, r, ref in VIEWS:
            render(os.path.join(out, 'shots', name + '.jpg'), r, M, Q, ids, cat, cover, meta['grid'], clip=area)
            views.append({'name': name, 'ref': ref, 'camera': {'kind': 'top-down', 'north': 'up', 'rect': list(r)}})
        json.dump(views, open(os.path.join(out, 'views.json'), 'w'), indent=1)


if __name__ == '__main__':
    main()
