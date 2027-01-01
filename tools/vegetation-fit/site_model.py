"""Route frames and the ground beside each race route."""
import json, os, zlib
import numpy as np
from scipy.spatial import cKDTree
from scipy import ndimage
from shapely.geometry import Point, Polygon, LineString
from shapely import contains_xy


def rng_of(v, default=None):
    if isinstance(v, (int, float)) and not isinstance(v, bool):
        return (float(v), float(v))
    if isinstance(v, list) and len(v) == 2:
        return (float(v[0]), float(v[1]))
    return default


def mid(r):
    return (r[0] + r[1]) / 2


def seed_of(*a):
    return zlib.crc32('|'.join(map(str, a)).encode()) & 0x7fffffff


def u01(*a):
    return (seed_of(*a) % 100000) / 100000.0


def num(v, d=None):
    return float(v) if v not in ('', None) else d


class Route:
    def __init__(self, rows, length, loop):
        a = np.array(rows, float)
        self.s, self.p, self.y, self.l, self.r = a[:, 0], a[:, [1, 3]], a[:, 2], a[:, 4], a[:, 5]
        self.L, self.loop = length, loop
        t = np.gradient(self.p, axis=0)
        self.t = t / np.maximum(np.linalg.norm(t, axis=1, keepdims=True), 1e-9)
        self.kd = cKDTree(self.p)

    def wrap(self, s):
        return s % self.L if self.loop else min(max(s, 0.0), self.L)

    def frame(self, s):
        s = self.wrap(s)
        i = int(np.clip(np.searchsorted(self.s, s) - 1, 0, len(self.s) - 2))
        f = np.clip((s - self.s[i]) / max(self.s[i + 1] - self.s[i], 1e-9), 0, 1)
        p = self.p[i] * (1 - f) + self.p[i + 1] * f
        t = self.t[i] * (1 - f) + self.t[i + 1] * f
        t = t / np.linalg.norm(t)
        return p, t, self.l[i] * (1 - f) + self.l[i + 1] * f, self.r[i] * (1 - f) + self.r[i + 1] * f, self.y[i] * (1 - f) + self.y[i + 1] * f

    def at(self, s, side, off):
        p, t, l, r, _ = self.frame(s)
        n = np.array([t[1], -t[0]])
        return p + n * (l + off) if side == 'left' else p - n * (r + off)

    def project(self, pts):
        pts = np.atleast_2d(pts)
        d, i = self.kd.query(pts)
        e = pts - self.p[i]
        t = self.t[i]
        along = (e * t).sum(1)
        lat = t[:, 1] * e[:, 0] - t[:, 0] * e[:, 1]
        off = d - np.where(lat > 0, self.l[i], self.r[i])
        return self.s[i] + along, lat > 0, off


