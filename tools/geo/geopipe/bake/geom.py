"""Quantized geometry helpers: detection, clipping on the integer grid, triangulation."""
import math
import numpy as np
import mapbox_earcut
import shapely
from shapely.geometry import Polygon, LineString, box

from ..common import polys, lines
from ..frame import TILE
from .codec import FORM_AREA, FORM_LINE, FORM_NONE, FORM_POINT


def is_num(v):
    return isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)


def is_pt(p):
    return isinstance(p, (list, tuple)) and len(p) == 2 and is_num(p[0]) and is_num(p[1])


def is_path(v, n):
    return isinstance(v, list) and len(v) >= n and all(map(is_pt, v)) and len({len(p) for p in v}) == 1


def detect(rec):
    """Geometry form of a record following the shared conventions."""
    form = rec.get("form")
    fp, pts = rec.get("footprint"), rec.get("points")
    area = form in (None, "area") and is_path(fp, 3) and len(fp[0]) == 2 and (
        rec.get("holes") in (None, []) or (isinstance(rec["holes"], list) and all(is_path(h, 3) and len(h[0]) == 2 for h in rec["holes"])))
    if area:
        return FORM_AREA
    if form in (None, "line") and is_path(pts, 2) and len(pts[0]) == 2:
        return FORM_LINE
    if form in (None, "point") and is_num(rec.get("x")) and is_num(rec.get("z")):
        return FORM_POINT
    return FORM_NONE


GEOM_KEYS = {FORM_AREA: ("footprint", "holes"), FORM_LINE: ("points",), FORM_POINT: ("x", "z"), FORM_NONE: ()}


def quant(pts, q):
    return np.round(np.asarray(pts, np.float64).reshape(-1, 2) * q).astype(np.int64)


def area2(r):
    """Twice the signed shoelace area."""
    r = np.asarray(r, np.int64)
    s = np.roll(r, -1, axis=0)
    return int(np.sum(r[:, 0] * s[:, 1] - s[:, 0] * r[:, 1]))


def to_shapely(rings):
    rs = [r.astype(np.float64) for r in rings]
    g = Polygon(rs[0], rs[1:])
    if not g.is_valid:
        g = shapely.make_valid(g, method="structure", keep_collapsed=False)
        if g.geom_type not in ("Polygon", "MultiPolygon"):
            g = shapely.MultiPolygon(polys(g, 0))
    return g


def from_shapely(p):
    """Polygon in integer space -> rings in the shared winding."""
    def conv(c, outer):
        r = np.round(np.asarray(c)[:-1, :2]).astype(np.int64)
        keep = np.any(r != np.roll(r, 1, axis=0), axis=1)
        r = r[keep]
        if len(r) < 3:
            return None
        a = area2(r)
        if a == 0:
            return None
        return r[::-1].copy() if (a < 0) != outer else r
    o = conv(p.exterior.coords, True)
    if o is None:
        return None
    return [o] + [h for h in (conv(i.coords, False) for i in p.interiors) if h is not None]


