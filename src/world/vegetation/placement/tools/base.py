"""Reviewed generated planting (base.npz), used in place of a fresh generation.

A small change to roads, landmarks or race clearance reshuffles thousands of generated plants across the
city. Holding the reviewed set still means a rebake changes only what the hand corrections, the verge fill
and the authored layouts ask for.

The file remembers what each plant was allowed to stand in when it was saved. A plant is dropped when a
later change puts it somewhere it wasn't allowed: on a road, path or other excluded ground, or inside new
race clearance, or for trees a stand or race dressing. Where the fresh generation still plants inside that
new clearance (the runtime clears it during the race), the reviewed plant stays too.
"""
import math
import os

import numpy as np
import shapely
from scipy.spatial import cKDTree

from common import FLAG_MEDIAN, HOME
from masks import EXCLUSIONS, Grid, poly

BASE = os.path.join(HOME, 'base.npz')
SMALL = ('sp', 'flags', 'rank', 'src', 'variant', 'seed')
ORDER = ('sp', 'x', 'z', 'y', 'heading', 'scale', 'spread', 'flags', 'rank', 'src', 'variant', 'pit', 'seed')
RACE_BIT, DRESS_BIT = 1 << len(EXCLUSIONS), 1 << (len(EXCLUSIONS) + 1)
PIT_GROUND = ('sidewalk', 'path', 'plaza', 'open', 'grass', 'verge', 'median')


def _pack(P):
    """Quantise to the steps the game's own encoding keeps, or finer."""
    q = {k: np.asarray(P[k]).astype(np.uint8) for k in SMALL}
    q['pit'] = np.asarray(P['pit'], np.uint8)
    for k in ('x', 'z'):  # 5 mm, delta coded
        q[k] = np.diff(np.round(np.asarray(P[k]) * 200).astype(np.int32), prepend=0).astype(np.int32)
    q['heading'] = (np.round(np.mod(P['heading'], 2 * math.pi) / (2 * math.pi) * 1024).astype(int) % 1024).astype(np.uint16)
    q['scale'] = np.round(np.asarray(P['scale']) * 200).astype(np.uint16)
    q['spread'] = np.round(np.asarray(P['spread']) * 256).astype(np.uint16)
    return q


def _unpack(f):
    P = {k: f[k].astype(np.int64) for k in SMALL}
    P['pit'] = f['pit'].astype(bool)
    for k in ('x', 'z'):
        P[k] = np.cumsum(f[k].astype(np.int64)) / 200.0
    P['heading'] = f['heading'] / 1024 * 2 * math.pi
    P['scale'], P['spread'] = f['scale'] / 200.0, f['spread'] / 256.0
    P['y'] = np.zeros(len(P['x']))
    return {k: P[k] for k in ORDER}


def conditions(pl, P):
    """Per plant, one bit for each exclusion, race clearance and race dressing it stands in."""
    X, Z, M, L = P['x'], P['z'], pl.M, pl.city.live
    T = np.array([s.is_tree for s in pl.cat.values()])[P['sp']]
    bits = np.zeros(len(X), np.uint16)
    pts = shapely.points(X, Z)
    for i, k in enumerate(EXCLUSIONS):
        hit = np.zeros(len(X), bool)
        for kind, sel in (('tree', T), ('shrub', ~T)):
            I = np.flatnonzero(sel)
            if not len(I):
                continue
            m = float(M.mvec[kind][i])
            if k in M.fields:
                hit[I] = M.fields[k].dist(X[I], Z[I]) <= max(m, 0)
            elif len(M.geoms[k]):
                t = M.trees_idx[k][0]
                a, _ = t.query(pts[I], predicate='dwithin', distance=m) if m > 0 else t.query(pts[I], predicate='intersects')
                hit[I[a]] = True
        bits[hit] |= 1 << i
    g = Grid(L.rect, L.track['step'])
    race = g.at(L.race, X, Z)
    need = np.where(~T, 2, np.where(P['flags'] & FLAG_MEDIAN, 4, 1))  # RACE bits of export-live.ts
    bits[(race & need) > 0] |= RACE_BIT
    dress = np.zeros(L.race.shape, np.uint8)
    g.fill(dress, [q for q in (poly({'footprint': s['footprint']}) for s in L.track.get('stands', []) if s.get('footprint')) if q is not None])
    r, c = g.idx(L.dressing[:, 0], L.dressing[:, 2]); dress[r, c] = 1
    bits[T & (g.at(dress, X, Z) > 0)] |= DRESS_BIT
    return bits


def save_base(pl, path, P):
    q = _pack(P)
    Q = _unpack(q)
    np.savez_compressed(path, species=np.array(list(pl.cat)), classes=np.array(pl.city.live.doc['classes']),
                        surface=pl.city.live.at(Q['x'], Q['z']).astype(np.uint8), allowed=conditions(pl, Q), **q)


def load_base(pl, path, fresh):
    f = np.load(path)
    P, L = _unpack(f), pl.city.live
    used = set(np.unique(P['sp']).tolist())
    P['sp'] = np.array([pl.cat[str(s)].index if i in used else -1 for i, s in enumerate(f['species'])], np.int64)[P['sp']]
    X, Z, a = P['x'], P['z'], pl.area
    keep = (X >= a[0]) & (X < a[2]) & (Z >= a[1]) & (Z < a[3])
    was = np.array([L.cls.get(str(c), 255) for c in f['classes']])[f['surface']]
    moved = L.at(X, Z) != was
    ground = np.where(P['pit'], L.is_(PIT_GROUND, X, Z), L.at(X, Z, L.soft))
    new = conditions(pl, P) & ~f['allowed']
    raced = (new & (RACE_BIT | DRESS_BIT)) > 0
    is_tree = np.array([s.is_tree for s in pl.cat.values()])
    T, FT = is_tree[P['sp']], is_tree[fresh['sp']]
    for kind, reach in ((True, 6.0), (False, 3.0)):
        I = np.flatnonzero(raced & (T == kind)); F = FT == kind
        if len(I) and F.any():
            d, _ = cKDTree(np.stack([fresh['x'][F], fresh['z'][F]], 1)).query(np.stack([X[I], Z[I]], 1), distance_upper_bound=reach)
            raced[I[np.isfinite(d)]] = False
    covered = ((new & (RACE_BIT - 1)) > 0) | (moved & ~ground)
    pl.stats['base:coveredByGround'] = int((keep & covered).sum())
    pl.stats['base:clearedByRace'] = int((keep & raced & ~covered).sum())
    keep &= ~(covered | raced)
    pl.stats['base:kept'] = int(keep.sum())
    P = {k: v[keep] for k, v in P.items()}
    P['y'] = np.asarray(pl.city.ground_y(P['x'], P['z']), np.float64)
    return P
