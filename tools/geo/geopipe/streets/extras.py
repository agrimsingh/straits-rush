"""Per-edge measurements: kerb offsets, LTA road code, bus lanes."""
import math
from collections import Counter, defaultdict

import numpy as np
import shapely

from .codes import LANES, ROAD_CAT
from .network import SegIndex, sign

MAX_REACH = 30.0
LANE_BAND = (2.7, 5.5)   # plausible kerb-to-kerb metres per tagged lane on multi-lane edges
TWO_LANE_EXTRA = 3.0     # a shoulder or kerbside parking strip on two-lane roads
OFF_CENTRE = 4.0         # ratio between the two kerb offsets that is flagged


def lanes_band(e):
    """Accepted width range of an edge with two or more tagged lanes, else None."""
    n = e.get("lanes") or 0
    if n < 2 or e.get("lanesEstimated", True):
        return None
    extra = TWO_LANE_EXTRA if n == 2 else 0.0
    return LANE_BAND[0] * n, LANE_BAND[1] * n + extra


def off_centre(l, r):
    return max(l, r) > OFF_CENTRE * min(l, r)


def stations(net, step=8.0, margin=6.0):
    """Sample points along every edge, avoiding the junction ends of longer edges."""
    P, T, E = [], [], []
    for i, e in enumerate(net.edges):
        L = net.length(i)
        a = min(margin if net.degree.get(e["from"], 0) > 2 else 0.5, L * 0.3)
        b = L - min(margin if net.degree.get(e["to"], 0) > 2 else 0.5, L * 0.3)
        n = int(min(25, max(1, round((b - a) / step))))
        for s in a + (np.arange(n) + 0.5) * (b - a) / n:
            P.append(net.point(i, s)); T.append(net.tangent(i, s)); E.append(i)
    if not P:
        return np.zeros((0, 2)), np.zeros((0, 2)), np.zeros(0, int)
    return np.array(P), np.array(T), np.array(E)


class KerbCaster:
    def __init__(self, net, kerbs):
        self.net = net
        self.kerbs = SegIndex(kerbs)
        self.roads = SegIndex(net.geoms)

    def measure(self, P, T, E):
        """(left, right) kerb distance per station; NaN where unknown."""
        net = self.net
        reach = np.array([min(MAX_REACH, max(8.0, net.edges[i]["width"] * 1.6 + 4)) for i in E], float).reshape(-1)
        left = np.column_stack((T[:, 1], -T[:, 0]))
        k, t, j = self.kerbs.cast(P, left, reach)
        par = np.abs((self.kerbs.U[j] * T[k]).sum(1)) > 0.6
        k, t = k[par], t[par]
        L = np.full(len(P), np.inf); R = np.full(len(P), np.inf)
        m = t > 0
        np.minimum.at(L, k[m], t[m])
        np.minimum.at(R, k[~m], -t[~m])
        # another parallel carriageway before the kerb means this side is open (merge or fork)
        k2, t2, j2 = self.roads.cast(P, left, reach)
        o = self.roads.O[j2]
        other = (o != E[k2]) & (np.abs(t2) > 1.5) & (np.abs((self.roads.U[j2] * T[k2]).sum(1)) > 0.85)
        if other.any():
            lv = np.array([sign(v) for v in net.level])
            svc = np.array([e["class"] == "service" for e in net.edges])
            other &= (lv[o] == lv[E[k2]]) & (~svc[o] | svc[E[k2]])
        k2, t2 = k2[other], t2[other]
        L[k2[(t2 > 0) & (t2 < L[k2])]] = np.inf
        R[k2[(t2 < 0) & (-t2 < R[k2])]] = np.inf
        L[~np.isfinite(L)] = np.nan
        R[~np.isfinite(R)] = np.nan
        return L, R


def match_sections(net, sections):
    """Per edge (code, category) of the parallel LTA road section."""
    codes, cats = [None] * len(net.edges), [None] * len(net.edges)
    if not sections:
        return codes, cats
    by_code = defaultdict(Counter)
    for _, _, a in sections:
        if a.get("RD_CD") and a.get("RD_CATG_NA") in ROAD_CAT:
            by_code[a["RD_CD"]][a["RD_CATG_NA"]] += 1
    sg = np.array([g for _, g, _ in sections], dtype=object)
    idx = SegIndex(list(sg))
    for i, e in enumerate(net.edges):
        L = net.length(i)
        votes = Counter()
        r = 8 if e["class"] == "service" else 16
        for f in (0.25, 0.5, 0.75):
            p, t = net.point(i, L * f), net.tangent(i, L * f, 6)
            pt = shapely.Point(p)
            js = idx.tree.query(pt, predicate="dwithin", distance=r)
            best, bo = 1e9, None
            for j in js:
                par = abs(idx.U[j] @ t)
                if par < 0.8:
                    continue
                a, d = idx.A[j], idx.D[j]
                u = np.clip((p - a) @ d / max(d @ d, 1e-9), 0, 1)
                dist = math.dist(p, a + u * d)
                cat = sections[idx.O[j]][2].get("RD_CATG_NA")
                dist += (1 - par) * 30 + (8 if (cat == "CAT1") != (e["class"] == "motorway") and cat in ROAD_CAT else 0)
                if dist < best:
                    best, bo = dist, idx.O[j]
            if bo is not None:
                votes[bo] += 1
        if votes:
            a = sections[votes.most_common(1)[0][0]][2]
            codes[i] = a.get("RD_CD")
            cat = a.get("RD_CATG_NA")
            cats[i] = ROAD_CAT.get(cat) or (ROAD_CAT[by_code[codes[i]].most_common(1)[0][0]] if by_code.get(codes[i]) else None)
    return codes, cats


