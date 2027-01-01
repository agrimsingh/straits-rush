"""Geometry helpers for the buildings fusion step."""
import json, math

import numpy as np
import shapely
from shapely.geometry import box, shape as gshape
from shapely.strtree import STRtree

from ..osm import lonlat_to_xz
from . import fetch


def valid(g):
    return g if g.is_valid else shapely.make_valid(g)


def _first(c):
    while c and isinstance(c[0], (list, tuple)):
        c = c[0]
    return c


def gov_features(cache, key, area, pad=500):
    """[(geom, props)] in world x/z for features touching the padded area."""
    feats = json.loads(fetch.gov(cache, key))["features"]
    a = area.grow(pad)
    region = box(*a.bounds)
    w, s, e, n = area.grow(pad + 1500).lonlat_bbox()
    out = []
    for f in feats:
        g = f.get("geometry")
        if not g or not g.get("coordinates"):
            continue
        lon, lat = _first(g["coordinates"])[:2]
        # cheap reject unless the feature is large
        if not (w <= lon <= e and s <= lat <= n) and (f["properties"].get("SHAPE.AREA") or 0) < 2e6:
            continue
        geom = lonlat_to_xz(shapely.force_2d(gshape(g)))
        if geom.intersects(region):
            out.append((valid(geom), f["properties"]))
    return out


class Layer:
    def __init__(self, feats):
        self.geoms = [g for g, _ in feats]
        self.props = [p for _, p in feats]
        self.tree = STRtree(self.geoms) if self.geoms else None

    def at(self, p):
        if self.tree is None:
            return None
        hits = self.tree.query(p, predicate="intersects")
        if not len(hits):
            return None
        return min(hits, key=lambda i: self.geoms[i].area)

    def overlaps(self, g):
        """[(index, intersection area)] descending."""
        if self.tree is None:
            return []
        res = []
        for i in self.tree.query(g, predicate="intersects"):
            try:
                a = self.geoms[i].intersection(g).area
            except shapely.errors.GEOSException:
                a = shapely.buffer(self.geoms[i], 0).intersection(g.buffer(0)).area
            if a > 0:
                res.append((int(i), a))
        return sorted(res, key=lambda t: -t[1])


def obb(g):
    """(width, length) of the minimum rotated rectangle."""
    r = shapely.minimum_rotated_rectangle(g)
    c = list(getattr(r, "exterior", r).coords)
    if len(c) < 4:
        return 0.0, 0.0
    a, b = math.dist(c[0], c[1]), math.dist(c[1], c[2])
    return min(a, b), max(a, b)


class Grid:
    def __init__(self, arr, x0, z0, res):
        self.arr, self.x0, self.z0, self.res = arr, x0, z0, res

    def sample(self, g):
        """(median mean-nDSM, 90th pct p95-nDSM) inside g, or (nan, nan)."""
        H, W = self.arr.shape[1:]
        minx, minz, maxx, maxz = g.bounds
        c0, c1 = int((minx - self.x0) / self.res), int((maxx - self.x0) / self.res) + 1
        r0, r1 = int((minz - self.z0) / self.res), int((maxz - self.z0) / self.res) + 1
        c0, r0, c1, r1 = max(c0, 0), max(r0, 0), min(c1, W), min(r1, H)
        if c1 <= c0 or r1 <= r0:
            return math.nan, math.nan
        sub = self.arr[:, r0:r1, c0:c1]
        if (c1 - c0) * (r1 - r0) > 4:
            xs = self.x0 + (np.arange(c0, c1) + 0.5) * self.res
            zs = self.z0 + (np.arange(r0, r1) + 0.5) * self.res
            X, Z = np.meshgrid(xs, zs)
            m = shapely.contains_xy(g, X, Z) & ~np.isnan(sub[1])
        else:
            m = np.zeros(sub.shape[1:], bool)
        if m.sum() < 1:
            p = g.representative_point()
            c, r = int((p.x - self.x0) / self.res), int((p.y - self.z0) / self.res)
            if not (0 <= c < W and 0 <= r < H):
                return math.nan, math.nan
            return float(self.arr[0, r, c]), float(self.arr[1, r, c])
        return float(np.median(sub[0][m])), float(np.percentile(sub[1][m], 90))
