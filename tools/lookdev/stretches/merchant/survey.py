#!/usr/bin/env python3
"""Fit surveyed road markings into a race corridor.

python3 tools/lookdev/stretches/merchant/survey.py --geo <processed geo dir> --route route.json --observed obs.json --out <track>.json [--debug d.json]

Race corridors often straddle the central median. At each station this finds the carriageway that
carries traffic the same way as the race, measures it kerb to kerb, and maps that span across the
corridor. Longitudinal lines follow the mapping; boxes, transverse lines and arrows are moved as
rigid shapes so they stay straight in the world.
Each entry of `sections` in the observed file is fitted on its own, so one street's span never leaks into the next.
Output coordinates are route space: d (metres, left positive) and s (metres along the route).
"""
import argparse, json, math
import numpy as np
from scipy.ndimage import gaussian_filter1d, median_filter

COL = {'white': 0, 'yellow': 1, 'red': 2}
RANK = {'motorway': 0, 'trunk': 1, 'primary': 2, 'secondary': 3, 'tertiary': 4, 'unclassified': 5, 'residential': 6}


class Route:
    def __init__(self, j):
        self.j = j
        A = np.array(j['rows'], float)
        self.s, self.C, self.F = A[:, 0], A[:, 1:3], A[:, 3:5]
        self.L = np.stack([self.F[:, 1], -self.F[:, 0]], 1)
        self.wl, self.wr = A[:, 5] + A[:, 6], A[:, 5] + A[:, 7]
        self.road = A[:, 9] > 0
        self.s0, self.s1 = j['s0'], j['s0'] + j['len']

    def frame(self, s):
        s = np.atleast_1d(np.asarray(s, float))
        u = np.clip(s - self.s[0], 0, len(self.s) - 1.001)
        i = u.astype(int); f = (u - i)[:, None]
        c = self.C[i] * (1 - f) + self.C[i + 1] * f
        F = self.F[i] * (1 - f) + self.F[i + 1] * f
        F /= np.linalg.norm(F, axis=1)[:, None]
        return c, F, np.stack([F[:, 1], -F[:, 0]], 1)

    def world(self, P):
        P = np.asarray(P, float).reshape(-1, 2)
        c, _, L = self.frame(P[:, 1])
        return c + L * P[:, :1]

    def proj(self, W, hint=None):
        W = np.asarray(W, float).reshape(-1, 2)
        out = np.zeros_like(W)
        for k in range(0, len(W), 1000):
            w = W[k:k + 1000]
            D = w[:, None, :] - self.C[None]
            a = (D * self.F[None]).sum(-1)
            d = (D * self.L[None]).sum(-1)
            cost = np.abs(a) * 4 + np.abs(d) * 0.5
            if hint is not None:
                cost += np.where(np.abs(self.s[None] - hint) > 60, 1e6, 0)
            i = cost.argmin(1)
            r = np.arange(len(w))
            s = self.s[i] + np.clip(a[r, i], -1, 1)
            for _ in range(4):
                c, F, L = self.frame(s)
                e = w - c
                dd = (e * L).sum(1)
                # Turning rate scales the along step off the centreline.
                _, F2, _ = self.frame(s + 0.5)
                turn = (F2 * L).sum(1) * 2
                s = s + (e * F).sum(1) / np.maximum(0.25, 1 - turn * dd)
            c, F, L = self.frame(s)
            out[k:k + 1000] = np.stack([((w - c) * L).sum(1), s], 1)
        return out


def dens(P, step=1.0):
    P = np.asarray(P, float)
    out = [P[:1]]
    for a, b in zip(P, P[1:]):
        n = max(1, int(math.ceil(np.linalg.norm(b - a) / step)))
        out.append(a + (b - a) * (np.arange(1, n + 1) / n)[:, None])
    return np.concatenate(out)


def arclen(P):
    return np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])


def cut(P, A, a, b):
    m = (A > a) & (A < b)
    at = lambda v: [np.interp(v, A, P[:, 0]), np.interp(v, A, P[:, 1])]
    return np.array([at(a), *P[m], at(b)])


def offset(P, o):
    """Shift a world polyline to its left by o (left of travel in x,z is (fz, -fx))."""
    T = np.gradient(P, axis=0)
    T /= np.maximum(np.linalg.norm(T, axis=1), 1e-9)[:, None]
    return P + np.stack([T[:, 1], -T[:, 0]], 1) * o


