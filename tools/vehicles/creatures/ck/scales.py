"""Overlapping keratin scales (pangolin armour, scutes) laid out in staggered rows along the body.

One `Layout` is built before baking. `layout.bake(tx)` bakes it into the maps every LOD shares,
and `layout.rims(cr, picks)` turns a few of the same scales into real geometry.
"""
import math
import numpy as np
from numba import njit, prange
from scipy.spatial import cKDTree
from scipy.ndimage import gaussian_filter1d

from . import geo, kernel as K
from .mesh import merge, mesh_sculpt
from .sculpt import norm, spline
from .surface import col, mix
from .tex import _bin, _hc, sstep, sample_surface, fbm, hash3


@njit(cache=True, parallel=True)
def _exit(O, N, nops, A, D, tmax):
    """Distance from interior points out to the surface (tmax if none)."""
    out = np.full(A.shape[0], tmax)
    for c in prange(64):
        st = np.empty(10)
        for i in range(c * A.shape[0] // 64, (c + 1) * A.shape[0] // 64):
            t = 0.0
            while t < tmax:
                d = -K.prog_eval(O, N, nops, A[i, 0] + D[i, 0] * t, A[i, 1] + D[i, 1] * t, A[i, 2] + D[i, 2] * t, 0.03, st)
                if d < 5e-5:
                    if t > 0:
                        out[i] = t
                    break
                t += max(min(d * 0.8, 0.02), 5e-4)
    return out


class Track:
    """Surface coordinates around a limb or trunk. `path` runs inside the body in the direction the
    scales point; `dorsal` marks angle 0. Pass a sculpt of just that body part when another is close."""

    def __init__(self, sc, path, dorsal=(0, 1, 0), reach=0.4, n=120, m=96):
        self.sc = sc
        P = np.asarray(path, float)
        C = spline(P, n=n, smooth=True)
        C = gaussian_filter1d(C, n / 60, axis=0, mode='nearest')
        C = C - (C[0] - P[0]) * np.linspace(1, 0, n)[:, None] - (C[-1] - P[-1]) * np.linspace(0, 1, n)[:, None]
        T = norm(np.gradient(C, axis=0))
        D = np.asarray(dorsal, float)
        if D.ndim == 2:
            D = np.stack([np.interp(np.linspace(0, 1, n), np.linspace(0, 1, len(D)), D[:, i]) for i in range(3)], 1)
        D = np.broadcast_to(D, C.shape)
        U = norm(D - T * (T * D).sum(1, keepdims=True))
        S = np.cross(T, U)
        self.C, self.T, self.U, self.S, self.n, self.m = C, T, U, S, n, m
        self.arc = np.r_[0, np.cumsum(np.linalg.norm(np.diff(C, axis=0), axis=1))]
        self.length = self.arc[-1]
        th = np.linspace(-np.pi, np.pi, m + 1)
        dirs = np.cos(th)[None, :, None] * U[:, None] + np.sin(th)[None, :, None] * S[:, None]
        O, Nd = sc.compile()
        A = np.ascontiguousarray(np.repeat(C, m + 1, 0))
        r = _exit(O, Nd, len(O), A, np.ascontiguousarray(dirs.reshape(-1, 3)), float(reach)).reshape(n, m + 1)
        bad = r >= reach
        if bad.all():
            raise ValueError('Track path lies outside the sculpt')
        for i in range(n):
            if bad[i].all():
                continue
            r[i] = np.interp(th, th[~bad[i]], r[i][~bad[i]], period=2 * np.pi)
        ok = ~bad.all(1)
        idx = np.arange(n)
        for j in range(m + 1):
            r[:, j] = np.interp(idx, idx[ok], r[ok, j])
        self.r = gaussian_filter1d(r, 1.5, axis=0, mode='nearest')
        self.G = C[:, None] + dirs * self.r[..., None]
        seg = np.linalg.norm(np.diff(self.G, axis=1), axis=2)
        cum = np.c_[np.zeros(n), np.cumsum(seg, 1)]
        self.cum = cum - cum[:, m // 2:m // 2 + 1]      # signed arc from the dorsal line
        self.girth = cum[:, -1]
        along = np.r_[np.zeros((1, m + 1)), np.cumsum(np.linalg.norm(np.diff(self.G, axis=0), axis=2), 0)]
        self.along_surf = along

    def at(self, s, a):
        """Points (n, 3) at axis distance s and signed surface arc a from the dorsal line."""
        s, a = (np.ravel(x) for x in np.broadcast_arrays(np.asarray(s, float), np.asarray(a, float)))
        fi = np.interp(s, self.arc, np.arange(self.n))
        i0 = np.minimum(fi.astype(int), self.n - 2)
        w = fi - i0
        out = np.empty((len(s), 3))
        _lookup(self.G, self.cum, i0, w, a, out)
        return out

    def angle_arc(self, s, deg):
        """Surface arc (left, right) up to `deg` either side of dorsal."""
        i = int(np.clip(np.searchsorted(self.arc, s), 0, self.n - 1))
        j = int(round(deg / 180 * (self.m // 2)))
        return self.cum[i, self.m // 2 - j], self.cum[i, self.m // 2 + j]

    def coords(self, P):
        """(s in 0..1, angle in degrees with 0 dorsal and signed, radius) for points P."""
        P = np.asarray(P, float)
        if not hasattr(self, '_tree'):
            self._tree = cKDTree(self.C)
        _, i = self._tree.query(P)
        d = P - self.C[i]
        s = (self.arc[i] + (d * self.T[i]).sum(1)) / self.length
        x, y = (d * self.S[i]).sum(1), (d * self.U[i]).sum(1)
        return s, np.degrees(np.arctan2(x, y)), np.hypot(x, y)


def _fn(v):
    if callable(v):
        return v
    if np.ndim(v) == 1:
        xs = np.linspace(0, 1, len(v))
        return lambda t: float(np.interp(t, xs, v))
    return lambda t: v


@njit(cache=True)
def _lookup(G, cum, i0, w, a, out):
    m = cum.shape[1]
    for q in range(len(i0)):
        for c in range(3):
            out[q, c] = 0.0
        for h in range(2):
            i = i0[q] + h
            j = min(max(np.searchsorted(cum[i], a[q]) - 1, 0), m - 2)
            f = min(max((a[q] - cum[i, j]) / max(cum[i, j + 1] - cum[i, j], 1e-12), 0.0), 1.0)
            k = w[q] if h else 1 - w[q]
            for c in range(3):
                out[q, c] += k * (G[i, j, c] * (1 - f) + G[i, j + 1, c] * f)


# columns: 0-2 centre, 3-5 dir, 6-8 normal, 9 length, 10 half width, 11 bias, 12 tilt x, 13 tilt y,
# 14 curvature, 15 seed, 16 keel, 17 depth tol
NW = 18


class Layout:
    def __init__(self, seed=1):
        self.rng = np.random.default_rng(seed)
        self.S = np.zeros((0, NW))
        self.group = np.zeros(0, int)
        self.row = np.zeros(0, int)
        self.u = np.zeros(0)        # 0..1 along its track
        self.ang = np.zeros(0)      # signed degrees around the track
        self.names = []

    def _push(self, S, name, row, u, ang):
        g = len(self.names)
        self.names.append(name)
        n = len(S)
        S[:, 15] = self.rng.random(n) * 100
        S[:, 12:14] = self.rng.normal(0, 1, (n, 2))
        S[:, 17] = np.maximum(S[:, 10] * 1.1, 0.006)
        self.S = np.vstack([self.S, S]); self.group = np.r_[self.group, np.full(n, g)]
        self.row = np.r_[self.row, row]; self.u = np.r_[self.u, u]; self.ang = np.r_[self.ang, ang]

    def wrap(self, tr, size, *, name='body', span=140, aspect=1.1, overlap=0.5, side_overlap=0.68, chevron=0.25,
             flank=1.0, s0=0.0, s1=1.0, keep=None, snap=None, mirror=False, bias=0.0, keel=1.0, jitter=0.04,
             measure=50, avoid=0.55, fall=0.0, stretch=0.0):
        """Rows of scales around a Track.

        size: full width (m), a list over the track, or fn(t 0..1). span: degrees covered either side
        of dorsal (180 closes the ring), scalar/list/fn. chevron shifts flank scales downstream.
        flank: relative size at the edge of the span. fall: tilt flow toward the belly.
        keep(P, N)->bool filters. snap: the final sculpt to settle onto. bias lifts this group over others. stretch (0..1) spaces rows for the outside of bends.
        """
        size, span, keel = _fn(size), _fn(span), _fn(keel)
        # travel by surface distance near `measure` degrees so bends stay even
        jm = tr.m // 2 + int(measure / 180 * (tr.m // 2))
        run = 0.5 * (tr.along_surf[:, jm] + tr.along_surf[:, tr.m - jm])
        run = 0.75 * run + 0.25 * tr.arc * run[-1] / tr.arc[-1]
        if stretch:
            # follow the outside of each bend so elbows and knuckles stay covered
            st_ = np.diff(tr.along_surf, axis=0)
            outer = gaussian_filter1d(np.percentile(st_, 85, axis=1), tr.n / 40, mode='nearest')
            step = (1 - stretch) * np.diff(run) + stretch * outer
            run = np.r_[0, np.cumsum(step)]
        pts, rows, us, angs, sizes = [], [], [], [], []
        d, end, r = np.interp(s0 * tr.length, tr.arc, run), np.interp(s1 * tr.length, tr.arc, run), 0
        ring_at = lambda x: min(int(np.searchsorted(tr.arc, x)), tr.n - 1)
        while d <= end:
            s = np.interp(d, run, tr.arc)
            t = s / tr.length
            w0, sp = size(t), min(span(t), 180)
            g = tr.girth[ring_at(s)]
            half, closed = g / 2, sp >= 179
            edge = max(tr.angle_arc(s, sp)[1], 1e-6)
            base = [0.0]
            while base[-1] < half + w0 and len(base) < 200:
                base.append(base[-1] + w0 * side_overlap * (1 + (flank - 1) * min(base[-1] / edge, 1)))
            base = np.array(base)
            ks = np.arange(len(base))
            if closed:
                cnt = max(round(np.interp(half, base, ks)), 2)
                base *= half / base[cnt]
            q = np.interp(ks + 0.5 * (r % 2), ks, base)
            if closed:
                q = q[q < half + 1e-6]
            row_a = np.r_[q, -q[(q > 1e-6) & ((q < half - 1e-6) | (not closed))]]
            for a in row_a:
                dd = d + chevron * abs(a) + self.rng.normal(0, jitter) * 0.3 * w0
                if dd > end + w0 * 0.2:
                    continue
                ss = np.interp(np.clip(dd, 0, run[-1]), run, tr.arc)
                tt = ss / tr.length
                sp2 = min(span(tt), 180)
                l2, h2 = tr.angle_arc(ss, sp2)
                aa = a * (tr.girth[ring_at(ss)] / g if closed else 1.0)
                if not closed and not (l2 <= aa <= h2):
                    continue
                rel = min(abs(aa) / max(h2 if aa > 0 else -l2, 1e-6), 1)
                w = size(tt) * (1 + (flank - 1) * rel) * self.rng.uniform(1 - jitter, 1 + jitter)
                pts.append((ss, aa + self.rng.normal(0, jitter) * 0.3 * w))
                rows.append(r); us.append(tt); angs.append(math.copysign(rel * sp2, aa)); sizes.append(w)
            d += w0 * aspect * (1 - overlap); r += 1
        if not pts:
            return self
        sa = np.array(pts); sizes = np.array(sizes); L = sizes * aspect
        fi = np.interp(sa[:, 0], tr.arc, np.arange(tr.n)).astype(int)
        rate = np.gradient(run, tr.arc)[fi]
        da = sa[:, 1]
        ds = L / np.maximum(rate, 0.4) * 0.4
        target = snap or tr.sc
        C = tr.at(sa[:, 0], da)
        F0 = tr.at(sa[:, 0] - ds, da); F1 = tr.at(sa[:, 0] + ds, da + np.sign(da) * fall * L * 0.8)
        D = F1 - F0
        weak = np.linalg.norm(D, axis=1) < L * 0.2
        D[weak] = tr.T[fi][weak]
        N = norm(C - tr.C[fi])
        if snap is not None:
            dist = snap.dist(C, margin=0.1)
            ok = np.abs(dist) < np.maximum(sizes * 0.6, 0.012)
        else:
            ok = np.ones(len(C), bool)
        C = target.project(C)
        C2 = target.project(C - norm(D) * L[:, None] * 0.3); C3 = target.project(C + norm(D) * L[:, None] * 0.3)
        g = target.grad(C, h=0.002)
        D = np.where((np.linalg.norm(C3 - C2, axis=1) > L * 0.2)[:, None], C3 - C2, D)
        N = np.where(((g * N).sum(1) > 0.3)[:, None], g, N)
        if keep is not None:
            ok &= np.asarray(keep(C, N), bool)
        self._add(C[ok], D[ok], N[ok], L[ok], sizes[ok] / 2, name, np.array(rows)[ok], np.array(us)[ok], np.array(angs)[ok],
                  bias, np.array([keel(t) for t in np.array(us)[ok]]) if ok.any() else 0, target, avoid, jitter)
        if mirror:
            self.mirror_last()
        return self

    def _add(self, C, D, N, L, W, name, row, u, ang, bias, keel, sc, avoid, jitter):
        if len(self.S) and avoid and len(C):
            # yield to scales already placed by earlier groups
            dd, j = cKDTree(self.S[:, :3]).query(C)
            ok = (dd > avoid * (W + self.S[j, 10])) | ((N * self.S[j, 6:9]).sum(1) < 0.3)
            C, D, N, L, W, row, u, ang = (x[ok] for x in (C, D, N, L, W, row, u, ang))
            keel = keel[ok] if np.ndim(keel) else keel
        if not len(C):
            return
        # thin out crowding inside tight bends
        tree = cKDTree(C); live = np.ones(len(C), bool)
        for i, nb in enumerate(tree.query_ball_point(C, W * 0.55)):
            if live[i]:
                for j in nb:
                    if j > i and row[j] != row[i]:
                        live[j] = False
        C, D, N, L, W, row, u, ang = (x[live] for x in (C, D, N, L, W, row, u, ang))
        keel = keel[live] if np.ndim(keel) else keel
        D = norm(D - N * (D * N).sum(1, keepdims=True))
        B = np.cross(N, D)
        D = norm(D + B * self.rng.normal(0, jitter, (len(D), 1)))
        B = np.cross(N, D)
        # curvature across the scale
        e1 = sc.project(C + B * W[:, None]); e2 = sc.project(C - B * W[:, None])
        sag = -(((e1 + e2) / 2 - C) * N).sum(1)
        curv = np.clip(2 * sag / W ** 2, -0.5 / W, 1.2 / W)
        C = C - N * (np.maximum(sag, 0) * 0.15)[:, None]
        S = np.zeros((len(C), NW))
        S[:, 0:3], S[:, 3:6], S[:, 6:9] = C, D, N
        S[:, 9], S[:, 10], S[:, 11], S[:, 14], S[:, 16] = L, W, bias, curv, keel
        self._push(S, name, row, u, ang)

    def mirror_last(self):
        g = len(self.names) - 1
        m = self.group == g
        S = self.S[m].copy()
        S[:, [0, 3, 6]] *= -1
        self._push(S, self.names[g] + '_L', self.row[m], self.u[m], self.ang[m])

    def scatter(self, sc, where, flow, size, *, bounds=None, name='scatter', aspect=1.25, bias=0.0, keel=1.0):
        """Evenly spaced scales without rows, for places a Track does not describe.
        where(P, N)->bool selects, flow(P)->dirs orients, size is the full width in metres."""
        m = mesh_sculpt(sc, max(size / 4, 0.003), bounds=bounds)
        w = np.asarray(where(m.v, m.n), float)[m.f].mean(1)
        t, b, _ = sample_surface(m.v, m.f, 20000, self.rng, w)
        P = (m.v[m.f[t]] * b[..., None]).sum(1); N = norm((m.n[m.f[t]] * b[..., None]).sum(1))
        tree, live, dead = cKDTree(P), [], np.zeros(len(P), bool)
        D = norm(flow(P))
        for i in np.argsort((P * D).sum(1)):
            if not dead[i]:
                live.append(i); dead[tree.query_ball_point(P[i], size * 0.62)] = True
        P, N, D = P[live], N[live], D[live]
        n = len(P)
        self._add(P, D, N, np.full(n, size * aspect), np.full(n, size / 2), name, np.arange(n), np.zeros(n), np.zeros(n),
                  bias, keel, sc, 0.55, 0.1)
        return self

    @property
    def centers(self):
        return self.S[:, :3]

    def find(self, near):
        """Indices of the scales nearest the given points."""
        return cKDTree(self.centers).query(np.reshape(near, (-1, 3)))[1]

    def select(self, name):
        return np.nonzero(self.group == self.names.index(name))[0]

    def bake(self, tx, mask=None, look=None, tint=None):
        """Bake into a texel context; see bake_scales."""
        return bake_scales(tx, self, mask, look, tint)

    def rims(self, cr, picks, look=None, **kw):
        """Model some scales of this layout as geometry; see add_rims."""
        return add_rims(cr, self, picks, look, **kw)

    def sample(self, P, N, shape):
        S = self.S
        R = np.sqrt((S[:, 9] * 0.75) ** 2 + (S[:, 10] * 1.4) ** 2 + S[:, 17] ** 2)
        cell = float(np.median(R) * 2)
        start, idx = _bin(np.ascontiguousarray(S[:, :3]), R, cell)
        out = np.zeros((len(P), 10))
        _scales(np.ascontiguousarray(P, float), np.ascontiguousarray(N, float), S, np.asarray(shape, float), start, idx, cell, out)
        return out

# shape: 0 shoulder t, 1 tip exponent, 2 bluntness, 3 chips, 4 relief, 5 striae count, 6 striae depth, 7 tilt, 8 bevel


@njit(cache=True, inline='always')
def _halfwidth(t, sh, ex, tip):
    """Shield outline: full shoulders closing to a softened point (tip rounds it)."""
    if t < sh:
        x = (sh - t) / sh
        return 1.0 - 0.4 * x * x
    x = min((t - sh) / (1.0 - sh), 1.0)
    sharp = (1.0 - x ** ex) ** 0.85
    round_ = math.sqrt(max(1.0 - x ** (ex * 1.6), 0.0)) * (1.0 - 0.3 * x)
    return sharp * (1.0 - tip) + round_ * tip


@njit(cache=True, parallel=True)
def _scales(P, N, S, shp, start, idx, cell, out):
    # out: 0 id, 1 t, 2 u, 3 inner edge dist / W, 4 dist to overlying scale / W, 5-7 grad, 8 striae, 9 height
    sh, ex, blunt, chips, relief, nstr, sdep, tilt, bev = shp[0], shp[1], shp[2], shp[3], shp[4], shp[5], shp[6], shp[7], shp[8]
    for i in prange(P.shape[0]):
        h = _hc(int(math.floor(P[i, 0] / cell)), int(math.floor(P[i, 1] / cell)), int(math.floor(P[i, 2] / cell)))
        best = -1e9; bi = -1
        bt = bu = be = bside = 0.0
        for q in range(start[h], start[h + 1]):
            s = idx[q]
            nx, ny, nz = S[s, 6], S[s, 7], S[s, 8]
            if N[i, 0] * nx + N[i, 1] * ny + N[i, 2] * nz < 0.15:
                continue
            dx, dy, dz = S[s, 3], S[s, 4], S[s, 5]
            L, W = S[s, 9], S[s, 10]
            lx, ly, lz = P[i, 0] - S[s, 0], P[i, 1] - S[s, 1], P[i, 2] - S[s, 2]
            t = (lx * dx + ly * dy + lz * dz) / L + 0.5
            if t <= 0.0 or t >= 1.0:
                continue
            bx, by, bz = ny * dz - nz * dy, nz * dx - nx * dz, nx * dy - ny * dx
            sd = lx * bx + ly * by + lz * bz
            up = lx * nx + ly * ny + lz * nz
            k = S[s, 14]
            if abs(up + 0.5 * k * sd * sd) > S[s, 17]:
                continue
            if k > 0.05 / W:
                R = 1.0 / k
                sd = R * math.atan2(sd, R + up)
            seed = S[s, 15]
            w = W * _halfwidth(t, sh, ex * (0.85 + 0.3 * (seed % 1.0)), blunt)
            if chips > 0:
                c = hash3(int(seed * 97), int((t * 7 + (3.0 if sd > 0 else 0.0))), 1, 5)
                ph = (t * 7) % 1.0
                if c > 1.0 - 0.35 * chips:
                    w -= W * 0.09 * chips * math.sin(ph * 3.14159)
                w -= W * 0.015 * math.sin(t * 23 + seed)
            if abs(sd) >= w:
                continue
            key = t + S[s, 11] + 0.02 * (seed % 1.0)
            if key > best:
                best = key; bi = s; bt = t; bu = sd / w; bside = sd
                t2 = min(t + 0.01, 0.9999)
                sl = (W * _halfwidth(t2, sh, ex, blunt) - W * _halfwidth(t, sh, ex, blunt)) / (0.01 * L)
                be = min((w - abs(sd)) / math.sqrt(1 + sl * sl), (1 - t) * L)
        out[i, 0] = bi
        gap = 1e9
        for q in range(start[h], start[h + 1]):
            s = idx[q]
            if s == bi:
                continue
            nx, ny, nz = S[s, 6], S[s, 7], S[s, 8]
            if N[i, 0] * nx + N[i, 1] * ny + N[i, 2] * nz < 0.15:
                continue
            dx, dy, dz = S[s, 3], S[s, 4], S[s, 5]
            L, W = S[s, 9], S[s, 10]
            lx, ly, lz = P[i, 0] - S[s, 0], P[i, 1] - S[s, 1], P[i, 2] - S[s, 2]
            seed = S[s, 15]
            t = (lx * dx + ly * dy + lz * dz) / L + 0.5
            if t <= sh or t >= 1.5 or t + S[s, 11] + 0.02 * (seed % 1.0) <= best:
                continue
            bx, by, bz = ny * dz - nz * dy, nz * dx - nx * dz, nx * dy - ny * dx
            sd = lx * bx + ly * by + lz * bz
            up = lx * nx + ly * ny + lz * nz
            k = S[s, 14]
            if abs(up + 0.5 * k * sd * sd) > S[s, 17]:
                continue
            if k > 0.05 / W:
                R = 1.0 / k
                sd = R * math.atan2(sd, R + up)
            tc = min(t, 0.999)
            w = W * _halfwidth(tc, sh, ex * (0.85 + 0.3 * (seed % 1.0)), blunt)
            sl = (W * _halfwidth(min(tc + 0.01, 0.9999), sh, ex, blunt) - W * _halfwidth(tc - 0.01, sh, ex, blunt)) / (0.02 * L)
            lat = max(abs(sd) - w, 0.0)
            if t > 1.0:
                dist = math.sqrt(lat * lat + ((t - 1) * L) ** 2)
            else:
                dist = lat / math.sqrt(1 + sl * sl)
            gap = min(gap, dist / W)
        out[i, 4] = min(gap, 4.0)
        if bi < 0:
            continue
        s = bi
        dx, dy, dz = S[s, 3], S[s, 4], S[s, 5]
        nx, ny, nz = S[s, 6], S[s, 7], S[s, 8]
        bx, by, bz = ny * dz - nz * dy, nz * dx - nx * dz, nx * dy - ny * dx
        L, W, seed = S[s, 9], S[s, 10], S[s, 15]
        sg = 1.0 if bside >= 0 else -1.0
        # dome across, gentle rise toward the tip
        xs = bside / W
        gs = -0.5 * relief * xs * (0.5 + 0.5 * bt)
        gt = relief * (0.25 - 0.35 * max(bt - 0.65, 0.0))
        # central keel, strongest mid-scale
        ks = S[s, 16] * relief
        kw = 0.16 + 0.1 * (1 - bt)
        kk = math.exp(-(xs / kw) ** 2)
        gs -= ks * 0.9 * (xs / kw) * kk * min(1.0, max(bt - 0.3, 0.0) * 3.0)
        # radiating growth striae
        fan = bside / (W * (0.55 + 0.45 * min(bt / 0.6, 1.0)))
        ph = fan * nstr * 3.1416 + seed * 10 + 0.4 * math.sin(bt * 5 + seed)
        stri = math.sin(ph)
        env = sdep * (1.0 - 0.8 * min(max((bt - 0.7) / 0.25, 0.0), 1.0)) * (0.5 + (seed * 7.3) % 1.0)
        gs += math.cos(ph) * env
        # bevel on the free edge
        e = be / W
        if e < bev and bt > sh * 0.8:
            t2 = min(bt + 0.01, 0.999)
            sl = abs((W * _halfwidth(t2, sh, ex, blunt) - W * _halfwidth(bt, sh, ex, blunt)) / (0.01 * L))
            inv = 1 / math.sqrt(1 + sl * sl)
            f = (1 - e / bev) ** 1.5 * 1.1
            gs -= sg * inv * f
            gt -= sl * inv * f
        gs += S[s, 12] * tilt
        gt += S[s, 13] * tilt
        out[i, 1], out[i, 2], out[i, 3] = bt, bu, e
        out[i, 5] = bx * gs + dx * gt
        out[i, 6] = by * gs + dy * gt
        out[i, 7] = bz * gs + dz * gt
        out[i, 8] = stri * (0.3 + env / max(sdep, 1e-6))
        out[i, 9] = kk * S[s, 16] * bt


def halfwidth(t, shape):
    return np.array([_halfwidth(float(x), shape[0], shape[1], shape[2]) for x in np.ravel(t)]).reshape(np.shape(t))


class ScaleLook:
    """Shape and finish shared by baked and modelled scales."""

    def __init__(self, base='#6e573f', light='#8c6e4e', edge='#c2ab88', soil='#5a4a38', crevice='#2e231b', *,
                 point=0.55, blunt=0.15, chips=0.5, relief=1.0, striae=9, striae_depth=0.1, tilt=0.07,
                 rough=0.42, wear=0.6, dirt=0.4, vary=0.16, gloss=0.5, shadow=1.0):
        self.c = dict(base=base, light=light, edge=edge, soil=soil, crevice=crevice)
        self.shape = [0.42, 3.2 - 1.6 * point, blunt, chips, relief, striae, striae_depth, tilt, 0.11]
        self.rough, self.wear, self.dirt, self.vary, self.gloss, self.shadow = rough, wear, dirt, vary, gloss, shadow

    def shade(self, P, t, u, edge, gap, rnd, rnd2, stri, keel, tint=None):
        c = {k: col(v) for k, v in self.c.items()}
        n1 = fbm(P, 0.02, 3, 71); n2 = fbm(P, 0.006, 2, 72); big = fbm(P, 0.12, 2, 73)
        C = mix(np.broadcast_to(c['base'], (len(t), 3)).copy(), c['light'], np.clip(0.15 + 0.7 * rnd + (big - 0.5), 0, 1))
        C *= (1 + self.vary * (rnd2 - 0.5) * 2 + self.vary * (n1 - 0.5) * 2 + 0.05 * stri)[:, None]
        if tint is not None:
            C = C * tint
        # darker toward the root, polished and warmer on the exposed face
        C *= (0.62 + 0.48 * sstep(0.45, 0.9, t) + 0.06 * keel)[:, None]
        free = sstep(0.42, 0.7, t)
        band = (0.04 + 0.14 * rnd2 * self.wear) * (0.5 + 1.0 * n1)
        worn = (1 - sstep(band * 0.35, band, edge)) * free
        scuff = worn * (0.55 + 0.45 * sstep(0.35, 0.6, n2)) * min(self.wear * 1.4, 1)
        scuff = np.maximum(scuff, keel * 0.25 * self.wear * sstep(0.4, 0.7, n1))
        C = mix(C, c['edge'], scuff)
        occ = 1 - sstep(0.0, 0.55 * self.shadow, gap)
        deep = 1 - sstep(0.0, 0.16 * self.shadow, gap)
        soil = np.clip((1 - sstep(0.05, 0.45 + 0.4 * n1, gap)) * self.dirt * sstep(0.3, 0.65, n1 + 0.1) + 0.25 * self.dirt * sstep(0.55, 0.75, big * 0.5 + n2 * 0.5), 0, 1)
        C = mix(C, c['soil'], soil * 0.8)
        C = mix(C, c['crevice'], deep * 0.6)
        rough = self.rough + (rnd - 0.5) * 0.1 + (n1 - 0.5) * 0.2 + 0.25 * occ - 0.08 * keel + 0.05 * stri
        rough = rough + (0.5 - rough) * scuff * 0.6
        rough = rough + (0.9 - rough) * soil
        ao = 1 - (0.5 * occ ** 1.5 + 0.3 * deep)
        return C, rough, ao


def bake_scales(tx, layout, mask=None, look=None, tint=None):
    """Bake a Layout. Uncovered texels keep their paint, shaded under nearby scales.
    tint: optional (n, 3) multiplier. Returns coverage 0..1."""
    look = look or ScaleLook()
    layout.look = look
    m = np.ones(tx.n) if mask is None else np.clip(mask, 0, 1)
    idx = np.nonzero(m > 0.01)[0]
    cov = np.zeros(tx.n)
    if not len(idx) or not len(layout.S):
        return cov
    P = tx.P[idx]
    o = layout.sample(P, tx.N[idx], look.shape)
    hit = o[:, 0] >= 0
    r = np.random.default_rng(5).random((len(layout.S) + 1, 2))
    sid = o[:, 0].astype(int)
    h = np.nonzero(hit)[0]
    q = idx[h]
    C, rough, ao = look.shade(P[h], o[h, 1], o[h, 2], o[h, 3], o[h, 4], r[sid[h], 0], r[sid[h], 1], o[h, 8], o[h, 9],
                              None if tint is None else tint[q])
    mm = m[q]
    tx.color[q] = mix(tx.color[q], C * (0.55 + 0.45 * ao)[:, None], mm)
    tx.rough[q] = tx.rough[q] * (1 - mm) + rough * mm
    tx.occl[q] *= 1 + (ao - 1) * mm
    tx.fuzz[q] *= 1 - mm
    tx.gloss[q] = tx.gloss[q] * (1 - mm) + look.gloss * mm
    tx.grad[q] = tx.grad[q] * (1 - mm)[:, None] + o[h, 5:8] * mm[:, None]
    tx.height[q] *= 1 - mm
    g = np.nonzero(~hit)[0]
    near = (1 - sstep(0, 0.4 * look.shadow, o[g, 4])) * m[idx[g]]
    tx.occl[idx[g]] *= 1 - 0.6 * near
    tx.color[idx[g]] = mix(tx.color[idx[g]], col(look.c['crevice']), near * 0.4)
    cov[q] = mm
    return cov


def add_rims(cr, layout, picks, look=None, *, lift=0.28, grow=1.15, thick=0.07, pitch=None, fold=0.0,
             name='rim_scales', variants=4, lods=(0, 1, 2)):
    """Model chosen scales of a Layout as real plates whose tips stand off the body.
    lift: tip height as a fraction of length. pitch(i, D, N)->(D, N) may re-aim a plate."""
    look = look or getattr(layout, 'look', None) or ScaleLook()
    picks = list(dict.fromkeys(int(i) for i in picks))
    S = layout.S[picks]
    roots = S[:, :3] - S[:, 3:6] * S[:, 9:10] * 0.2

    def frame(j):
        D, N = S[j, 3:6], S[j, 6:9]
        if pitch is not None:
            D, N = pitch(picks[j], D, N)
        N = norm(N); D = norm(D - N * (D @ N))
        return D, N, np.cross(N, D)

    t0 = 0.25

    def plate(j, rows, cols, closed=True):
        C, L, W, keel = S[j, :3], S[j, 9] * grow, S[j, 10] * grow, S[j, 16]
        D, N, B = frame(j)
        v = np.linspace(0, 1, rows)
        t = t0 + (0.985 - t0) * (1 - (1 - v) ** 1.3)
        w = np.maximum(halfwidth(t, look.shape), 0.04) * W
        x = np.sin(np.linspace(-1, 1, cols) * np.pi / 2)
        tt, xx = np.meshgrid(t, x, indexing='ij')
        side = xx * w[:, None]
        rise = L * (lift * np.clip((tt - 0.3) / 0.7, 0, 1) ** 1.6 - 0.12 * np.clip(1 - (tt - t0) / 0.35, 0, 1))
        camber = -W * (0.22 + fold) * (side / W) ** 2 + W * 0.1 * keel * np.exp(-(side / (0.25 * W)) ** 2)
        H = rise + camber
        G = C + D * ((tt - 0.5) * L)[..., None] + B * side[..., None] + N * H[..., None]
        var = j % variants
        uv = np.stack([(var + 0.06 + 0.88 * (xx * 0.5 + 0.5)) / variants, np.broadcast_to(tt, xx.shape)], -1)
        top = geo.grid(G, uv=uv)
        flip = (top.n @ N).sum() < 0
        if flip:
            top = geo.grid(G, uv=uv, flip=True)
        if not closed:
            return top
        th = (thick * W * (1 - np.abs(xx) * 0.8) * (1 - 0.6 * tt))[..., None]
        bot = geo.grid(G - N * th, uv=uv, flip=not flip)
        return merge([top, bot])

    def make(l):
        if l not in lods:
            return None
        rows, cols = ((5, 7), (3, 5), (2, 3))[l]
        return merge([plate(j, rows, cols, l < 2) for j in range(len(picks))])

    def weights(V):
        per = len(V) // len(picks)
        return np.repeat(cr.skin_at(roots), per, 0)

    r = np.random.default_rng(9).random((variants, 2))

    def paint(tx):
        uu, t = tx.uv[:, 0] * variants, tx.uv[:, 1]
        var = np.minimum(uu.astype(int), variants - 1)
        x = (uu - var - 0.06) / 0.88 * 2 - 1
        L, W = np.median(S[:, 9]), np.median(S[:, 10])
        w = halfwidth(t, look.shape)
        sl = (halfwidth(np.minimum(t + 0.01, 0.99), look.shape) - w) * W / (0.01 * L)
        edge = np.clip(np.minimum((1 - np.abs(x)) * w / np.sqrt(1 + sl ** 2), (1 - t) * L / W), 0, 2)
        stri = np.sin(x * w * look.shape[5] * np.pi + var)
        Q = np.c_[x * W + var, t * L, t * 0]
        gap = 0.05 + 0.6 * sstep(0.3, 0.8, t)
        keel = np.exp(-(x * w / 0.18) ** 2) * t
        C, rough, ao = look.shade(Q, t, x, edge, gap, r[var, 0] * 0.8, r[var, 1], stri, keel)
        tx.fill(C * 0.85 * (0.55 + 0.45 * ao)[:, None], rough=rough, gloss=look.gloss)
        tx.occl = ao
        tx.height = stri * W * 0.012

    return cr.add_mesh(name, make, paint, tile=(48 * variants, 64), bone=weights, lods=lods, ao=0.0)