def fallback_codes(net, codes, layer_data):
    """Fill missing codes from the code the LTA markings on that edge carry."""
    votes = defaultdict(Counter)
    for g, code, lev in layer_data:
        p = g if g.geom_type == "Point" else g.interpolate(0.5, normalized=True)
        i = net.match(p.x, p.y, lev, r=10, service_penalty=10)
        if i is not None and codes[i] is None:
            votes[i][code] += 1
    for i, v in votes.items():
        codes[i] = v.most_common(1)[0][0]


def measure_widths(net, L, R, E, rejected=None):
    """edge index -> (left, right, coverage). `rejected`, when given, turns on the per-lane plausibility band and collects dropped edges."""
    out = {}
    if len(E) == 0:
        return out
    starts = np.flatnonzero(np.r_[True, E[1:] != E[:-1], True])
    for a, b in zip(starts[:-1], starts[1:]):
        i = int(E[a])
        e = net.edges[i]
        if e["tunnel"]:
            continue  # LTA kerbs carry no level; underground roads are not kerbed in this layer
        l, r = L[a:b], R[a:b]
        w = l + r
        lo = max(2.5, e["width"] * 0.45)
        hi = e["width"] * 2.2 + 3
        ok = (w >= lo) & (w <= hi)
        if ok.sum() == 0 or ok.mean() < 0.4:
            continue
        res = (float(np.median(l[ok])), float(np.median(r[ok])), float(ok.mean()))
        band = lanes_band(e)
        if rejected is not None and band and not band[0] <= round(res[0] + res[1], 2) <= band[1]:
            # drop the stray cross-sections (missed or foreign kerb) when enough plausible ones remain
            good = ok & (w >= band[0]) & (w <= band[1])
            res = (float(np.median(l[good])), float(np.median(r[good])), float(good.mean())) if good.sum() else None
            if res is None or res[2] < 0.4 or not band[0] <= round(res[0] + res[1], 2) <= band[1]:
                rejected.add(i)
                continue
        out[i] = res
    return out


def bus_lanes(net, lanes, levels):
    """edge index -> {type, sides} from parallel bus-lane markings."""
    acc = defaultdict(lambda: defaultdict(float))
    solid = defaultdict(lambda: defaultdict(float))
    for (_, g, a), lev in zip(lanes, levels):
        st = LANES.get(a.get("TYP_CD"))
        if not st or "busLane" not in st:
            continue
        c = shapely.get_coordinates(g.simplify(0.3))
        for p, q in zip(c[:-1], c[1:]):
            seg = math.dist(p, q)
            if seg < 0.5:
                continue
            n = max(1, int(seg // 10))
            u = (q - p) / seg
            for k in range(n):
                m = p + (q - p) * (k + 0.5) / n
                best = None
                for d, i in net.near(shapely.Point(m), 14):
                    e = net.edges[i]
                    if e["class"] == "service" or sign(net.level[i]) != sign(lev):
                        continue
                    s, left, _ = net.project(i, *m)
                    if abs(net.tangent(i, s) @ u) < 0.9:
                        continue
                    # bus lanes run on the left of their direction of travel
                    if e["oneway"] and left < -1.5:
                        continue
                    score = abs(left - e["width"] * 0.5 + 3.3) if e["oneway"] else max(0, abs(left) - e["width"] * 0.5)
                    if best is None or score < best[0]:
                        best = (score, i, "left" if e["oneway"] or left > 0 else "right")
                if best:
                    key = (best[1], best[2])
                    acc[key][st["busLane"]] += seg / n
                    if st["pattern"] == "solid":
                        solid[key][st["busLane"]] += seg / n
    out = {}
    for (i, side), v in acc.items():
        tot = sum(v.values())
        L = net.length(i)
        if tot < min(15.0, L * 0.4) or tot < 3:
            continue
        src = solid.get((i, side)) or v
        typ = max(src, key=src.get)
        rec = out.setdefault(i, {"type": typ, "sides": [], "source": "lta"})
        rec["sides"] = sorted(set(rec["sides"]) | {side})
        if typ == "full_day":
            rec["type"] = typ
    for i, e in enumerate(net.edges):
        if i not in out and e.get("busLanes"):
            side = ["left"] if e["oneway"] or e["busLanes"] < 2 else ["left", "right"]
            out[i] = {"type": "normal" if e.get("busLanesConditional") else "unknown", "sides": side, "source": "osm"}
    return out
