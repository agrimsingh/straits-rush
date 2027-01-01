"""Closes gaps inside measured canopy in the regions seen from afar (corridor.json "masses")."""
import math

import cv2
import numpy as np
import shapely
from shapely.geometry import Polygon, box

from common import BAKE_AREA, pick, stable_unit
from masks import GREEN_KINDS
from planting import SRC_AREA, SRC_MASS, Hash


def regions(M, cfg):
    for m in cfg:
        if 'site' in m:
            g = shapely.union_all([q for _, q, it in M.green if it.get('name') in m['site']])
        elif m.get('city'):
            g = box(*BAKE_AREA)
        else:
            g = Polygon(m['poly'])
        if not g.is_empty:
            yield m, g


class Groves:
    """Where generated trees may stand in each region: on measured canopy, off paths and courts."""

    def __init__(self, pl, cfg):
        M = self.M = pl.M
        c = M.cgrid
        self.regs = list(regions(M, cfg))
        self.idx = c.empty()
        self.field = np.zeros((c.h, c.w), np.float32)
        need, path, court = [0.0], [0.0], [0.0]
        for n, (m, g) in enumerate(self.regs, 1):
            mask = c.fill(c.empty(), [g]) > 0
            if m.get('city'):  # fills whatever the named regions leave
                mask &= self.idx == 0
            f = cv2.GaussianBlur(M.measured, (0, 0), m.get('smooth', 4.0) / c.step)
            self.idx[mask] = n
            self.field[mask] = f[mask]
            need.append(m.get('minCover', 0.4))
            path.append(m.get('fromPath', 0.0))
            court.append(m.get('fromCourt', 5.0))
        self.need, self.path, self.court = np.array(need), np.array(path), np.array(court)
        pl.grove_ok, pl.grove_settle = self.ok, self.settle

    def at(self, x, z):
        return self.M.cgrid.at(self.idx, np.atleast_1d(x), np.atleast_1d(z))

    def settle(self, x, z):
        """Move detected trees off path edges to the nearest spot that keeps the region's clearance."""
        x, z = np.array(x, float), np.array(z, float)
        n = self.at(x, z)
        I = np.flatnonzero(self.path[n] > 0)
        if not len(I):
            return x, z
        I = I[(self.M.dist('path', x[I], z[I], 10) < self.path[n[I]]) & (self.M.cgrid.at(self.field, x[I], z[I]) >= self.need[n[I]])]
        x0, z0 = x[I].copy(), z[I].copy()
        todo = np.ones(len(I), bool)
        for r in (1.5, 3.0, 4.5, 6.0):
            for a in np.linspace(0, 2 * math.pi, 12, endpoint=False):
                J = np.flatnonzero(todo)
                if not len(J):
                    return x, z
                cx, cz = x0[J] + r * math.cos(a), z0[J] + r * math.sin(a)
                f = self.ok(cx, cz) & (self.M.blocked(cx, cz, 'tree', 0.1) < 0)
                x[I[J[f]]], z[I[J[f]]] = cx[f], cz[f]; todo[J[f]] = False
        return x, z

    def ok(self, x, z, road=False):
        x, z = np.atleast_1d(x).astype(float), np.atleast_1d(z).astype(float)
        n = self.at(x, z)
        out = np.ones(len(x), bool)
        I = np.flatnonzero(n)
        if not len(I):
            return out
        X, Z, N = x[I], z[I], n[I]
        good = self.M.court_dist(X, Z) >= self.court[N]
        if not road:
            good &= self.M.cgrid.at(self.field, X, Z) >= self.need[N]
            if self.path[N].any():
                good &= self.M.dist('path', X, Z, 10) >= self.path[N]
        out[I] = good
        return out


