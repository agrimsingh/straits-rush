"""Rules that apply over the whole city once the generated planting stands (rules.json "crowns", "quays", "edges")."""
import cv2
import numpy as np
from scipy.spatial import cKDTree

from common import FLAG_HERO, FLAG_MEDIAN, inside, pick, stable_unit
from edits import shaped
from live import xz
from masks import GREEN_KINDS, road_level
from planting import SRC_AREA, SRC_MASS, SRC_MEDIAN, SRC_ROAD, SRC_SHRUB, Hash, resample

PUBLIC = ('trunk', 'primary', 'secondary', 'tertiary')


def _rows(pl):
    return np.array(pl.rows, float).reshape(-1, 10)


def _trees(pl, R):
    spec = list(pl.cat.values())
    T = np.flatnonzero(np.array([s.is_tree for s in spec])[R[:, 0].astype(int)])
    return T[~np.isin(T, list(pl.dropped))]


def _occupancy(pl, R):
    spec, occ = list(pl.cat.values()), Hash(20.0)
    for i in _trees(pl, R):
        occ.add(R[i, 1], R[i, 2], spec[int(R[i, 0])].crown * R[i, 4] * R[i, 5])
    return occ


def _off_race(pl, X, Z, clear=1.5):
    L = pl.city.live
    if getattr(pl, 'routes', None):
        return pl.routes.race(X, Z) > clear
    c = np.clip(((X - L.rect[0]) / L.track['step']).astype(int), 0, L.race.shape[1] - 1)
    r = np.clip(((Z - L.rect[1]) / L.track['step']).astype(int), 0, L.race.shape[0] - 1)
    return L.race[r, c] == 0


def _in_area(pl, X, Z):
    a = pl.area
    return (X >= a[0]) & (X < a[2]) & (Z >= a[1]) & (Z < a[3])


def junctions(pl):
    """(x, z, radius) of junctions between public streets."""
    cfg = pl.R['crowns']['junction']
    J = np.array([(j['x'], j['z']) for j in pl.city.live.doc.get('junctions', []) if j['arms'] >= 3]).reshape(-1, 2)
    if not len(J):
        return np.zeros((0, 3))
    kd = cKDTree(J)
    names, half = [set() for _ in J], np.zeros(len(J))
    for e in pl.city.roads:
        if e.get('class') not in PUBLIC + ('residential',) or road_level(e) != 'grade' or e.get('link') or len(e['points']) < 2:
            continue
        for p in (e['points'][0], e['points'][-1]):
            for i in kd.query_ball_point(p, 25):
                names[i].add(e.get('name') or '')
                if e['class'] in PUBLIC:
                    half[i] = max(half[i], (e.get('width') or 6) / 2)
    keep = np.array([len(n - {''}) >= 2 for n in names]) & (half > 0)
    return np.column_stack([J[keep], np.minimum(half[keep] + cfg['clear'], cfg['max'])])


