"""Measure a systematic shift between LTA and OSM geometry.

Each estimate is the (dx, dz) that would have to be added to LTA coordinates to sit on OSM.
"""
import math

import numpy as np
import shapely
from shapely.geometry import LineString, Point

from .network import sign


def robust_point_shift(d, iters=8):
    d = np.asarray(d, float)
    if len(d) < 8:
        return None
    s = np.median(d, 0)
    for _ in range(iters):
        r = np.hypot(*(d - s).T)
        k = max(1.0, 2.5 * np.median(r))
        w = np.where(r < k, (1 - (r / k) ** 2) ** 2, 0)
        s = (d * w[:, None]).sum(0) / max(w.sum(), 1e-9)
    r = np.hypot(*(d - s).T)
    return s, float(np.median(r)), len(d)


def robust_lateral_shift(N, t, iters=10):
    """Least-squares 2D shift from lateral offsets t measured along normals N."""
    if len(t) < 30:
        return None
    N, t = np.asarray(N), np.asarray(t)
    keep = np.abs(t) < 5
    N, t = N[keep], t[keep]
    if len(t) < 30:
        return None
    s = np.zeros(2)
    for _ in range(iters):
        r = np.abs(t - N @ s)
        k = max(0.75, 3 * np.median(r))
        w = np.where(r < k, (1 - (r / k) ** 2) ** 2, 0)
        A = (N * w[:, None]).T @ N
        if np.linalg.cond(A) > 50:
            return None
        s = np.linalg.solve(A, (N * (w * t)[:, None]).sum(0))
    return s, float(np.median(np.abs(t - N @ s))), len(t)


def lateral(osm_pts_dirs, lta_geoms, r=5.0):
    """Lateral offsets from OSM sample points to the nearest parallel LTA line."""
    if not lta_geoms:
        return np.zeros((0, 2)), np.zeros(0)
    G = np.array(lta_geoms, dtype=object)
    tr = shapely.STRtree(G)
    N, T = [], []
    for p, u in osm_pts_dirs:
        best = None
        pt = Point(p)
        for j in tr.query(pt, predicate="dwithin", distance=r):
            g = G[j]
            s = g.project(pt)
            if s < 0.5 or s > g.length - 0.5:
                continue
            a, b, q = g.interpolate(s - 2), g.interpolate(s + 2), g.interpolate(s)
            v = np.array([b.x - a.x, b.y - a.y]); v /= max(np.hypot(*v), 1e-9)
            if abs(v @ u) < 0.97:
                continue
            off = np.array([p[0] - q.x, p[1] - q.y])
            n = np.array([-u[1], u[0]])
            dist = np.hypot(*off)
            if best is None or dist < best[0]:
                best = (dist, n, off @ n)
        if best:
            N.append(best[1]); T.append(best[2])
    return np.array(N).reshape(-1, 2), np.array(T)


def samples(lines, step=15.0, cap=4000):
    out = []
    for g in lines:
        for s in np.arange(step / 2, g.length, step):
            a, b, p = g.interpolate(max(0, s - 3)), g.interpolate(min(g.length, s + 3)), g.interpolate(s)
            u = np.array([b.x - a.x, b.y - a.y])
            if np.hypot(*u) > 1:
                out.append(((p.x, p.y), u / np.hypot(*u)))
    if len(out) > cap:
        out = out[:: math.ceil(len(out) / cap)]
    return out


def _rec(res):
    if res is None:
        return None
    s, spread, n = res
    return {"dx": round(float(s[0]), 2), "dz": round(float(s[1]), 2), "magnitude": round(float(np.hypot(*s)), 2),
            "medianResidual": round(spread, 2), "samples": int(n)}


def measure(net, osm, lta, P, T, E, L, R, walks):
    out = {}
    # 1. bus stops matched by stop number
    stops = {t.get("ref"): (x, z) for x, z, t in osm.nodes.values() if t.get("highway") == "bus_stop" and t.get("ref")}
    d = [(stops[a["BUS_STOP_N"]][0] - g.x, stops[a["BUS_STOP_N"]][1] - g.y) for _, g, a in lta.get("BusStopLocation", [])
         if a.get("BUS_STOP_N") in stops and math.dist(stops[a["BUS_STOP_N"]], (g.x, g.y)) < 20]
    out["busStops"] = _rec(robust_point_shift(d))
    # 2. ERP gantries on nodes
    gan = [g for _, g, a in lta.get("ERPGantry", []) if a.get("TYP_CD") == "P"]
    d = []
    if gan:
        tr = shapely.STRtree(gan)
        for x, z, t in osm.nodes.values():
            if t.get("highway") == "toll_gantry":
                g = gan[tr.nearest(Point(x, z))]
                c = g.interpolate(0.5, normalized=True)
                if math.dist((x, z), (c.x, c.y)) < 15:
                    d.append((x - c.x, z - c.y))
    out["erpGantries"] = _rec(robust_point_shift(d))
    # 3. centre between kerbs versus OSM centreline on at-grade through roads
    ok = np.array([sign(net.level[i]) == 0 and net.edges[i]["class"] not in ("service",) and not net.edges[i]["link"] for i in E], bool).reshape(-1)
    ok = ok & np.isfinite(L + R)
    left = np.column_stack((T[:, 1], -T[:, 0]))
    out["kerbCentres"] = _rec(robust_lateral_shift(left[ok], -(L[ok] - R[ok]) / 2))
    # 4. crossings
    wc = [LineString(w["points"]) for w in walks if w.get("subtype") == "crossing" and not w.get("tunnel")]
    N, t = lateral(samples(wc, 6.0), [g for _, g, _ in lta.get("RoadCrossing", [])])
    out["crossings"] = _rec(robust_lateral_shift(N, t))
    cyc = [LineString(w["points"]) for w in walks if w.get("class") == "cycleway"]
    N, t = lateral(samples(cyc), [g for _, g, _ in lta.get("CyclingPath", [])], 4.0)
    out["cycleways"] = _rec(robust_lateral_shift(N, t))

    out = {k: v for k, v in out.items() if v}
    applied = None
    if len(out) >= 3:
        V = np.array([[v["dx"], v["dz"]] for v in out.values()])
        m = np.median(V, 0)
        mag = float(np.hypot(*m))
        agree = ((V @ (m / max(mag, 1e-9))) > 0.5 * mag).mean()
        # A real datum or projection error is large and shows the same way in every comparison.
        if mag >= 1.0 and agree >= 0.75:
            applied = [round(float(m[0]), 2), round(float(m[1]), 2)]
    return {"methods": out, "applied": applied,
            "rule": "correct only if >=3 methods agree on a median shift of at least 1.0 m"}
