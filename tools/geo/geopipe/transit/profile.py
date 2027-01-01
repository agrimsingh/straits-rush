"""Joint vertical profile for tunnels near coverage: fixed platforms, limited grades, clearance at crossings."""
import math
from itertools import combinations

import numpy as np
from shapely.geometry import LineString

STEP = 25.0


class Hop:
    """One inter-station stretch sampled every ~25 m, with pinned heights joined by straight grades."""

    def __init__(self, d, i, y0, y1, half, grade, ground):
        self.d, self.s0, self.s1 = d, d.pos[i], d.pos[i + 1]
        self.n = n = max(2, math.ceil((self.s1 - self.s0) / STEP))
        self.s = np.linspace(self.s0, self.s1, n + 1)
        self.ds = self.s[1] - self.s[0]
        # keep trains level beside the platform where the grade allows
        k = int(half // self.ds)
        self.k = k if abs(y1 - y0) / max(1.0, (n - 2 * k) * self.ds) < 0.03 else 0
        self.rise = max(grade, abs(y1 - y0) / ((n - 2 * self.k) * self.ds) * 1.01) * self.ds
        self.idx = np.arange(n + 1)
        self.base = np.interp(self.idx, [self.k, n - self.k], [y0, y1])
        self.top = np.maximum([ground(*d.track.at(s)) - 7 for s in self.s], self.base)
        self.pins = {self.k: y0, n - self.k: y1}
        self.line = LineString(d.track.sub(self.s0, self.s1))
        self.codes = tuple(sorted(d.codes[i:i + 2]))

    def slot(self, q):
        s = self.d.track.project(q, self.s0, self.s1)[0]
        return min(max(round((s - self.s0) / self.ds), self.k), self.n - self.k)

    def span(self, a, b):
        """Heights reachable at slots a..b."""
        lo, hi = -1e9, 1e9
        for j, y in self.pins.items():
            r = self.rise * max(0, a - j, j - b)
            lo, hi = max(lo, y - r), min(hi, y + r)
        return lo, max(lo, min(hi, float(self.top[a:b + 1].min())))

    def build(self):
        js = sorted(self.pins)
        return np.interp(self.idx, js, [self.pins[j] for j in js])


def merged(side):
    """[(hop, first slot, last slot, (lo, hi), natural height)]"""
    out = {}
    for h, j in side:
        a, b = out.get(h, (j, j))
        out[h] = (min(a, j), max(b, j))
    return [(h, a, b, h.span(a, b), float(h.base[a:b + 1].mean())) for h, (a, b) in out.items()]


def place(upper, lower, gap):
    """Cheapest (cost, heights) letting every upper track clear every lower one."""
    nat = [p[4] for p in upper + lower]
    best = None
    for c in np.arange(min(nat) - 6, max(nat) + gap + 6, 0.25):
        U = [min(max(max(y, c), lo), hi) for *_, (lo, hi), y in upper]
        L = [min(max(min(y, c - gap), lo), hi) for *_, (lo, hi), y in lower]
        short = max(0.0, gap - (min(U) - max(L)))
        cost = sum((v - y) ** 2 for v, y in zip(U + L, nat)) + 500 * short ** 2
        if best is None or cost < best[0]:
            best = (cost, U + L)
    return best


def solve(dirs, knots, region, rank, half, forced_above, ground, gap=8.3, grade=0.033):
    """Rewrites `knots` in place for underground hops touching `region`. Returns the number of crossings handled."""
    hops = []
    for d in dirs:
        kn = np.asarray(knots[d.id])
        ys = np.interp(d.pos, kn[:, 0], kn[:, 1])
        for i in range(len(d.codes) - 1):
            a, b = d.pos[i], d.pos[i + 1]
            at = [d.track.at(s) for s in (a, (a + b) / 2, b)]
            if b - a >= 100 and any(region.contains(*q) for q in at) and ys[i] < ground(*at[0]) - 5 and ys[i + 1] < ground(*at[2]) - 5:
                hops.append(Hop(d, i, float(ys[i]), float(ys[i + 1]), half(d), grade, ground))

    # crossings between the same two stretches of line close together form one bundle
    bundles = []
    for a, b in combinations(hops, 2):
        if a.d.line == b.d.line or not a.line.intersects(b.line):
            continue
        a, b = (b, a) if rank(a.d) > rank(b.d) else (a, b)
        X = a.line.intersection(b.line)
        for p in getattr(X, "geoms", [X]):
            if p.geom_type != "Point":
                continue
            q, key = (p.x, p.y), (a.d.line, a.codes, b.d.line, b.codes)
            hit = next((x for x in bundles if x[0] == key and math.dist(x[1], q) < 250), None)
            if not hit:
                hit = (key, q, [])
                bundles.append(hit)
            hit[2].append((a, a.slot(q), b, b.slot(q)))

    # most constrained bundles choose first
    room = lambda cs: min(np.ptp(h.span(j, j)) for c in cs for h, j in ((c[0], c[1]), (c[2], c[3])))
    for (la, _, lb, _), q, cs in sorted(bundles, key=lambda x: room(x[2])):
        A, B = merged([(c[0], c[1]) for c in cs]), merged([(c[2], c[3]) for c in cs])
        options = [(B, A)] if forced_above(q, la, lb) else [(A, B), (B, A)]
        trials = []
        for n, (up, low) in enumerate(options):
            cost, ys = place(up, low, gap)
            trials.append((cost + 10 * n, n, up + low, ys))  # near-ties keep the older line on top
        _, _, pins, ys = min(trials, key=lambda t: t[:2])
        for (h, a, b, _, _), y in zip(pins, ys):
            for j in (a, b):
                h.pins.setdefault(j, float(y))

    for h in hops:
        knots[h.d.id] = sorted([k for k in knots[h.d.id] if not h.s0 < k[0] < h.s1] + list(zip(h.s[1:-1].tolist(), h.build()[1:-1].tolist())))
    return sum(len(x[2]) for x in bundles)