def tame_crowns(pl):
    """Keep generated crowns in proportion to the street they stand on, and junction corners open."""
    cfg, M = pl.R['crowns'], pl.M
    spec = list(pl.cat.values())
    R = _rows(pl)
    T = _trees(pl, R)
    T = T[np.array([spec[int(R[i, 0])].family == 'canopy' for i in T], bool) & np.isin(R[T, 8], (SRC_ROAD, SRC_MEDIAN, SRC_AREA, SRC_MASS))]
    if not len(T):
        return
    X, Z = R[T, 1], R[T, 2]
    d = M.dist('road', X, Z, 40)
    J = junctions(pl)
    corner = np.zeros(len(T), bool)
    if len(J):
        dj, k = cKDTree(J[:, :2]).query(np.stack([X, Z], 1), k=min(3, len(J)))
        corner = (dj.reshape(len(T), -1) < J[k.reshape(len(T), -1), 2]).any(1) & (d < cfg['junction']['fromKerb'])
    for i, dist, c in zip(T.tolist(), d, corner):
        r = list(pl.rows[i]); s = spec[r[0]]
        if c:
            pl.dropped.add(i); pl.stats['crowns:cornerCleared'] += 1
            continue
        rule = pl.district(r[1], r[2]).get('crowns', {})
        base, gain = rule.get('atKerb', cfg['atKerb']), rule.get('perMetre', cfg['perMetre'])
        if r[6] & FLAG_MEDIAN:
            base = rule.get('median', cfg['median'])
        lim = min(base + gain * dist, rule.get('max', cfg['max']))
        if r[6] & FLAG_HERO:
            lim *= cfg['hero']
        lim *= 0.9 + 0.2 * stable_unit('tame', round(r[1]), round(r[2]))
        w = s.crown * r[4] * r[5]
        hmax = rule.get('height', cfg['height']) + cfg['heightPerMetre'] * dist
        h = s.height * r[4]
        if w <= lim and h <= hmax:
            continue
        h2 = min(h, hmax) * max(cfg['minHeightShare'], (min(w, lim) / w) ** 0.5)
        r[4], r[5] = shaped(s, h2, min(w, lim))
        if s.crown * r[4] * r[5] > lim * 1.15 and s.id == 'rain-tree':  # too broad even at its smallest
            s = pl.cat[cfg['narrower']]
            r[0] = s.index; r[4], r[5] = shaped(s, h2, lim); pl.variant.pop(i, None)
        pl.rows[i] = tuple(r)
        pl.stats['crowns:tamed'] += 1