class Segs:
    def __init__(self, lines):
        A, B, I = [], [], []
        for i, P in enumerate(lines):
            P = np.asarray(P, float)
            A.append(P[:-1]); B.append(P[1:]); I += [i] * (len(P) - 1)
        self.A = np.concatenate(A) if A else np.zeros((0, 2)); self.B = np.concatenate(B) if B else np.zeros((0, 2)); self.I = np.array(I, int)

    def cross(self, c, F, L):
        a0, a1 = (self.A - c) @ F, (self.B - c) @ F
        m = (a0 <= 0) != (a1 <= 0)
        if not m.any():
            return np.zeros(0), np.zeros(0), np.zeros(0, int)
        A, B = self.A[m] - c, self.B[m] - c
        u = a0[m] / (a0[m] - a1[m])
        d = (A + (B - A) * u[:, None]) @ L
        T = B - A
        return d, (T @ F) / np.maximum(np.linalg.norm(T, axis=1), 1e-9), self.I[m]


# Arrow outlines after LTA SDRE chapter 8, x right, y forward from the tail.
def _m(r): return [(-x, y) for x, y in r]
def _sh(r, o): return [(x + o, y) for x, y in r]
def _bez(p0, p1, p2, n=6):
    p0, p1, p2 = map(np.array, (p0, p1, p2))
    return [tuple((1 - t) ** 2 * p0 + 2 * (1 - t) * t * p1 + t * t * p2) for t in np.linspace(0, 1, n)]
STRAIGHT = [(-0.15, 0), (0.15, 0), (0.07, 3.5), (0.26, 3.5), (0, 5.8), (-0.26, 3.5), (-0.07, 3.5)]
def branch(y):
    return [_bez((0, y - 0.3), (0.12, y + 0.45), (0.42, y + 0.8)) + _bez((0.42, y + 1.25), (0.1, y + 1.1), (0, y + 0.75)), [(0.36, y + 0.3), (0.8, y + 1.25), (0.36, y + 1.8)]]
TURN = [[(-0.32, 0.4), (-0.02, 0.4), (-0.08, 3.0)] + _bez((-0.08, 3.0), (-0.05, 3.7), (0.15, 3.95)) + _bez((0.15, 4.5), (-0.24, 4.2), (-0.26, 3.0)), [(0.08, 3.25), (0.58, 4.5), (0.08, 5.4)]]
MERGE = [[(-0.4, 0.5), (-0.22, 0.5), (0.05, 4.2), (-0.1, 4.3)], [(0.42, 5.6), (0.42, 3.5), (-0.3, 4.3)]]
ARROWS = {
    'straight': [STRAIGHT], 'right': TURN, 'left': [_m(r) for r in TURN],
    'straight_right': [_sh(r, -0.22) for r in [STRAIGHT, *branch(1.7)]],
    'straight_left': [_m(_sh(r, -0.22)) for r in [STRAIGHT, *branch(1.7)]],
    'left_right': [[(-0.15, 0.5), (0.15, 0.5), (0.1, 3.4), (-0.1, 3.4)], *branch(2.8), *[_m(r) for r in branch(2.8)]],
    'straight_left_right': [STRAIGHT, *branch(1.7), *[_m(r) for r in branch(1.7)]],
    'merge_right': MERGE, 'merge_left': [_m(r) for r in MERGE],
}


