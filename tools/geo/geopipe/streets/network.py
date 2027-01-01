"""Geometry and road-matching helpers in world x/z."""
import math
from collections import defaultdict

import numpy as np
import shapely
from shapely.geometry import LineString, Point


def wrap(h):
    h = (h + math.pi) % (2 * math.pi) - math.pi
    return round(h, 3)


def heading_of(dx, dz):
    """Contract heading of a direction vector: 0 = north (-z), positive counter-clockwise."""
    return math.atan2(-dx, -dz)


def heading_from_bearing(deg):
    return wrap(-math.radians(deg))


def axis_diff(a, b):
    """Angle between two undirected axes."""
    d = abs(a - b) % math.pi
    return min(d, math.pi - d)


def dir_diff(a, b):
    d = abs(a - b) % (2 * math.pi)
    return min(d, 2 * math.pi - d)


def tree(geoms):
    return shapely.STRtree(list(geoms))


def edge_level(e):
    """-1 below ground, 0 at grade (including low river bridges), 1 or 2 elevated."""
    if e.get("tunnel"):
        return -1
    if e.get("bridge"):
        lay = e.get("layer") or 1
        base = e.get("class", "").replace("_link", "")
        if lay >= 1 and base in ("motorway", "trunk"):
            return min(2, lay)
        return 1 if lay >= 2 or (lay == 1 and e.get("length", 0) > 120 and base in ("primary", "secondary")) else 0
    return 0


def sign(v):
    return (v > 0) - (v < 0)


class Net:
    def __init__(self, edges, nodes=()):
        self.edges = edges
        self.geoms = np.array([LineString(e["points"]) for e in edges], dtype=object)
        self.tree = shapely.STRtree(self.geoms)
        self.pts = [np.asarray(e["points"], float) for e in edges]
        self.cum = [np.concatenate(([0], np.cumsum(np.hypot(*np.diff(p, axis=0).T)))) for p in self.pts]
        self.level = [edge_level(e) for e in edges]
        self.degree = {n["id"]: n.get("degree", 0) for n in nodes}
        self.at = defaultdict(list)
        for i, e in enumerate(edges):
            self.at[e["from"]].append(i)
            self.at[e["to"]].append(i)
        self.index = {e["id"]: i for i, e in enumerate(edges)}
        self.names = [set() for _ in edges]
        self.shift = {}  # edge index -> offset of the measured carriageway centre from the OSM line

    def length(self, i):
        return float(self.cum[i][-1])

    def point(self, i, s):
        p, c = self.pts[i], self.cum[i]
        return np.array([np.interp(s, c, p[:, 0]), np.interp(s, c, p[:, 1])])

    def tangent(self, i, s, h=3.0):
        L = self.length(i)
        a, b = max(0.0, s - h), min(L, s + h)
        v = self.point(i, b) - self.point(i, a)
        n = math.hypot(*v)
        return v / n if n > 0 else np.array([0.0, -1.0])

    def project(self, i, x, z):
        """(s, signed offset positive to the left of travel, distance)."""
        g = self.geoms[i]
        p = Point(x, z)
        s = g.project(p)
        q, t = self.point(i, s), self.tangent(i, s)
        v = np.array([x, z]) - q
        left = t[1] * v[0] - t[0] * v[1]
        return s, left, float(math.hypot(*v))

    def near(self, geom, r):
        idx = self.tree.query(geom, predicate="dwithin", distance=r)
        if len(idx) == 0:
            return []
        d = shapely.distance(geom, self.geoms[idx])
        return sorted(zip(d.tolist(), idx.tolist()))

    def flow(self, i, x, z):
        """Unit vector of traffic at the side of the road nearest (x, z). Singapore keeps left."""
        s, left, _ = self.project(i, x, z)
        t = self.tangent(i, s)
        if not self.edges[i]["oneway"] and left < 0:
            t = -t
        return t

    def match(self, x, z, level=0, r=60.0, flow=None, axis=None, cross=None, service_penalty=2.0, codes=None, code=None, keep_left=False, against=False):
        """Best edge index for a feature, or None.

        flow: heading of the traffic the feature serves; axis: undirected heading parallel
        to the road; cross: undirected heading perpendicular to the road. keep_left penalises
        two-way edges where that traffic would be on the wrong side of the carriageway centre.
        against favours one-way edges (the caller has already reversed `flow`).
        """
        cands = self.near(Point(x, z), r if r < 30 else 30)
        if not cands and r > 30:
            cands = self.near(Point(x, z), r)
        best, bi = 1e9, None
        for d, i in cands:
            e = self.edges[i]
            score = max(0.0, d - e["width"] * 0.25)
            if level is not None and sign(self.level[i]) != sign(level):
                score += 25 if (self.level[i] < 0 or level != 0) else 12
            if e["class"] == "service":
                score += service_penalty
            if code and codes is not None and codes[i] == code:
                score -= 3
            if flow is not None or axis is not None or cross is not None:
                s, left, _ = self.project(i, x, z)
                h = heading_of(*self.tangent(i, s))
                if flow is not None:
                    a = dir_diff(flow, h) if e["oneway"] else axis_diff(flow, h)
                    score += 14 * min(1.0, a / (math.pi / 2))
                    if keep_left and not e["oneway"]:
                        margin = self.margin(i, left, flow, h)
                        if margin < 0:
                            score += min(8.0, 2.0 - 3.0 * margin)
                    if against and not e["oneway"]:
                        score += 5   # these signs nearly always stand at a one-way exit
                elif axis is not None:
                    score += 10 * axis_diff(axis, h) / (math.pi / 2)
                else:
                    score += 10 * (1 - axis_diff(cross, h) / (math.pi / 2))
            if score < best:
                best, bi = score, i
        return bi

    def margin(self, i, left, flow, h):
        """How far traffic heading `flow` at offset `left` is to the left of the carriageway centre."""
        rel = left - self.shift.get(i, 0.0)
        return rel if dir_diff(flow, h) < math.pi / 2 else -rel

    def id(self, i):
        return None if i is None else self.edges[i]["id"]