def fill_masses(pl, groves):
    M, rng = pl.M, np.random.default_rng(91)
    spec = list(pl.cat.values())
    R = np.array(pl.rows, float).reshape(-1, 10)
    reg = groves.at(R[:, 1], R[:, 2])
    # Broaden the crowns already standing in these regions.
    broad = np.array([s.family == 'canopy' for s in spec])[R[:, 0].astype(int)] & (R[:, 8] == SRC_AREA)
    for n, (m, g) in enumerate(groves.regs, 1):
        I = np.flatnonzero(broad & (reg == n))
        dw = pl.wall_dist(R[I, 1], R[I, 2])
        for i, w in zip(I, dw):
            r = list(pl.rows[i])
            f = pl.fit(spec[r[0]].id, min(r[4] * m.get('grow', 1.08), max(r[4], 1.4)), max(r[5], min(r[5] * m.get('widen', 1.2), 1.32)), w,
                       allow_swap=False, floor_spread=min(r[5], .8))
            if f:
                r[4], r[5] = f[1], f[2]; r[7] = 0
                pl.rows[i] = tuple(r); R[i, 4:6] = r[4], r[5]
    # Existing cover, kept apart from pl.occ so that small palms don't hold a gap open.
    cover = Hash(20.0)
    for r in R:
        s = spec[int(r[0])]
        if s.is_tree:
            cover.add(r[1], r[2], s.crown * r[4] * r[5] * (0.6 if s.kind == 'palm' else 1.0))
    open_kinds = [GREEN_KINDS.index(k) for k in ('flowerbed', 'wetland', 'cemetery', 'golf')]
    A = pl.R['areas']
    for n, (m, g) in enumerate(groves.regs, 1):
        x0, z0, x1, z1 = g.bounds
        st = 3.0
        gx, gz = np.meshgrid(np.arange(x0, x1, st), np.arange(z0, z1, st))
        X = (gx + rng.random(gx.shape) * st).ravel(); Z = (gz + rng.random(gz.shape) * st).ravel()
        a = pl.area
        keep = (groves.at(X, Z) == n) & (X >= a[0]) & (X < a[2]) & (Z >= a[1]) & (Z < a[3])
        kind = M.kind_at(X, Z)
        keep &= ~np.isin(kind, open_kinds) & (M.grid.at(M.droad, X, Z) >= m.get('fromRoad', 4)) & (M.grid.at(M.dbuild, X, Z) >= 4)
        if 'kinds' in m:
            keep &= np.isin(kind, [GREEN_KINDS.index(k) for k in m['kinds']])
        X, Z = X[keep], Z[keep]
        if not len(X):
            continue
        ok = groves.ok(X, Z)
        X, Z = X[ok], Z[ok]
        if not len(X):
            continue
        ok = (M.blocked(X, Z, 'tree', 0.3) < 0) & ~M.in_lawn(X, Z, 3.0) & ~pl.near_pole(X, Z) & ~pl.is_owned(X, Z)
        dw = pl.wall_dist(X, Z)
        ev = M.cgrid.at(groves.field, X, Z)
        chm = M.cgrid.at(M.chm_max, X, Z)
        site = M.grid.at(M.site, X, Z)
        cellw = m.get('cell', 40)
        # Densest measured canopy first, so groves grow outward from their cores.
        order = np.flatnonzero(ok)
        order = order[np.argsort(-(ev[order] + 0.5 * rng.random(len(order))))]
        for i in order:
            x, z = float(X[i]), float(Z[i])
            if not cover.free(x, z, 0, floor=5.0):
                continue
            cell = (int((x + 12 * math.sin(z / 23)) // cellw), int((z + 12 * math.sin(x / 29)) // cellw))
            over = (pl.site_rules[site[i]] or {}).get('_over') or {}
            mix = pl.mix(over['mix']) if 'mix' in over and (over.get('ownMix') or m.get('city')) else m['mix']
            if m.get('city') and 'mix' not in over:
                mix = pl.mix(pl.district(x, z).get('areaMix') or m['mix'])
            sid = pick(mix, stable_unit('mass', m['id'], *cell) if rng.random() < pl.R['variety']['group'] else rng.random())
            s = pl.cat[sid]
            if s.family == 'canopy':
                lo, hi, sp = m.get('forms', {}).get(sid, m['form'])
                u = rng.random()
                if chm[i] > 3:  # lean on the measured height
                    u = 0.5 * u + 0.5 * min(max((chm[i] * A['chmGain'] + A['chmBias'] - 8) / 10, 0), 1)
                sc = min(max((lo + (hi - lo) * u) / s.height, .6), 1.4)
                sp *= .92 + .16 * rng.random()
            else:
                sc, sp = pl.size(sid)
            f = pl.fit(sid, sc, sp, dw[i], allow_swap=False, floor_spread=.8)
            if not f:
                continue
            sid, sc, sp = f
            d = s.crown * sc * sp
            if not cover.free(x, z, d, m.get('pack', .6), 5.0) or not pl.occ.free(x, z, 0, floor=3.5):
                continue
            cover.add(x, z, d); pl.occ.add(x, z, d, 4)
            pl.emit(sid, x, z, None, sc, sp, 0, 0, SRC_MASS, 0.9)
            pl.stats['mass:' + m['id']] += 1