def triangulate(rings):
    """Earcut indices into the concatenated rings; every triangle faces up (negative shoelace)."""
    v = np.concatenate(rings) - rings[0][0]
    ends = np.cumsum([len(r) for r in rings]).astype(np.uint32)
    t = np.asarray(mapbox_earcut.triangulate_float64(v.astype(np.float64), ends), np.int64).reshape(-1, 3)
    if not len(t):
        return np.zeros(0, np.uint32)
    a, b, c = v[t[:, 0]], v[t[:, 1]], v[t[:, 2]]
    s = (b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (c[:, 0] - a[:, 0]) * (b[:, 1] - a[:, 1])
    t = t[s != 0].copy()
    flip = s[s != 0] > 0
    t[flip] = t[flip][:, ::-1]
    return t.ravel()


class Grid:
    def __init__(self, bounds, q):
        self.q, self.T = q, TILE * q
        x0, z0, x1, z1 = bounds
        self.tx0, self.tz0 = math.floor(x0 / TILE), math.floor(z0 / TILE)
        self.tx1, self.tz1 = math.ceil(x1 / TILE), math.ceil(z1 / TILE)

    def cell(self, x, z):
        """Owning tile (clamped into coverage) of integer coords."""
        tx = min(max(int(x) // self.T, self.tx0), self.tx1 - 1)
        tz = min(max(int(z) // self.T, self.tz0), self.tz1 - 1)
        return tx, tz

    def has(self, t):
        return self.tx0 <= t[0] < self.tx1 and self.tz0 <= t[1] < self.tz1

    def rect(self, tx, tz):
        T = self.T
        return box(tx * T, tz * T, (tx + 1) * T, (tz + 1) * T)

    def origin(self, t):
        return (t[0] * self.T, t[1] * self.T)

    def cells(self):
        return [(tx, tz) for tz in range(self.tz0, self.tz1) for tx in range(self.tx0, self.tx1)]

    def split(self, g, piece):
        """Recursively cut an integer-space geometry along tile lines. Yields (tile, geom)."""
        if g.is_empty:
            return
        T = self.T
        x0, z0, x1, z1 = g.bounds
        a = max(self.tx0, math.floor(x0 / T)); c = min(self.tx1, math.floor(x1 / T) + 1)
        b = max(self.tz0, math.floor(z0 / T)); d = min(self.tz1, math.floor(z1 / T) + 1)
        if a >= c or b >= d:
            return
        yield from self._split(g, a, b, c, d, piece)

    def _split(self, g, a, b, c, d, piece):
        T = self.T
        if c - a == 1 and d - b == 1:
            out = piece(g, box(a * T, b * T, c * T, d * T))
            if not out.is_empty:
                yield (a, b), out
            return
        if c - a >= d - b:
            m = (a + c) // 2
            halves = ((a, b, m, d), (m, b, c, d))
        else:
            m = (b + d) // 2
            halves = ((a, b, c, m), (a, m, c, d))
        for h in halves:
            r = box(h[0] * T, h[1] * T, h[2] * T, h[3] * T)
            out = piece(g, r)
            if not out.is_empty:
                yield from self._split(out, *h, piece)

    def clip_area(self, rings):
        """Every nonempty piece is kept so both sides of a seam carry the same edge."""
        g = to_shapely(rings)
        for t, p in self.split(g, _cut_area):
            for poly in polys(p, 0):
                rs = from_shapely(poly)
                if rs:
                    yield t, rs

    def clip_line(self, pts):
        g = LineString(pts.astype(np.float64))
        for t, p in self.split(g, _cut_line):
            for ln in _merged(p):
                r = np.round(np.asarray(ln.coords)).astype(np.int64)
                r = r[np.concatenate([[True], np.any(r[1:] != r[:-1], axis=1)])]
                if len(r) < 2 or self._on_far_edge(r, t):
                    continue
                if _reversed(g, r):
                    r = r[::-1].copy()
                yield t, r

    def _on_far_edge(self, r, t):
        # A segment lying on a shared tile line belongs to the tile on its +x / +z side only.
        T = self.T
        for ax in (0, 1):
            edge = (t[ax] + 1) * T
            lim = (self.tx1, self.tz1)[ax]
            if t[ax] + 1 < lim and np.all(r[:, ax] == edge):
                return True
        return False

    def covered(self, form, rings):
        """Tiles touched by an integer-space shape."""
        v = np.concatenate(rings)
        T = self.T
        lo, hi = v.min(0) // T, v.max(0) // T
        cand = [(tx, tz) for tx in range(max(lo[0], self.tx0), min(hi[0], self.tx1 - 1) + 1)
                for tz in range(max(lo[1], self.tz0), min(hi[1], self.tz1 - 1) + 1)]
        if len(cand) <= 1:
            return cand
        g = to_shapely(rings) if form == FORM_AREA else LineString(v.astype(np.float64))
        shapely.prepare(g)
        return [t for t in cand if g.intersects(self.rect(*t))]


def _cut_area(g, r):
    try:
        out = shapely.intersection(g, r, grid_size=1.0)
    except shapely.errors.GEOSException:
        out = shapely.make_valid(g, method="structure", keep_collapsed=False).intersection(r, grid_size=1.0)
    if out.geom_type in ("Polygon", "MultiPolygon"):
        return out
    ps = polys(out, 0)
    return shapely.MultiPolygon(ps) if ps else Polygon()


def _cut_line(g, r):
    out = shapely.intersection(g, r, grid_size=1.0)
    if out.geom_type in ("LineString", "MultiLineString"):
        return out
    ls = lines(out)
    return shapely.MultiLineString(ls) if ls else LineString()


def _merged(g):
    ls = lines(g)
    if len(ls) > 1:
        return lines(shapely.line_merge(shapely.MultiLineString(ls)))
    return ls


def _reversed(src, r):
    p0 = src.project(shapely.Point(r[0].astype(float)))
    mid = (r[0] + r[1]) / 2.0
    return src.project(shapely.Point(mid)) < p0


def anchor(form, rings, rec, q):
    """Point used to choose the owner tile."""
    if form == FORM_POINT:
        return int(rings[0][0][0]), int(rings[0][0][1])
    c = rec.get("centroid")
    if form == FORM_AREA:
        if is_pt(c) and len(c) == 2:
            return round(c[0] * q), round(c[1] * q)
        if is_num(rec.get("x")) and is_num(rec.get("z")):
            return round(rec["x"] * q), round(rec["z"] * q)
        m = rings[0].mean(0)
        return int(m[0]), int(m[1])
    s = shapely.line_interpolate_point(LineString(rings[0].astype(float)), 0.5, normalized=True)
    return int(s.x), int(s.y)