class World:
    def __init__(self, d, track, crowds=None):
        w = self.w = json.load(open(f'{d}/{track}.json'))
        self.x0, self.z0, W, H = w['rect']
        self.W, self.H = W, H
        N = W * H
        b = np.fromfile(f'{d}/{track}.bin', np.uint8)
        self.cls, self.f, self.roof = (b[k * N:(k + 1) * N].reshape(H, W) for k in range(3))
        self.h = b[3 * N:].view(np.int16).reshape(H, W) / 100.0
        self.route = Route(w['main'], w['length'], w['loop'])
        C = {c: i for i, c in enumerate(w['classes'])}
        F = w['flags']
        valid = (self.f & F['valid']) > 0
        self.valid = valid
        water = ((self.f & F['water']) > 0) | (self.cls == C['water'])
        bld = ((self.f & F['building']) > 0) | (self.roof > 2)
        self.bld = bld
        self.dbld = ndimage.distance_transform_edt(~bld)
        jj, ii = np.nonzero(valid)
        pts = np.stack([ii + self.x0 + 0.5, jj + self.z0 + 0.5], 1)
        # Gap to any racing surface near ground level.
        gap = np.full((H, W), 99.0)
        ry = np.zeros((H, W))
        g = self.h[jj, ii]
        best = np.full(len(ii), 99.0)
        besty = np.zeros(len(ii))
        for rows in [w['main']] + [br['rows'] for br in w['branches']]:
            a = np.array(rows, float)
            if len(a) < 2:
                continue
            # densify
            seg = np.linalg.norm(np.diff(a[:, [1, 3]], axis=0), axis=1)
            cum = np.concatenate([[0], np.cumsum(seg)])
            q = np.arange(0, cum[-1] + 0.5, 1.0)
            a = np.stack([np.interp(q, cum, a[:, k]) for k in range(6)], 1)
            t = np.gradient(a[:, [1, 3]], axis=0)
            dist, k = cKDTree(a[:, [1, 3]]).query(pts)
            e = pts - a[k][:, [1, 3]]
            left = t[k, 1] * e[:, 0] - t[k, 0] * e[:, 1] > 0
            gp = dist - np.where(left, a[k, 4], a[k, 5])
            gp = np.where((a[k, 2] - g > 14) | (g - a[k, 2] > 6), 99.0, gp)
            m = gp < best
            best[m], besty[m] = gp[m], a[k, 2][m]
        gap[jj, ii], ry[jj, ii] = best, besty
        self.gap, self.ry = gap, ry

        def paint(geoms):
            m = np.zeros((H, W), bool)
            for gm in geoms:
                if gm.is_empty:
                    continue
                a0, b0, a1, b1 = gm.bounds
                i0, i1 = max(0, int(a0 - self.x0)), min(W, int(a1 - self.x0) + 2)
                j0, j1 = max(0, int(b0 - self.z0)), min(H, int(b1 - self.z0) + 2)
                if i0 >= i1 or j0 >= j1:
                    continue
                X, Z = np.meshgrid(np.arange(i0, i1) + self.x0 + 0.5, np.arange(j0, j1) + self.z0 + 0.5)
                m[j0:j1, i0:i1] |= contains_xy(gm, X, Z)
            return m

        crowd, signs, props = [], [], []
        for a in w['spectators']:
            if len(a['footprint']) >= 3:
                crowd.append(Polygon(a['footprint']).buffer(0.3))
            for r in a['rows']:
                q = [(p[0], p[2]) for p in r]
                if q:
                    crowd.append((LineString(q) if len(q) > 1 else Point(q[0])).buffer(0.8))
        for p in w['footprints']:
            (signs if p.get('kind') in ('sign', 'flag') else props).append(Point(p['x'], p['z']).buffer(max(p['r'], 0.6)))
        edge = w['edge'] or {}
        for p in edge.get('posts') or []:
            (signs if p.get('sign') else props).append(Point(p['x'], p['z']).buffer(max(p['r'], 0.6)))
        for p in edge.get('taken') or []:
            props.append(Point(p['x'], p['z']).buffer(p['r']))
        for br in edge.get('barriers') or []:
            q = [(p[0], p[2]) for p in br['points']]
            if len(q) > 1:
                props.append(LineString(q).buffer(0.6))
        for c in w['clearings']:
            q = [(p[0], p[2]) for p in c['corridor']]
            if len(q) > 1:
                props.append(LineString(q).buffer(max(c['halfWidth'], 0.6)))
        for ft in w['features']:
            k = ft['kind']
            if k in ('sign', 'gantry', 'erp'):
                signs.append(Point(ft['x'], ft['z']).buffer(1.0 if k == 'sign' else 3))
            elif k in ('busStop', 'taxiStand', 'mrtEntrance', 'linkway', 'lift'):
                props.append(Point(ft['x'], ft['z']).buffer(4 if k != 'mrtEntrance' else 7))
            elif k in ('lamp', 'cabinet', 'bench', 'bikeParking', 'bin', 'hydrant', 'barrierGate'):
                props.append(Point(ft['x'], ft['z']).buffer(0.8))
        self.live_crowd = 0
        self.live = None
        live_block = np.zeros((H, W), bool)
        if crowds and os.path.exists(f'{crowds}/{track}.json'):
            cd = self.live = json.load(open(f'{crowds}/{track}.json'))
            live_block.flat[np.array(cd.get('blocked', []), int)] = True
            self.live_crowd = len(cd['fans'])
            crowd += [Point(x, z).buffer(0.8) for x, y, z in cd['fans']]
            signs += [Point(x, z).buffer(max(r, 0.8)) for x, z, r in cd['signs']]
        over = []
        for e in w['overhead']:
            a = np.array(e['pts']).reshape(-1, 3)
            if len(a) > 1:
                over.append(LineString(a[:, [0, 2]]).buffer(e['width'] / 2))
        for st in w['structures']:
            if st.get('deck') and len(st['deck']) >= 6:
                over.append(Polygon(np.array(st['deck']).reshape(-1, 2)).buffer(0))
        self.crowd, self.signs, self.props, self.over = paint(crowd), paint(signs), paint(props), paint(over)
        self.dcrowd = ndimage.distance_transform_edt(~self.crowd)
        self.dsign = ndimage.distance_transform_edt(~self.signs)
        self.dprop = ndimage.distance_transform_edt(~self.props)
        dress = (self.f & F['dressing']) > 0
        hard = ~valid | water | bld | np.isin(self.cls, [C['road'], C['parking']])
        self.hard = hard
        self.tree_ok = ~hard & ((self.f & F['noTrees']) == 0) & ~live_block & ~dress & ~self.over & (gap > 2.5) & (self.dbld > 1.5) \
            & (self.dcrowd > 1.5) & (self.dsign > 2.5) & (self.dprop > 0.9)
        soft = np.isin(self.cls, [C['open'], C['grass'], C['verge'], C['median']])
        self.soft = soft
        self.bed_ok = ~hard & soft & ((self.f & F['noUnder']) == 0) & ~live_block & ~dress & (gap > 0.8) & (self.dcrowd > 0.9) & (self.dsign > 1.2) & (self.dprop > 0)
        self.bed_keep = ~hard & (gap > 0.4) & (self.dcrowd > 0.5) & (self.dsign > 0.9)
        self.C, self.F, self.water, self.dress, self.block = C, F, water, dress, live_block

    def ij(self, x, z):
        return int(np.clip(z - self.z0, 0, self.H - 1)), int(np.clip(x - self.x0, 0, self.W - 1))

    def get(self, a, x, z):
        return a[self.ij(x, z)]