def section(R, obs, G, level, debug):
    M, K, roads = G('markings'), G('kerbs'), G('roads')
    lo, hi = R.C.min(0) - 45, R.C.max(0) + 45

    def near(pts):
        P = np.asarray(pts, float)
        return P[:, 0].max() > lo[0] and P[:, 0].min() < hi[0] and P[:, 1].max() > lo[1] and P[:, 1].min() < hi[1]

    def geom(it): return it.get('points') or it.get('footprint') or [[it['x'], it['z']]]
    items = [it for it in M['items'] if it.get('level', 0) == level and near(geom(it))]
    kerbs = [it['points'] for it in K['items'] if it.get('level', 0) == level and near(it['points'])]
    E = [e for e in roads['edges'] if e['class'] in RANK and not e.get('tunnel') and e.get('layer', 0) >= 0 and near(e['points'])]
    KS, ES = Segs(kerbs), Segs([e['points'] for e in E])
    lines = [it for it in items if it['kind'] == 'lane_line']
    LS = Segs([it['points'] for it in lines])

    # 1. Carriageway span at every station.
    n = len(R.s)
    left, right, ok = np.full(n, np.nan), np.full(n, np.nan), np.zeros(n, bool)
    prev = None
    for i in range(n):
        c, F, L = R.C[i], R.F[i], R.L[i]
        d, cs, idx = ES.cross(c, F, L)
        cand = []
        for dd, cc, k in zip(d, cs, idx):
            e = E[k]; ow = e.get('oneway', 0)
            if abs(dd) > 28 or abs(cc) < 0.9 or (ow and cc * ow < 0): continue
            score = abs(dd - (prev if prev is not None else 0)) + (3 if e.get('link') else 0) + (0 if ow else 4)
            cand.append((score, dd, e))
        if not cand: continue
        _, cd, e = min(cand, key=lambda q: q[0])
        prev = cd
        kd, kc, _ = KS.cross(c, F, L)
        kd = kd[np.abs(kc) > 0.85]
        lim = max(8, e['width'] * 0.5 + 6)
        l = kd[(kd > cd + 1) & (kd < cd + lim)]; r = kd[(kd < cd - 1) & (kd > cd - lim)]
        if not len(l) or not len(r): continue
        l, r = l.min(), r.max()
        if not 5 < l - r < 26: continue
        ld, lc, _ = LS.cross(c, F, L)
        if not ((ld > r - 0.5) & (ld < l + 0.5) & (np.abs(lc) > 0.8)).any(): continue
        left[i], right[i], ok[i] = l, r, True

    # Drop short or outlying runs.
    for i in np.where(ok)[0]:
        w = slice(max(0, i - 12), i + 13)
        if ok[w].sum() < 8: ok[i] = False
    idx = np.where(ok)[0]
    if len(idx) < 10:
        if not obs.get('unsurveyed'): raise SystemExit(f'no surveyed carriageway in {R.s0}..{R.s1}')
        idx = np.arange(n); left[:], right[:] = R.wl, -R.wr
    for arr in (left, right):
        v = arr[idx]; med = median_filter(v, 15, mode='nearest')
        good = np.abs(v - med) < 1.5
        arr[:] = np.interp(np.arange(n), idx[good], v[good])
    # Hold the last measured span past the end of the survey.
    stop = obs.get('surveyEnd', 1e9)
    if (R.s > stop).any():
        j = np.searchsorted(R.s, stop) - 1; left[j:], right[j:] = left[j], right[j]
    # Follow the left kerb and let the width change slowly, so lanes stay parallel past turn pockets.
    left = gaussian_filter1d(left, 4, mode='nearest')
    width = gaussian_filter1d(median_filter(left - right, 41, mode='nearest'), 15, mode='nearest')
    right = left - width
    # Stations inside a fitted run, bridging short gaps such as driveways.
    fitted = np.zeros(n, bool)
    for p, q in zip(idx, idx[1:]):
        if q - p <= 16: fitted[p:q + 1] = True
    if obs.get('unsurveyed'): fitted[:] = True
    end = min(R.s[idx[-1]] + 6, obs.get('surveyEnd', 1e9), R.s1)
    if obs.get('unsurveyed'): end = -1e9
    start = max(R.s[idx[0]] - 40, R.s0)

    at = lambda arr, s: np.interp(s, R.s, arr)
    inset = 0.25  # room for the kerb face

    def fit(P):
        P = np.asarray(P, float).reshape(-1, 2)
        l, r = at(left, P[:, 1]), at(right, P[:, 1])
        wl, wr = at(R.wl, P[:, 1]) - inset, at(R.wr, P[:, 1]) - inset
        return np.stack([-wr + (P[:, 0] - r) / (l - r) * (wl + wr), P[:, 1]], 1)

    def inside(P, pad=0.6):
        return (P[:, 0] < at(left, P[:, 1]) + pad) & (P[:, 0] > at(right, P[:, 1]) - pad) & (P[:, 1] > start) & (P[:, 1] < end)

    def isfit(s): return at(fitted.astype(float), s) > 0.5

    def rigid(W, scale=True):
        """Affine map fixed at W's station: keeps straight lines straight in the world."""
        P = R.proj([W])[0]
        c, F, L = (v[0] for v in R.frame(P[1]))
        k = (at(R.wl, P[1]) + at(R.wr, P[1]) - 2 * inset) / (at(left, P[1]) - at(right, P[1])) if scale else 1.0
        dst = R.world(fit([P]))[0]
        def f(Q):
            e = np.asarray(Q, float).reshape(-1, 2) - W
            return dst + np.outer(e @ F, F) + np.outer((e @ L) * k, L)
        return f, P[1]

    out = {'lines': [], 'polys': [], 'words': [], 'lanes': [], 'areas': []}
    flat = lambda P: [round(float(v), 2) for v in np.asarray(P).ravel()]

    def emit(P, w, col):
        P = np.asarray(P)
        if len(P) < 2 or P[:, 1].max() < R.s0 - 2 or P[:, 1].min() > R.s1 + 2 or np.abs(P[:, 0]).min() > 13: return
        out['lines'].append([col, round(w, 3), *flat(P)])

    def strokes(it):
        st = M['styles'].get(it.get('code'), {'colour': it.get('colour', 'white'), 'pattern': 'solid', 'width': 0.12})
        st = {**st, **obs.get('styles', {}).get(it.get('code'), {})}
        w = max(st['width'], 0.12)
        dash = st.get('dash') if st['pattern'] == 'dash' else None
        if it.get('subtype') == 'stop_line' and it.get('length', 0) > 4: w = obs.get('stopWidth', 0.3)
        col = COL.get(st['colour'], 0)
        S = [(o, w, col, dash) for o in ((-0.11, 0.11) if st.get('double') else (0,))]
        if st.get('secondColour') in COL:
            w2 = max(st.get('secondWidth', 0.1), 0.12)
            S = [(0.5 * w2, w, col, dash), (-0.5 * w, w2, COL[st['secondColour']], dash)]
        return S, st['pattern']

    def pieces(W, dash):
        A = arclen(W)
        if not dash: return [W]
        res, v = [], 0.0
        while v < A[-1] - 0.05:
            res.append(cut(W, A, v, min(A[-1], v + dash[0]))); v += dash[0] + dash[1]
        return res

    # Surveyed lines followed by hand-placed features, as fitted (d, s) polylines.
    traced = {}
    for it in lines:
        W = dens(it['points'], 1.0)
        P = R.proj(W)
        if P[:, 1].max() < R.s0 - 10 or P[:, 1].min() > R.s1 + 10: continue
        Q = fit(P); traced[it['id']] = Q[np.argsort(Q[:, 1])]
        if it['id'] in obs.get('drop', []) or it.get('code') in obs.get('dropCodes', []): continue
        if it.get('code') == 'J' and P[:, 1].min() > obs.get('dropHatchFrom', 1e9): continue
        if it['id'] in obs.get('solidFrom', {}):
            # The last metres of a dashed line run straight on in the world, painted solid.
            cutS, run_ = obs['solidFrom'][it['id']]
            Qs = traced[it['id']]
            a_, b_ = R.world([[np.interp(v, Qs[:, 1], Qs[:, 0]), v] for v in (cutS - 8, cutS)])
            T_ = (b_ - a_) / np.linalg.norm(b_ - a_)
            tail = R.proj(dens([b_, b_ + T_ * run_], 0.5), cutS)
            st_ = M['styles'][it['code']]
            emit(tail, max(st_['width'], 0.15), COL[st_['colour']])
            traced[it['id']] = np.concatenate([Qs[Qs[:, 1] < cutS], tail])
            m_ = P[:, 1] <= cutS; W, P = W[m_], P[m_]
        ext = np.ptp(P, axis=0)
        mid = W[len(W) // 2]; pm = P[len(P) // 2]
        S, pat = strokes(it)
        if P[0, 1] > P[-1, 1]: W, P = W[::-1], P[::-1]
        if pat == 'zigzag':
            A = arclen(W); v = np.arange(0, A[-1], 1.5)
            Z = np.stack([np.interp(v, A, W[:, 0]), np.interp(v, A, W[:, 1])], 1)
            if len(Z) < 2: continue
            W = np.where((np.arange(len(Z)) % 2)[:, None] > 0, offset(Z, 0.15), offset(Z, -0.15)); P = R.proj(W)
        transverse = ext[0] > ext[1] * 1.2 and it.get('length', 0) > 3
        if transverse or (not isfit(pm[1]) and it.get('length', 0) < 12):
            if not (start < pm[1] < end) or abs(pm[0] - 0.5 * (at(left, pm[1]) + at(right, pm[1]))) > 22: continue
            if isfit(pm[1]) and not inside(pm[None], 1.0)[0]: continue
            f, h = rigid(mid)
            for o, w, col, dash in S:
                for q in pieces(offset(W, o) if o else W, dash): emit(R.proj(dens(f(q), 1.0), h), w, col)
            continue
        keep = inside(P)
        if not keep.any(): continue
        # Split into runs that stay inside the carriageway.
        br = np.flatnonzero(np.diff(np.concatenate([[0], keep.astype(int), [0]])))
        for b0, b1 in zip(br[::2], br[1::2]):
            if b1 - b0 < 2: continue
            run = W[b0:b1]
            if it.get('code') in ('B', 'B1', 'B2', 'C', 'E', 'A', 'A1', 'A6', 'L', 'Q', 'F', 'H') and b1 - b0 > 8:
                out['lanes'].append(flat(fit(P[b0:b1:4])))
            for o, w, col, dash in S:
                Q = fit(R.proj(offset(run, o), P[b0, 1]) if o else P[b0:b1])
                for q in pieces(Q, dash): emit(q, w, col)

    for it in items:
        k = it['kind']
        if k == 'yellow_box':
            fp = np.array(it['footprint']); cen = fp.mean(0)
            P = R.proj(dens([*fp, fp[0]], 2))
            small = it['areaM2'] < 200
            if small and inside(R.proj([cen]), 0)[0] and obs.get('darkBoxes'):
                out['areas'].append(['fresh', 1, *flat(fit(R.proj(dens([*fp, fp[0]], 2)[:-1], P[:, 1].mean())))])
            if small and not inside(R.proj([cen]), 0)[0]: continue
            if not small and not inside(P, 4).any(): continue
            f, h = rigid(cen if small else R.world([[0.5 * (at(left, P[:, 1].mean()) + at(right, P[:, 1].mean())), P[:, 1].mean()]])[0])
            # A lane-sized box on a straight run follows its lane.
            if small and isfit(h):
                _, F0, _ = R.frame(h - 10); _, F1, _ = R.frame(h + 10)
                if F0[0] @ F1[0] > 0.995: f = lambda Q, h=h: R.world(fit(R.proj(Q, h)))
            st = M['styles'].get(it.get('code'), {'width': 0.2, 'sideWidth': 0.45})
            side = st.get('sideWidth', 0.45)
            ring = np.array([*fp, fp[0]])
            if small:
                # One closed outline, so the corners of a lane-sized box are mitred.
                loop = [(fp[0] + fp[1]) / 2, *fp[1:], fp[0], (fp[0] + fp[1]) / 2]
                emit(R.proj(dens(f(loop), 1.0), h), -side, 1)
            for q in it.get('strokes', [ring.tolist()]):
                for u, v in zip(q, q[1:]):
                    u, v = np.array(u), np.array(v)
                    onedge = False
                    for e0, e1 in zip(ring, ring[1:]):
                        t = e1 - e0; ln = np.linalg.norm(t)
                        if ln < 1e-6: continue
                        nrm = np.array([-t[1], t[0]]) / ln
                        if abs((u - e0) @ nrm) < 0.4 and abs((v - e0) @ nrm) < 0.4: onedge = True; break
                    if small and onedge: continue
                    emit(R.proj(dens(f([u, v]), 1.0), h), side if onedge else max(st['width'], 0.2), 1)
        elif k in ('arrow', 'word'):
            W = np.array([it['x'], it['z']]); P = R.proj([W])
            if not inside(P, 0)[0]: continue
            h = it['heading']; F = np.array([-math.sin(h), -math.cos(h)]); Rt = np.array([-F[1], F[0]])
            _, RF, _ = R.frame(P[0, 1])
            if F @ RF[0] < 0.5: continue
            o = R.world(fit(P))[0]
            if k == 'arrow':
                for r in ARROWS.get(it['subtype'], ARROWS['straight']):
                    r = np.array(r); Q = dens([*(o + r[:, :1] * Rt + r[:, 1:] * F), o + r[0, 0] * Rt + r[0, 1] * F], 1.5)[:-1]
                    Q = R.proj(Q, P[0, 1])
                    if R.s0 - 6 < Q[0, 1] < R.s1: out['polys'].append([COL.get(it.get('colour'), 0), *flat(Q)])
            elif R.s0 < P[0, 1] < R.s1:
                Q = R.proj([o, o + F * 2, o + Rt], P[0, 1])
                out['words'].append([COL.get(it.get('colour'), 0), it['text'], *flat(Q)])

    # Features read from photos where the survey has none. d is given in fitted route space or as an inset from an edge.
    def place(spec):
        if 'pts' in spec:
            Q = np.array(spec['pts'], float)
            # Catmull-Rom through the control points.
            E_ = np.concatenate([2 * Q[:1] - Q[1:2], Q, 2 * Q[-1:] - Q[-2:-1]]); res = []
            for i in range(1, len(E_) - 2):
                p0, p1, p2, p3 = E_[i - 1:i + 3]
                for t in np.linspace(0, 1, 8, endpoint=False):
                    res.append(0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t ** 3))
            return np.array([*res, Q[-1]])
        s = np.arange(spec['s'][0], spec['s'][1] + 0.01, 2.0)
        if 'follow' in spec:
            Q = traced[spec['follow']]
            return np.stack([np.interp(s, Q[:, 1], Q[:, 0]) + spec.get('off', 0), s], 1)
        if 'd' in spec:
            v = np.array(spec['d'], float)
            return np.stack([np.interp(s, v[:, 0], v[:, 1]), s], 1)
        if 'real' in spec:
            v = spec['real'] if isinstance(spec['real'], list) else [[0, spec['real']], [1e5, spec['real']]]
            v = np.array(v, float)
            return fit(np.stack([np.interp(s, v[:, 0], v[:, 1]), s], 1))
        if 'fromLeft' in spec: d = at(R.wl, s) - inset - spec['fromLeft']
        elif 'fromRight' in spec: d = -at(R.wr, s) + inset + spec['fromRight']
        elif 'frac' in spec: d = -at(R.wr, s) + (at(R.wl, s) + at(R.wr, s)) * spec['frac']
        return np.stack([d, s], 1)
    for spec in obs.get('lines', []):
        P = place(spec)
        if spec.get('lane'): out['lanes'].append(flat(P))
        across = np.ptp(P[:, 0]) > np.ptp(P[:, 1])
        for o in ((-0.11, 0.11) if spec.get('double') else (0,)):
            for q in pieces(P + ([0, o] if across else [o, 0]), spec.get('dash')): emit(q, spec.get('w', 0.12), COL[spec['c']])
    for spec in obs.get('dividers', []):
        # Hatched divider: two edges that open from a point, with slanted bars between.
        C = place(spec); s = C[:, 1]
        half = spec['width'] / 2 * np.clip((s - s[0]) / spec.get('taper', 12), 0, 1)
        A_, B_ = C + np.stack([half, 0 * s], 1), C - np.stack([half, 0 * s], 1)
        emit(A_, 0.15, 0); emit(B_, 0.15, 0); out['lanes'].append(flat(C))
        # Chevrons pointing at oncoming traffic.
        for v in np.arange(s[0] + 6, s[-1] - 2, 3.5):
            c_, h_ = np.interp(v, s, C[:, 0]), np.interp(v, s, half)
            emit([[c_ + h_, v + 1.6], [c_, v], [c_ - h_, v + 1.6]], 0.15, 0)
    for spec in obs.get('boxes', []):
        # Yellow box given as four (d, s) corners.
        Q = np.array(spec['corners'], float); W_ = R.world(Q); h = Q[:, 1].mean()
        mid_ = (W_[0] + W_[1]) / 2
        emit(R.proj(dens([mid_, *W_[1:], W_[0], mid_], 1.0), h), -0.4, 1)
        for i in (0, 1): emit(R.proj(dens([W_[i], W_[i + 2]], 1.0), h), 0.25, 1)
        # Half diagonals from each corner to the middle of the far side.
        for i in range(4):
            j = (i + 2) % 4; k = (j + 1) % 4 if i % 2 == 0 else (j + 3) % 4
            emit(R.proj(dens([W_[i], (W_[j] + W_[k]) / 2], 1.0), h), 0.2, 1)
    for spec in obs.get('areas', []):
        A_, B_ = place(spec['a']), place(spec['b'])
        out['areas'].append([spec['k'], spec.get('v', 1), *flat(np.concatenate([A_, B_[::-1]]))])

    # Wheel paths either side of each lane centre, from neighbouring lane lines.
    LL = [np.reshape(l, (-1, 2)) for l in out['lanes']]
    tracks = []
    for i in range(0, n, 2):
        s_ = R.s[i]
        if not (R.s0 <= s_ <= R.s1) or not fitted[i] or obs.get('unsurveyed'): tracks.append(None); continue
        xs = sorted([R.wl[i] - 0.6, -R.wr[i] + 0.6] + [np.interp(s_, l[:, 1], l[:, 0]) for l in LL if l[0, 1] <= s_ <= l[-1, 1]])
        tracks.append([(s_, (u + v) / 2, v - u) for u, v in zip(xs, xs[1:]) if 2.6 < v - u < 8])
    open_, done = [], []
    for row in tracks:
        nxt = []
        for s_, c_, w_ in row or []:
            m_ = next((t for t in open_ if abs(t[-1][1] - c_) < 0.8), None)
            if m_: open_.remove(m_); m_.append((s_, c_, w_)); nxt.append(m_)
            else: nxt.append([(s_, c_, w_)])
        done += open_; open_ = nxt
    out['lanes'] = [flat([[c_, s_, w_] for s_, c_, w_ in t[::2]]) for t in done + open_ if len(t) > 6]

    debug.append({'s': R.s.tolist(), 'left': left.tolist(), 'right': right.tolist(), 'wl': (R.wl - inset).tolist(), 'wr': (R.wr - inset).tolist(), 'fitted': fitted.tolist(), 'range': [float(start), float(end)]})
    return out


