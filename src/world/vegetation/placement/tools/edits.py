"""Final corrections over every source of trees: open streets, authored beds and crowns kept off shelters and courts."""
import math

import numpy as np
from scipy.spatial import cKDTree

from common import FLAG_HERO, FLAG_SURVEYED, heading_facing, pick, stable_unit
from planting import SRC_BED, SRC_SHRUB, SRC_SURVEY, Hash, resample


def frame(line, X, Z):
    """(along, left offset, index, P, D) of points relative to a polyline."""
    P, D, S, _ = resample(line, 1.0, 0.0)
    end = np.array(line[-1], float)
    S = np.append(S, S[-1] + np.hypot(*(end - P[-1]))); P = np.vstack([P, end]); D = np.vstack([D, D[-1]])
    rel = np.stack([X, Z], 1)
    _, k = cKDTree(P).query(rel)
    rel = rel - P[k]
    along = S[k] + (rel * D[k]).sum(1)
    left = rel[:, 0] * D[k, 1] - rel[:, 1] * D[k, 0]
    return along, left, k, P, D, S[-1]


def shaped(s, h, w):
    """Scale and spread giving height h and crown width w within believable limits."""
    sc = min(max(h / s.height, 0.55), 1.45)
    sp = w / (s.crown * sc)
    if sp < 0.6:  # trade some height for the narrower crown
        sc = max(0.55, sc * max(sp / 0.6, 0.8))
    return sc, min(max(w / (s.crown * sc), 0.6), 1.35)


def sky_limit(M, x, z, toward, share):
    """Largest crown width that leaves the middle `share` of the carriageway ahead uncovered."""
    t = np.arange(0, 45, 0.5)
    on = M.dist('road', x + toward[0] * t, z + toward[1] * t, 5) <= 0
    hit = np.flatnonzero(on[:40])
    if not len(hit):
        return 1e9
    a = hit[0]; b = a
    while b < len(t) and on[b:b + 3].any():
        b += 1
    return 2 * (t[a] + (t[b - 1] - t[a]) * (1 - share) / 2)


def open_streets(pl, cfg, rng):
    spec = list(pl.cat.values())
    R = np.array(pl.rows, float).reshape(-1, 10)
    canopy = np.array([s.family == 'canopy' for s in spec])[R[:, 0].astype(int)]
    for e in cfg:
        along, left, k, P, D, total = frame(e['line'], R[:, 1], R[:, 2])
        sel = canopy & (along >= 0) & (along <= total) & (np.abs(left) <= e['reach'])
        if e.get('side') == 'left':
            sel &= left > 0
        elif e.get('side') == 'right':
            sel &= left < 0
        I = np.flatnonzero(sel)
        # Surveyed trees claim their place first, then the ones nearest the street.
        I = I[np.lexsort((np.abs(left[I]), R[I, 8] != SRC_SURVEY))]
        kept = Hash(20.0)
        for i in I:
            r = list(pl.rows[i])
            x, z, lat = r[1], r[2], abs(left[i])
            survey = r[8] == SRC_SURVEY
            if survey and r[6] & FLAG_HERO and not e.get('heroes'):
                continue
            if i in pl.dropped:
                continue
            grp = e.get('groups')
            if (not survey or e.get('thinSurveyed')) and (lat < e.get('clear', 0) or (grp and (along[i] + e.get('phase', 0)) % (grp[0] + grp[1]) > grp[0])
                                                        or not kept.free(x, z, 0, floor=e.get('gap', 0))):
                pl.dropped.add(int(i)); pl.stats['edit:' + e['id'] + ':dropped'] += 1
                continue
            toward = (P[k[i]] - (x, z)) / max(lat, 1e-3)
            if e.get('retreat') and i not in pl.pits and not survey:  # step trunks back from the kerb
                for t in np.arange(e['retreat'], 0.9, -1.0):
                    q = np.array([x, z]) - toward * t
                    if pl.M.blocked([q[0]], [q[1]], 'tree', 0.2)[0] < 0 and not pl.near_pole(q[0], q[1])[0] and not pl.M.in_lawn([q[0]], [q[1]], 1.5)[0]:
                        x, z = r[1], r[2] = float(q[0]), float(q[1]); break
            if e.get('advance') and i not in pl.pits:  # bring trunks nearer the kerb
                for t in np.arange(e['advance'], 0.4, -0.5):
                    q = np.array([x, z]) + toward * t
                    if pl.M.blocked([q[0]], [q[1]], 'tree', 0.2)[0] < 0 and not pl.near_pole(q[0], q[1])[0]:
                        x, z = r[1], r[2] = float(q[0]), float(q[1]); break
            u = stable_unit('edit', e['id'], round(x), round(z))
            sid = spec[r[0]].id
            if 'mix' in e and (sid not in e['mix'] or e.get('remix')):
                sid = pick(e['mix'], u)
            s = pl.cat[sid]
            lo, hi = e['h']; wlo, whi = e['w']
            v = rng.random()
            h = lo + (hi - lo) * v
            w = wlo + (whi - wlo) * (0.6 * v + 0.4 * rng.random())
            if e.get('sky'):
                w = max(min(w, sky_limit(pl.M, x, z, toward, e['sky'])), e.get('wMin', 6.0))
            dw = float(pl.wall_dist([x], [z])[0])
            w = max(min(w, dw / e.get('crownClearance', pl.R['exclusions']['crownClearance']) * 2), min(w, 5.0))
            sc, sp = shaped(s, h, w)
            r[0], r[4], r[5] = s.index, sc, sp
            if not survey:
                r[6] &= ~FLAG_HERO
            pl.variant.pop(int(i), None)
            if e.get('lean') and sid in pl.R['leaners']:
                r[3] = heading_facing(*toward); pl.variant[int(i)] = s.variants - 1
            pl.rows[i] = tuple(r)
            kept.add(x, z, 0)
            pl.stats['edit:' + e['id']] += 1


