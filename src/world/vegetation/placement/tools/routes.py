"""Corridor treatment along every race route (routes.json).

Runs over the generated planting: trees already beside a route take the stretch's species and size,
new trees close the gaps, and layered beds line the edge. Everything added stands outside the
clearance of every known track. Routes without an authored stretch get the default style.
"""
import json
import math
from collections import Counter, defaultdict

import cv2
import numpy as np
from scipy.spatial import cKDTree

from common import FLAG_HERO, FLAG_MEDIAN, FLAG_SURVEYED, heading_facing, inside, pick, stable_unit
from edits import shaped
from masks import Grid, poly
from planting import SRC_BED, SRC_CORRIDOR, SRC_SHRUB, SRC_SURVEY, Hash, resample

GROUND = ('road', 'deck')
STEP = 3.0


def centreline_tracks(guides_file, known):
    """Routes from the shared centreline guide, for tracks the live export could not compile."""
    try:
        doc = json.load(open(guides_file))
    except (OSError, ValueError, TypeError):
        return []
    out = []
    for t in doc.get('tracks', []):
        if t['id'] in known:
            continue
        C = np.array(t['centreline'], float)
        S = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(C, axis=0).T))])
        kind = ['road'] * len(C)
        for r in t.get('runs', []):
            for i in np.flatnonzero((S >= r['fromM'] - 2) & (S <= r['toM'] + 2)):
                kind[i] = r['kind']
        rows = [[S[i], C[i, 0], t['approxY'][i], C[i, 1], t['widthM'][i] / 2, t['widthM'][i] / 2, S[i]] for i in range(len(C))]
        paths = [dict(id='main', rows=rows, tags=[k + '||' for k in kind], closed=t.get('closed', True))]
        for b in t.get('branches', []):
            paths.append(dict(id=b['id'], closed=False, rows=[[0, x, 4.0, z, 5, 5, 0] for x, z in b['points']], tags=['deck||'] * len(b['points'])))
        out.append(dict(id=t['id'], paths=paths, stands=[], approx=True))
    return out


def add_approx_clearance(live, tracks, ground_y):
    """Stamp approximate clearance for routes known only from centrelines."""
    g = Grid(live.rect, live.track['step'])
    for t in tracks:
        for p in t['paths']:
            R = np.array(p['rows'], float)
            low = R[:, 2] - ground_y(R[:, 1], R[:, 3]) < 14
            for i in range(len(R) - 1):
                if low[i] and low[i + 1] and p['tags'][i].split('|')[0] not in ('glide', 'scripted', 'interior'):
                    g.stroke(live.race, R[i:i + 2][:, [1, 3]], R[i, 4] + R[i, 5] + 4, 7)