def simplify(P, tol=0.02):
    """Douglas-Peucker on a route-space polyline."""
    if len(P) < 3: return P
    a, b = P[0], P[-1]; t = b - a; n = np.linalg.norm(t)
    if n < 1e-6:
        # Closed outline: simplify its two halves.
        k = len(P) // 2
        return np.concatenate([simplify(P[:k + 1], tol)[:-1], simplify(P[k:], tol)]) if np.ptp(P, axis=0).max() > 1e-6 else P[[0, -1]]
    e = np.abs((P[:, 0] - a[0]) * t[1] - (P[:, 1] - a[1]) * t[0]) / n
    i = int(e.argmax())
    if e[i] <= tol: return P[[0, -1]]
    return np.concatenate([simplify(P[:i + 1], tol)[:-1], simplify(P[i:], tol)])


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--geo', required=True); ap.add_argument('--route', required=True); ap.add_argument('--out', required=True)
    ap.add_argument('--observed', required=True); ap.add_argument('--debug')
    ap.add_argument('--level', type=int, default=0)
    a = ap.parse_args()
    J, obs = json.load(open(a.route)), json.load(open(a.observed))
    cache = {}
    def G(n):
        if n not in cache: cache[n] = json.load(open(f'{a.geo}/{n}.json'))
        return cache[n]
    out = {'s0': obs['span'][0], 's1': obs['span'][1], 'lines': [], 'polys': [], 'words': [], 'lanes': [], 'areas': [], 'edges': obs.get('edges', []), 'cars': obs.get('cars', [])}
    debug = []
    for sec in obs['sections']:
        s0, s1 = sec['s']
        R = Route({'s0': s0, 'len': s1 - s0, 'rows': [r for r in J['rows'] if s0 - 40 <= r[0] <= s1 + 40]})
        o = section(R, {'styles': obs.get('styles', {}), **sec}, G, a.level, debug)
        for c, w, *p in o['lines']:
            P = simplify(np.reshape(p, (-1, 2)))
            if P[:, 1].max() < s0 - 15 or P[:, 1].min() > s1 + 15: continue
            out['lines'].append([c, w, *[round(float(v), 2) for v in P.ravel()]])
        for k in ('polys', 'words', 'lanes', 'areas'): out[k] += o[k]
        print(sec.get('name', ''), {k: len(v) for k, v in o.items()}, 'fitted', debug[-1]['range'])
    json.dump(out, open(a.out, 'w'), separators=(',', ':'))
    if a.debug: json.dump(debug, open(a.debug, 'w'))


if __name__ == '__main__':
    main()