def strips(pl, cfg, rng):
    """Continuous beds beside a road or path, laid from the first free ground outward."""
    M = pl.M
    R = np.array(pl.rows, float).reshape(-1, 10)
    spec = list(pl.cat.values())
    under = ~np.array([s.is_tree for s in spec])[R[:, 0].astype(int)]
    for e in cfg:
        sign = 1 if e['side'] == 'left' else -1
        P, D, S, _ = resample(e['line'], e.get('step', 0.5))
        D = np.stack([np.convolve(np.pad(D[:, c], 3, mode='edge'), np.ones(7) / 7, 'valid') for c in (0, 1)], 1)
        D /= np.linalg.norm(D, axis=1, keepdims=True)
        N = np.stack([D[:, 1], -D[:, 0]], 1) * sign
        offs = np.arange(0, e.get('search', 16), 0.25)
        Q = P[:, None] + N[:, None] * offs[None, :, None]
        fx, fz = Q[..., 0].ravel(), Q[..., 1].ravel()
        free = (M.blocked(fx, fz, 'shrub', 0.05) < 0) & ~M.in_lawn(fx, fz, 1.0)
        if e.get('skipMedian') and pl.city.live:
            free &= ~pl.city.live.is_(['median'], fx, fz)
        pave = np.zeros_like(free)
        soft = tuple(e.get('planter', ()))  # paved surfaces this bed may take over
        if soft:
            pave = ~free & (M.blocked(fx, fz, 'shrub', 0.05, ignore=soft) < 0) & ~M.in_lawn(fx, fz, 1.0)
        free, pave = free.reshape(Q.shape[:2]), pave.reshape(Q.shape[:2])
        usable = free | pave
        if e.get('replace'):
            along, left, _, _, _, total = frame(e['line'], R[:, 1], R[:, 2])
            gone = under & (along > 0) & (along < total) & (left * sign > 0) & (left * sign < e['replace'])
            pl.dropped.update(np.flatnonzero(gone).tolist())
        last, segs = {}, {}
        for j in range(len(P)):
            hit = np.flatnonzero(usable[j])
            if not len(hit):
                continue
            for n, (depth, mix, hlo, hhi) in enumerate(e['layers']):
                o = hit[0] + int(round(depth / 0.25))
                if o >= len(offs) or not usable[j, o]:
                    continue
                x, z = Q[j, o]
                sid = pick(mix, rng.random() if e.get('mixed') else stable_unit('strip', e['id'], n, int(S[j] // e.get('run', 24))))
                s = pl.cat[sid]
                sc = min(max((hlo + (hhi - hlo) * rng.random()) / s.height, 0.4), 1.8)
                if s.length:
                    prev = segs.get(n)
                    if prev is not None and math.hypot(x - prev[0], z - prev[1]) < s.length * sc * 0.97:
                        continue
                    half = s.length * sc * 0.35
                    ends = np.array([[x, z]]) + D[j] * np.array([[-half], [half]])
                    if (M.blocked(ends[:, 0], ends[:, 1], 'shrub', -0.1, ignore=soft) >= 0).any():
                        continue
                    segs[n] = (x, z)
                    head, src, sp = heading_facing(*(-N[j])), SRC_BED, 1.0
                else:
                    if S[j] - last.get(n, -99) < s.crown * sc * 0.6:
                        continue
                    last[n] = S[j]
                    head, src, sp = None, SRC_SHRUB, 1.3
                if pave[j, o]:
                    pl.pits.add(len(pl.rows))
                pl.emit(sid, float(x), float(z), head, sc, sp, 0, 0, src, 5.0)
                pl.stats['strip:' + e['id']] += 1


def keep_clear(pl):
    """Shrink crowns that would cut through MRT shelters or hang over sports courts."""
    ex = pl.R['exclusions']
    spec = list(pl.cat.values())
    R = np.array(pl.rows, float).reshape(-1, 10)
    T = np.flatnonzero(np.array([s.is_tree for s in spec])[R[:, 0].astype(int)])
    lim = np.minimum(pl.M.exit_dist(R[T, 1], R[T, 2]) / ex['exitCrown'], pl.M.court_dist(R[T, 1], R[T, 2]) / ex['courtCrown']) * 2
    for i, w in zip(T, lim):
        r = list(pl.rows[i]); s = spec[r[0]]
        if s.crown * r[4] * r[5] <= w or i in pl.dropped:
            continue
        hero = (r[6] & (FLAG_HERO | FLAG_SURVEYED)) == (FLAG_HERO | FLAG_SURVEYED)
        if hero:
            continue
        sc, sp = shaped(s, s.height * r[4], w)
        if s.crown * sc * sp > w * 1.1:
            sc = max(0.55, w / (s.crown * 0.6))
            if s.crown * sc * 0.6 > w * 1.25 and r[8] != SRC_SURVEY:
                pl.dropped.add(int(i)); pl.stats['clearDropped'] += 1
                continue
            sp = 0.6
        r[4], r[5] = sc, sp
        pl.rows[i] = tuple(r); pl.variant.pop(int(i), None)
        pl.stats['clearShrunk'] += 1


def apply_edits(pl, cfg):
    rng = np.random.default_rng(53)
    open_streets(pl, cfg.get('open', []), rng)
    strips(pl, cfg.get('strips', []), rng)