class Routes:
    def __init__(self, pl, path, cor=None, guides=None):
        self.pl, self.M, self.L, self.cat = pl, pl.M, pl.city.live, pl.cat
        self.cfg = cfg = json.load(open(path))
        self.rng = np.random.default_rng(131)
        self.cor = cor
        L = self.L
        self.tracks = list(L.doc.get('tracks') or [L.track])
        extra = centreline_tracks(guides, {t['id'] for t in self.tracks}) if guides else []
        if extra:
            add_approx_clearance(L, extra, pl.city.ground_y)
            self.tracks += extra
        g = Grid(L.rect, L.track['step'])
        hit = (L.race > 0).astype(np.uint8)
        g.fill(hit, [poly({'footprint': s['footprint']}) for s in L.track.get('stands', []) if s.get('footprint')])
        D = L.dressing
        r, c = g.idx(D[:, 0], D[:, 2]); hit[r, c] = 1
        self.g = g
        self.drace = cv2.distanceTransform(1 - hit, cv2.DIST_L2, 3) * g.step
        self.styles = cfg['styles']
        self.stretches = [dict(self.styles[s['style']], **s) for s in cfg['stretches']]
        pts, own = [], []
        for i, s in enumerate(self.stretches):
            P = resample(s['line'], 4.0, 0.0)[0]
            pts.append(P); own += [i] * len(P)
        self.kd = cKDTree(np.concatenate(pts)); self.own = np.array(own)
        self.log = defaultdict(Counter)
        self.summary = {}
        self.fallback = {}

    def race(self, x, z):
        return self.g.at(self.drace, x, z)

    def style_at(self, x, z, tid):
        d, k = self.kd.query((x, z))
        if d <= self.cfg.get('snap', 30):
            return self.stretches[self.own[k]]
        name = self.cfg.get('trackDefault', {}).get(tid, 'default')
        return self.fallback.setdefault(tid, dict(self.styles[name], id=f'{tid}:{name}')) if name else None

    # ------------------------------------------------------------ ground tests
    def _open(self, X, Z):
        a = self.pl.area
        ok = (X >= a[0]) & (X < a[2]) & (Z >= a[1]) & (Z < a[3])
        if self.cor:
            ok &= ~self.cor.inside(X, Z)
        return ok

    def tree_ok(self, X, Z, edge=0):
        M, pl = self.M, self.pl
        ok = self._open(X, Z) & (self.race(X, Z) > self.cfg['raceClear']) & self.L.at(X, Z, self.L.soft)
        I = np.flatnonzero(ok)
        if len(I):
            x, z = X[I], Z[I]
            ok[I] = (M.blocked(x, z, 'tree', 0.15) < 0) & ~M.in_lawn(x, z, -edge if edge else 1.5) & ~pl.near_pole(x, z) & (M.court_dist(x, z) >= 4)
        return ok

    def pit_ok(self, X, Z):
        ok = self._open(X, Z) & (self.race(X, Z) > self.cfg['raceClear']) & self.L.is_(['sidewalk', 'path', 'plaza', 'open'], X, Z)
        I = np.flatnonzero(ok)
        if len(I):
            x, z = X[I], Z[I]
            ok[I] = (self.M.blocked(x, z, 'tree', 0.4, ignore=('path', 'plaza')) < 0) & ~self.pl.near_pole(x, z) & ~self.M.in_lawn(x, z, 1.5)
        return ok

    def bed_ok(self, X, Z, edge=0):
        ok = self._open(X, Z) & (self.race(X, Z) > 1.5) & self.L.at(X, Z, self.L.soft)
        I = np.flatnonzero(ok)
        if len(I):
            ok[I] = (self.M.blocked(X[I], Z[I], 'shrub', 0.1) < 0) & ~self.M.in_lawn(X[I], Z[I], -edge if edge else 1.5) & (self.M.dist('water', X[I], Z[I]) > 3)
        return ok

    # ------------------------------------------------------------ stations
    def stations(self):
        """(P, D, halfwidth left, halfwidth right, style) for every ground-level stretch of every route."""
        out, seen = [], Hash(12.0)
        for t in self.tracks:
            if t['id'] in self.cfg.get('skip', []):
                continue
            for n, p in enumerate(t['paths']):
                R = np.array(p['rows'], float)
                if len(R) < 3:
                    continue
                if p.get('closed'):
                    R = np.vstack([R, R[:1]])
                tags = [g.split('|')[0] for g in p['tags']]
                seg = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(R[:, [1, 3]], axis=0).T))])
                P, D, S, _ = resample(R[:, [1, 3]], STEP, 0.5)
                if len(P) < 8:
                    continue
                D = np.stack([np.convolve(np.pad(D[:, k], 2, mode='edge'), np.ones(5) / 5, 'valid') for k in (0, 1)], 1)
                D /= np.maximum(np.linalg.norm(D, axis=1, keepdims=True), 1e-6)
                k = np.minimum(np.searchsorted(seg, S), len(tags) - 1)
                up = np.interp(S, seg, R[:, 2]) - self.pl.city.ground_y(P[:, 0], P[:, 1])
                wl, wr = np.interp(S, seg, R[:, 4]), np.interp(S, seg, R[:, 5])
                st = []
                for i in range(len(P)):
                    s = self.style_at(P[i, 0], P[i, 1], t['id'])
                    kind = tags[k[i]]
                    water = kind in ('water', 'bridge') and s is not None and s.get('shore')
                    if s is None or s.get('none') or up[i] > 8 or not (kind in GROUND or water) or (n and not s.get('branches')):
                        st.append(None); continue
                    if not seen.free(P[i, 0], P[i, 1], 0, floor=8) and seen.nearest(P[i, 0], P[i, 1])[1] != len(out):
                        st.append(None); continue
                    seen.add(P[i, 0], P[i, 1], 0, len(out))
                    st.append(s)
                out.append((P, D, S, wl, wr, st))
        return out

    # ------------------------------------------------------------ trees
    def _pick(self, s, x, z, side):
        mix = s['mix'] if s.get('uniform') else self.pl.broaden(s['mix'])
        order = sorted(mix, key=mix.get, reverse=True)
        u = stable_unit('rt', s['id'], side, round(x), round(z))
        v = stable_unit('rm', round(x), round(z))
        if s.get('mixed'):
            return pick(mix, stable_unit('rc', s['id'], int(x // 30), int(z // 30)) if u < .5 else v)
        if len(order) > 1 and u < s.get('second', self.cfg.get('second', 0.4)):
            return pick({k: mix[k] for k in order[1:]}, v)
        return order[0]

    def _size(self, s, sid, x, z, dw):
        c = self.cat[sid]
        u = stable_unit('rh', round(x), round(z)); v = stable_unit('rw', round(x), round(z))
        form = s.get('forms', {}).get(sid)
        if form:
            h, w = form[0] + (form[1] - form[0]) * u, form[2] + (form[3] - form[2]) * (.6 * u + .4 * v)
        elif c.family != 'canopy':
            lo, hi = self.pl.srule(sid)['h']; h = lo + (hi - lo) * (.3 + .7 * u); w = c.crown * h / c.height
        else:
            h = s['h'][0] + (s['h'][1] - s['h'][0]) * u; w = s['w'][0] + (s['w'][1] - s['w'][0]) * (.6 * u + .4 * v)
        if not form and not s.get('uniform'):
            k = 1 + self.pl.R['variety']['height'] * (2 * stable_unit('rv', round(x), round(z)) - 1)
            h, w = h * k, w * k
        sc, sp = shaped(c, h, w)
        return self.pl.fit(sid, sc, sp, dw, allow_swap=False, floor_spread=0.65, cc=s.get('crownClearance', self.cfg['crownClearance']))

    def tree(self, s, x, z, toward, side, floor, pit=False, mix=None):
        pl = self.pl
        if not self.occ.free(x, z, 0, floor=floor):
            return False
        dw = float(pl.wall_dist([x], [z])[0])
        sid = pick(mix, self.rng.random()) if mix else self._pick(s, x, z, side)
        f = self._size(s, sid, x, z, dw)
        if not f and s.get('tight'):
            sid = pick(s['tight'], stable_unit('rtt', s['id'], side, int(x // 25), int(z // 25)))
            lo, hi = pl.srule(sid)['h']; c = self.cat[sid]
            h = lo + (hi - lo) * self.rng.random()
            f = pl.fit(sid, *shaped(c, h, c.crown * h / c.height), dw, allow_swap=False, floor_spread=0.62, cc=s.get('crownClearance', self.cfg['crownClearance']))
        if not f:
            return False
        sid, sc, sp = f
        c = self.cat[sid]; dia = c.crown * sc * sp
        if not self.occ.free(x, z, dia, s.get('pack', 0.4), floor):
            return False
        self.occ.add(x, z, dia)
        med = bool(self.L.is_(['median'], x, z))
        pl.emit(sid, float(x), float(z), None, sc, sp, FLAG_MEDIAN if med else 0, 0, SRC_CORRIDOR, 4.0)
        if pit:
            pl.pits.add(len(pl.rows) - 1); self.log[s['id']]['pits'] += 1
        pl.lean(sid, x, z, toward, s.get('lean', 0.6))
        self.log[s['id']]['trees'] += 1; self.log[s['id']]['sp:' + sid] += 1
        return True

    def _existing(self, runs):
        """Restyle trees beside the routes and step those on the edge of a clearance outward."""
        pl = self.pl; spec = list(self.cat.values())
        R = np.array(pl.rows, float).reshape(-1, 10)
        T = np.flatnonzero(np.array([s.is_tree for s in spec])[R[:, 0].astype(int)])
        T = np.array([i for i in T if i not in pl.dropped], int)
        pts, nrm, sty = [], [], []
        for P, D, S, wl, wr, st in runs:
            for i, s in enumerate(st):
                if s is not None:
                    pts.append(P[i]); nrm.append((D[i, 1], -D[i, 0])); sty.append((s, wl[i], wr[i]))
        self.occ = Hash(20.0)
        band = {}
        if pts:
            pts, nrm = np.array(pts), np.array(nrm)
            d, k = cKDTree(pts).query(R[T, 1:3], distance_upper_bound=90)
            for i, dist, j in zip(T, d, k):
                if not math.isfinite(dist):
                    continue
                s, wl, wr = sty[j]
                left = (R[i, 1:3] - pts[j]) @ nrm[j]
                ss = {**s, **s.get('left' if left > 0 else 'right', {})}
                if dist <= (wl if left > 0 else wr) + ss.get('reach', self.cfg['reach']):
                    band[int(i)] = (ss, pts[j], 'left' if left > 0 else 'right')
        free_race = self.race(R[T, 1], R[T, 2]) > 0.5
        own = self.cor.inside(R[T, 1], R[T, 2]) if self.cor else np.zeros(len(T), bool)
        later = []
        for i, fr, o in zip(T.tolist(), free_race, own):
            r = list(pl.rows[i]); c = spec[r[0]]
            b = None if o else band.get(i)
            hero = (r[6] & (FLAG_HERO | FLAG_SURVEYED)) == (FLAG_HERO | FLAG_SURVEYED)
            if b and not hero and not b[0].get('keep'):
                s = b[0]
                if s.get('clear') and r[8] != SRC_SURVEY:
                    pl.dropped.add(i); self.log[s['id']]['cleared'] += 1; continue
                if not fr:
                    later.append(i); continue
                if s.get('thin') and r[8] != SRC_SURVEY and not self.occ.free(r[1], r[2], 0, floor=s['thin']):
                    pl.dropped.add(i); self.log[s['id']]['thinned'] += 1; continue
                self._restyle(i, r, c, *b)
                r = pl.rows[i]; c = spec[r[0]]
            elif b:
                r[7] = 0; pl.rows[i] = tuple(r)
            if fr or not b:
                self.occ.add(r[1], r[2], c.crown * r[4] * r[5])
        # Trees the race would remove step just outside its clearance, so the edge keeps its cover.
        for i in later:
            r = list(pl.rows[i]); s, p, side = band[i]
            v = np.array(r[1:3]) - p; n = np.hypot(*v)
            if n < 1:
                continue
            v /= n
            Q = np.array(r[1:3]) + v * np.arange(1.0, s.get('shift', 7.0) + .01, 1.0)[:, None]
            ok = np.flatnonzero(self.tree_ok(Q[:, 0], Q[:, 1], s.get('lawnEdge', 0)))
            if not len(ok) or not self.occ.free(*Q[ok[0]], 0, floor=s.get('spacing', 10) * .6):
                continue
            r[1], r[2] = float(Q[ok[0], 0]), float(Q[ok[0], 1])
            r[6] = (r[6] & ~FLAG_MEDIAN) | (FLAG_MEDIAN if self.L.is_(['median'], r[1], r[2]) else 0)
            pl.pits.discard(i)
            pl.rows[i] = tuple(r); pl.variant.pop(i, None)
            self._restyle(i, r, spec[r[0]], s, p, side)
            r = pl.rows[i]
            self.occ.add(r[1], r[2], spec[r[0]].crown * r[4] * r[5])
            self.log[s['id']]['shifted'] += 1

    def _restyle(self, i, r, c, s, p, side):
        pl = self.pl
        r[7] = 0
        if s.get('restyle', True) and (c.family == 'canopy' or s.get('restylePalms')):
            x, z = r[1], r[2]
            mix = s['mix'] if s.get('uniform') else self.pl.broaden(s['mix'])
            sid = c.id if c.id in mix and not s.get('remix') else self._pick(s, x, z, side)
            f = self._size(s, sid, x, z, float(pl.wall_dist([x], [z])[0]))
            if f:
                r[0], r[4], r[5] = self.cat[sid].index, f[1], f[2]
                r[6] &= ~FLAG_HERO
                pl.variant.pop(i, None)
                v = p - (x, z); v = v / max(np.hypot(*v), 1e-6)
                if sid in pl.R['leaners'] and stable_unit('rl', round(x), round(z)) < s.get('lean', 0.6):
                    r[3] = heading_facing(*v); pl.variant[i] = self.cat[sid].variants - 1
                self.log[s['id']]['restyled'] += 1
        pl.rows[i] = tuple(r)

    # ------------------------------------------------------------ beds
    def bed(self, s, sid, x, z, d, toward, rank):
        pl = self.pl
        flags = FLAG_MEDIAN if self.L.is_(['median'], x, z) else 0
        if sid in self.cfg['beds']:
            spec = self.cfg['beds'][sid]; n = spec.get('n', 2)
            lead = pick(spec['mix'], stable_unit('rb', s['id'], sid, int(x // 16), int(z // 16)))
            for k in range(n):
                o = ((k + .5) / n - .5) * STEP + (self.rng.random() - .5) * .5
                j = (self.rng.random() - .5) * .5
                px, pz = x + d[0] * o + toward[0] * j, z + d[1] * o + toward[1] * j
                b = lead if self.rng.random() < .5 else pick(spec['mix'], self.rng.random())
                c = self.cat[b]; sc = spec.get('scale', 1.1) * (.88 + .28 * self.rng.random())
                if not self.socc.free(px, pz, c.crown * sc, .55, .7) or not self.occ.free(px, pz, 0, floor=.8):
                    continue
                if not self.bed_ok(np.array([px]), np.array([pz]), s.get('lawnEdge', 0))[0]:
                    continue
                self.socc.add(px, pz, c.crown * sc * .8)
                pl.emit(b, float(px), float(pz), None, sc, 1.1, flags, rank, SRC_SHRUB, 3.5)
                self.log[s['id']]['under'] += 1
            return
        c = self.cat[sid]; sc = STEP / c.length * 1.05
        half = STEP * .35
        if not self.socc.free(x, z, 0, floor=1.0):
            return
        if (self.M.blocked(x + np.array([-half, half]) * d[0], z + np.array([-half, half]) * d[1], 'shrub', 0.0) >= 0).any():
            return
        self.socc.add(x, z, 1.3)
        pl.emit(sid, float(x), float(z), heading_facing(*toward), sc, 1.0, flags, rank, SRC_BED, 4.0)
        if sid == 'bed-layered':
            pl.variant[len(pl.rows) - 1] = pl.bed_variant(s.get('bedVariant', [3, 3, 1]), x, z)
        self.log[s['id']]['under'] += 1

    def _clear_under(self, fronts):
        """Drop generated understory where route beds take over, and index the rest."""
        pl = self.pl; spec = list(self.cat.values())
        self.socc = Hash(8.0)
        kd = cKDTree(np.array(fronts)) if fronts else None
        U = [i for i, r in enumerate(pl.rows) if not spec[r[0]].is_tree and i not in pl.dropped]
        if not U:
            return
        Q = np.array([pl.rows[i][1:3] for i in U])
        gone = np.isfinite(kd.query(Q, distance_upper_bound=self.cfg.get('bedReplace', 4.0))[0]) if kd else np.zeros(len(U), bool)
        for i, (x, z), g in zip(U, Q, gone):
            if g and not pl.rows[i][6] & FLAG_SURVEYED:
                pl.dropped.add(i); pl.stats['route:underReplaced'] += 1
            else:
                self.socc.add(x, z, 1.2)

    # ------------------------------------------------------------ pass
    def plant(self):
        runs = self.stations()
        self._existing(runs)
        beds, fronts = [], []
        offs = np.arange(0, 60, 0.5)
        for P, D, S, wl, wr, st in runs:
            for side, sign, hw in (('left', 1, wl), ('right', -1, wr)):
                I = [i for i, s in enumerate(st) if s is not None]
                if not I:
                    continue
                N = np.stack([D[:, 1], -D[:, 0]], 1) * sign
                Q = P[I][:, None] + N[I][:, None] * (offs[None, :, None] + np.maximum(hw[I] - 2, 0)[:, None, None])
                fx, fz = Q[..., 0].ravel(), Q[..., 1].ravel()
                ft = self.tree_ok(fx, fz).reshape(Q.shape[:2])
                fb = self.bed_ok(fx, fz).reshape(Q.shape[:2])
                for edge in {st[i].get('lawnEdge', 0) for i in I} - {0}:  # the planted rim of a mapped lawn
                    E = [n for n, i in enumerate(I) if st[i].get('lawnEdge') == edge]
                    ex, ez = Q[E][..., 0].ravel(), Q[E][..., 1].ravel()
                    ft[E] = self.tree_ok(ex, ez, edge).reshape(len(E), -1); fb[E] = self.bed_ok(ex, ez, edge).reshape(len(E), -1)
                last = [-1e9, -1e9]
                for n, i in enumerate(I):
                    s = {**st[i], **st[i].get(side, {})}
                    if s.get('none'):
                        continue
                    lim = int(s.get('search', 22) / .5)
                    # beds
                    lay = s.get('beds', [])
                    hb = np.flatnonzero(fb[n, :lim])
                    if lay and len(hb) and stable_unit('rbc', s['id'], side, int(S[i] // 24)) < s.get('bedCover', 1.0):
                        a = hb[0]
                        for j, sid in enumerate(lay):
                            o = a + 1 + int(j * s.get('bedGap', 1.6) / .5)
                            if o >= len(offs) or not fb[n, o]:
                                break
                            beds.append((s, sid, *Q[n, o], D[i], -N[i], 0 if j == 0 else 1)); fronts.append(Q[n, o])
                    # trees
                    if not s.get('mix') or s.get('clear'):
                        continue
                    spc = s.get('spacing', 10)
                    grp = s.get('groups')
                    if grp and (S[i] + (9 if sign < 0 else 0)) % (grp[0] + grp[1]) > grp[0]:
                        continue
                    if not grp and not s.get('uniform') and self.pl._row_gap({'name': s['id'] + side, **({'gaps': s['gaps']} if 'gaps' in s else {})}, *P[i]):
                        continue
                    ht = np.flatnonzero(ft[n, :lim])
                    for row, depth in enumerate([s.get('inset', 1.0)] + ([s['back']] if s.get('back') else [])):
                        if not len(ht):
                            break
                        if S[i] - last[row] < spc * (1.3 if row else 1.0):
                            continue
                        o = min(ht[0] + int((depth + s.get('scatter', 1.5) * self.rng.random()) / .5), len(offs) - 1)
                        if not ft[n, o]:
                            if row:
                                continue
                            o = ht[0]
                        x, z = Q[n, o]
                        ev = float(self.M.cgrid.at(self.M.cover_near, x, z)) * .6 + float(self.M.cgrid.at(self.M.cover_wide, x, z)) * .8
                        if self.rng.random() > s.get('fill', .9) * min(1.0, (1 - s.get('canopyGain', 0)) + s.get('canopyGain', 0) * ev * 1.8):
                            last[row] = S[i] - spc * .5; continue
                        if self.tree(s, x, z, -N[i], side, spc * (.55 + .3 * self.rng.random())):
                            last[row] = S[i] + (self.rng.random() - .5) * spc * .7
                    pit = s.get('pits')
                    if pit and not len(ht) and S[i] - last[0] >= pit.get('spacing', spc):
                        cand = Q[n, :int(pit.get('to', 10) / .5)]
                        ok = np.flatnonzero(self.pit_ok(cand[:, 0], cand[:, 1]))
                        if len(ok) and self.tree(s, *cand[min(len(cand) - 1, ok[0])], -N[i], side, spc * .7, pit=True, mix=pit.get('mix')):
                            last[0] = S[i]
        self._clear_under(fronts)
        for b in beds:
            if inside(b[2], b[3], self.pl.area):
                self.bed(*b)
        # Everything beside a route survives the lower quality tiers.
        pts = [P[i] for P, _, _, _, _, st in runs for i, s in enumerate(st) if s is not None]
        if pts:
            R = np.array([r[1:3] for r in self.pl.rows])
            for i in np.flatnonzero(np.isfinite(cKDTree(np.array(pts)).query(R, distance_upper_bound=30)[0])):
                r = self.pl.rows[i]
                if r[7] > 1:
                    self.pl.rows[i] = (*r[:7], 1, *r[8:])
        self.summary = {'tracks': [t['id'] for t in self.tracks], 'stretches': {k: dict(v) for k, v in self.log.items()}}