def plant_quays(pl):
    """Small trees in pits along paved waterfronts, where no soft ground carries them."""
    cfg, M, L = pl.R['quays'], pl.M, pl.city.live
    rng = np.random.default_rng(211)
    water = (cv2.resize(M.fields['water'].hit, (M.grid.w, M.grid.h), interpolation=cv2.INTER_NEAREST) > 0).astype(np.uint8)
    # Only open water counts: rivers and the bay, not ponds.
    _, lab, st, _ = cv2.connectedComponentsWithStats(water, connectivity=4)
    big = np.flatnonzero(st[:, cv2.CC_STAT_AREA] > cfg['minWater']); big = big[big > 0]
    water = np.isin(lab, big).astype(np.uint8)
    shore = cv2.distanceTransform(1 - water, cv2.DIST_L2, 3)
    rr, cc = np.nonzero((shore >= cfg['inset'][0]) & (shore <= cfg['inset'][1]))
    X, Z = M.grid.x0 + cc + 0.5, M.grid.z0 + rr + 0.5
    keep = _in_area(pl, X, Z) & L.is_(['path', 'plaza', 'open', 'sidewalk'], X, Z) & ~pl.is_owned(X, Z) & _off_race(pl, X, Z)
    keep &= (M.grid.at(M.droad, X, Z) > 5) & (M.grid.at(M.dbuild, X, Z) >= cfg['fromWall'])
    X, Z = X[keep], Z[keep]
    # Runs of planting with open stretches between.
    g = cfg['group']
    keep = np.array([stable_unit('quay', int((x + z) // g), int((x - z) // g)) < cfg['fill'] for x, z in zip(X, Z)], bool)
    X, Z = X[keep], Z[keep]
    if not len(X):
        return
    ok = (M.blocked(X, Z, 'tree', 0.3, ignore=('path', 'plaza')) < 0) & ~pl.near_pole(X, Z) & ~M.in_lawn(X, Z, 3.0)
    # A promenade: there is a walk or paving within reach.
    ok &= (M.dist('path', X, Z, 12) < 10) | (M.dist('plaza', X, Z, 12) < 6)
    order = np.flatnonzero(ok); rng.shuffle(order)
    occ = _occupancy(pl, _rows(pl))
    mix = pl.mix(cfg['mix'])
    for i in order:
        x, z = float(X[i]), float(Z[i])
        gap = cfg['spacing'] * (0.8 + 0.5 * rng.random())
        if not occ.free(x, z, 0, floor=gap):
            continue
        sid = pick(mix, rng.random()); s = pl.cat[sid]
        u = rng.random()
        h = cfg['h'][0] + (cfg['h'][1] - cfg['h'][0]) * u
        dw = float(pl.wall_dist([x], [z])[0])
        w = min(cfg['w'][0] + (cfg['w'][1] - cfg['w'][0]) * (0.6 * u + 0.4 * rng.random()), dw / cfg['crownClearance'] * 2)
        sc, sp = shaped(s, h, w)
        occ.add(x, z, s.crown * sc * sp)
        pl.pits.add(len(pl.rows))
        pl.emit(sid, x, z, None, sc, sp, 0, 0, SRC_AREA, 1.5)
        pl.stats['quayTrees'] += 1


def _shrub(pl, socc, occ, sid, x, z, scale, rank, prio, spread=1.1):
    s = pl.cat[sid]; dia = s.crown * scale
    if not inside(x, z, pl.area) or not socc.free(x, z, dia, 0.65, 0.8) or not occ.free(x, z, 0, floor=1.0):
        return False
    socc.add(x, z, dia * 0.9)
    pl.emit(sid, float(x), float(z), None, scale, spread, 0, rank, SRC_SHRUB, prio)
    return True


def plant_edges(pl):
    """Beds along walks and building fronts in green space, trees beside pedestrian lanes, and drifts in open turf."""
    cfg, M, L = pl.R['edges'], pl.M, pl.city.live
    rng = np.random.default_rng(307)
    R = _rows(pl)
    spec = list(pl.cat.values())
    occ = _occupancy(pl, R)
    socc = Hash(8.0)
    for i, r in enumerate(pl.rows):
        if not spec[r[0]].is_tree and i not in pl.dropped:
            socc.add(r[1], r[2], 1.2)
    kinds = [GREEN_KINDS.index(k) for k in cfg['kinds']]

    def free(X, Z, what='shrub'):
        ok = _in_area(pl, X, Z) & L.at(X, Z, L.soft) & ~pl.shrubs_off(X, Z) & _off_race(pl, X, Z, 1.0)
        I = np.flatnonzero(ok)
        if len(I):
            ok[I] = (M.blocked(X[I], Z[I], what, 0.15) < 0) & ~M.in_lawn(X[I], Z[I], 1.5)
        return ok

    def mix_at(x, z, default):
        return pl.mix(pl.district(x, z).get('shrubMix') or default)

    pts, lanes = [], []
    for w in L.doc.get('walks', []):
        if w['grade'] != 'ground' or w.get('covered') or w['owner'] == 'none' or w['kind'] not in cfg['walks'] or len(w['pts']) < 6:
            continue
        P, D, S, _ = resample(xz(w['pts']), cfg['step'])
        if not len(P):
            continue
        lane = w['kind'] == 'pedestrian' and bool(w.get('name'))
        N = np.stack([D[:, 1], -D[:, 0]], 1)
        for sign in (1, -1):
            run = np.array([stable_unit('edge', w['id'], sign, int(s // cfg['run'])) for s in S])
            on = run < (cfg['laneCover'] if lane else cfg['cover'])
            for depth in cfg['depths']:
                Q = P[on] + N[on] * sign * (w['width'] / 2 + depth + rng.random(on.sum()) * 0.5)[:, None]
                pts.append(np.column_stack([Q, np.full(len(Q), depth), np.full(len(Q), float(lane))]))
            if lane:
                lanes.append(P[::cfg['laneEvery']] + N[::cfg['laneEvery']] * sign * (w['width'] / 2 + 1.8))
    if lanes:
        Q = np.concatenate(lanes)
        Q = Q[free(Q[:, 0], Q[:, 1], 'tree')]
        Q = Q[~pl.near_pole(Q[:, 0], Q[:, 1]) & ~pl.is_owned(Q[:, 0], Q[:, 1])]
        mix = pl.mix(cfg['laneMix'])
        for (x, z), dw in zip(Q.tolist(), pl.wall_dist(Q[:, 0], Q[:, 1])):
            if not occ.free(x, z, 0, floor=cfg['laneGap']):
                continue
            sid = pick(mix, rng.random()); s = pl.cat[sid]
            f = pl.fit(sid, *pl.size(sid), dw, key=(int(x // 20), int(z // 20)), cc=0.4)
            if f:
                sid, sc, sp = f
                occ.add(x, z, pl.cat[sid].crown * sc * sp)
                pl.emit(sid, x, z, None, sc, sp, 0, 0, SRC_AREA, 1.0)
                pl.stats['laneTrees'] += 1
    if pts:
        Q = np.concatenate(pts)
        X, Z = Q[:, 0], Q[:, 1]
        Q = Q[(np.isin(M.kind_at(X, Z), kinds) | (Q[:, 3] > 0)) & (M.grid.at(M.droad, X, Z) > 6)]
        Q = Q[free(Q[:, 0], Q[:, 1])]
        for x, z, depth, lane in Q.tolist():
            front = depth == cfg['depths'][0]
            m = pl.mix(cfg['front']) if front else mix_at(x, z, cfg['back'])
            sid = pick(m, stable_unit('em', int(x // 8), int(z // 8), front) if rng.random() < 0.45 else rng.random())
            if _shrub(pl, socc, occ, sid, x, z, 0.9 + 0.4 * rng.random(), 1 if front else 2, 0.75 if lane else 0.6):
                pl.stats['edgeShrubs'] += 1

    # Planting along the foot of buildings that face open green.
    g = M.grid
    band = (M.dbuild >= cfg['wall'][0]) & (M.dbuild <= cfg['wall'][1]) & np.isin(M.kind, kinds) & (M.hard == 0)
    rr, cc = np.nonzero(band)
    pickd = rng.random(len(rr)) < cfg['wallShare']
    X, Z = g.x0 + cc[pickd] + rng.random(pickd.sum()), g.z0 + rr[pickd] + rng.random(pickd.sum())
    on = np.array([stable_unit('wall', int(x // 20), int(z // 20)) < cfg['wallCover'] for x, z in zip(X, Z)], bool)
    X, Z = X[on], Z[on]
    ok = free(X, Z)
    for x, z in zip(X[ok].tolist(), Z[ok].tolist()):
        if _shrub(pl, socc, occ, pick(mix_at(x, z, cfg['back']), rng.random()), x, z, 0.9 + 0.45 * rng.random(), 2, 0.55):
            pl.stats['wallShrubs'] += 1

    # Loose drifts of grasses across large open turf.
    D = cfg['drifts']
    open_ = np.array([False] + [(it.get('areaM2') or 0) >= D['minArea'] and (it.get('canopyCover') if it.get('canopyCover') is not None else 1) <= D['maxCover']
                                and not it.get('name') for it in M.sites[1:]])
    x0, z0, x1, z1 = pl.area
    gx, gz = np.meshgrid(np.arange(x0, x1, D['step']), np.arange(z0, z1, D['step']))
    X = (gx + rng.random(gx.shape) * D['step']).ravel(); Z = (gz + rng.random(gz.shape) * D['step']).ravel()
    wave = np.sin(X / 17 + 1.4 * np.sin(Z / 23)) * np.sin(Z / 19 + 1.2 * np.sin(X / 29))
    keep = open_[g.at(M.site, X, Z)] & np.isin(M.kind_at(X, Z), kinds) & (wave > D['wave']) & (rng.random(len(X)) < D['share'])
    X, Z = X[keep], Z[keep]
    ok = free(X, Z) & (M.dist('path', X, Z, 10) > 3) & (g.at(M.droad, X, Z) > 6)
    m = pl.mix(D['mix'])
    for x, z in zip(X[ok].tolist(), Z[ok].tolist()):
        sid = pick(m, stable_unit('drift', int(x // 12), int(z // 12)) if rng.random() < 0.5 else rng.random())
        if _shrub(pl, socc, occ, sid, x, z, 0.8 + 0.5 * rng.random(), 2, 0.5, 1.3):
            pl.stats['driftPlants'] += 1


def apply_citywide(pl):
    if not pl.city.live:
        return
    tame_crowns(pl)
    plant_quays(pl)
    plant_edges(pl)