def line_axis(g):
    c = shapely.get_coordinates(g)
    v = c[-1] - c[0]
    return heading_of(*v) if math.hypot(*v) > 0.5 else None


def mid(g):
    p = g.interpolate(0.5, normalized=True)
    return p.x, p.y


def segments(geoms):
    """Explode polylines into (A, B, owner) arrays."""
    A, B, O = [], [], []
    for i, g in enumerate(geoms):
        c = shapely.get_coordinates(g)
        if len(c) < 2:
            continue
        A.append(c[:-1]); B.append(c[1:]); O.append(np.full(len(c) - 1, i))
    if not A:
        return np.zeros((0, 2)), np.zeros((0, 2)), np.zeros(0, int)
    return np.concatenate(A), np.concatenate(B), np.concatenate(O)


class SegIndex:
    """Vectorised ray casting against segments."""

    def __init__(self, geoms):
        self.A, self.B, self.O = segments(geoms)
        D = self.B - self.A
        self.D = D
        self.U = D / np.maximum(np.hypot(D[:, 0], D[:, 1]), 1e-9)[:, None]
        self.tree = shapely.STRtree(shapely.linestrings(np.stack([self.A, self.B], 1))) if len(D) else None

    def cast(self, P, N, reach):
        """For rays from each P[k] along -N..+N, return (ray index, signed distance, segment index)."""
        if self.tree is None or len(P) == 0:
            z = np.zeros(0, int)
            return z, np.zeros(0), z
        rays = shapely.linestrings(np.stack([P - N * reach[:, None], P + N * reach[:, None]], 1))
        k, j = self.tree.query(rays, predicate="intersects")
        n, d, w = N[k], self.D[j], self.A[j] - P[k]
        den = n[:, 0] * d[:, 1] - n[:, 1] * d[:, 0]
        den = np.where(np.abs(den) < 1e-9, np.nan, den)
        t = (w[:, 0] * d[:, 1] - w[:, 1] * d[:, 0]) / den
        ok = np.isfinite(t)
        return k[ok], t[ok], j[ok]
