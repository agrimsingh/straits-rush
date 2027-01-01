"""Geometry, SVY21 and input-reading helpers for the transit layers."""
import csv, io, math, re, zipfile
from pathlib import Path

import numpy as np
import osmium
import shapefile

from ..common import read_json
from ..frame import to_xz

CURATED = Path(__file__).resolve().parent / "curated"


def curated(name):
    return read_json(CURATED / name)


# Inverse transverse Mercator (SVY21, EPSG:3414) -> lon/lat.
_A, _F = 6378137.0, 1 / 298.257223563
_E2 = _F * (2 - _F)
_N = _F / (2 - _F)
_R = _A / (1 + _N) * (1 + _N ** 2 / 4)
_ALPHA = [_N / 2 - 2 / 3 * _N ** 2 + 5 / 16 * _N ** 3, 13 / 48 * _N ** 2 - 3 / 5 * _N ** 3, 61 / 240 * _N ** 3]
_BETA = [_N / 2 - 2 / 3 * _N ** 2 + 37 / 96 * _N ** 3, _N ** 2 / 48 + _N ** 3 / 15, 17 / 480 * _N ** 3]
_DELTA = [2 * _N - 2 / 3 * _N ** 2 - 2 * _N ** 3, 7 / 3 * _N ** 2 - 8 / 5 * _N ** 3, 56 / 15 * _N ** 3]
_LAT0, _LON0, _FE, _FN = math.radians(1 + 22 / 60), math.radians(103 + 50 / 60), 28001.642, 38744.572
_e = math.sqrt(_E2)
_tp = math.sinh(math.atanh(math.sin(_LAT0)) - _e * math.atanh(_e * math.sin(_LAT0)))
_XI0 = math.atan(_tp)
_XI0 += sum(a * math.sin(2 * (i + 1) * _XI0) for i, a in enumerate(_ALPHA))


def svy21_to_lonlat(easting, northing):
    xi, eta = (northing - _FN) / _R + _XI0, (easting - _FE) / _R
    x2 = xi - sum(b * math.sin(2 * (i + 1) * xi) * math.cosh(2 * (i + 1) * eta) for i, b in enumerate(_BETA))
    e2 = eta - sum(b * math.cos(2 * (i + 1) * xi) * math.sinh(2 * (i + 1) * eta) for i, b in enumerate(_BETA))
    chi = math.asin(math.sin(x2) / math.cosh(e2))
    lat = chi + sum(d * math.sin(2 * (i + 1) * chi) for i, d in enumerate(_DELTA))
    lon = _LON0 + math.atan2(math.sinh(e2), math.cos(x2))
    return math.degrees(lon), math.degrees(lat)


def read_shp(path, fields):
    """[(attrs, parts)] from a zipped SVY21 shapefile; parts are lists of world (x, z). Only named fields are read."""
    with zipfile.ZipFile(path) as z:
        shp = next(n for n in z.namelist() if n.lower().endswith(".shp"))
        get = lambda ext: io.BytesIO(z.read(shp[:-4] + ext))
        r = shapefile.Reader(shp=get(".shp"), shx=get(".shx"), dbf=get(".dbf"), encoding="utf-8", encodingErrors="replace")
        out = []
        for sr in r.iterShapeRecords():
            rec = sr.record.as_dict()
            pts = [to_xz(*svy21_to_lonlat(p[0], p[1])) for p in sr.shape.points]
            idx = [*sr.shape.parts, len(pts)] if len(sr.shape.parts) else [0, len(pts)]
            out.append(({f: rec.get(f) for f in fields}, [pts[a:b] for a, b in zip(idx, idx[1:])]))
        return out


def read_csv(path):
    with open(path, encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


def heading(dx, dz):
    """Contract heading: 0 faces -z, positive turns left."""
    return round(math.atan2(-dx, -dz), 4)


def left_of(dx, dz):
    return (dz, -dx)


class Path2:
    """Polyline with arc-length queries."""

    def __init__(self, pts):
        a = np.asarray(pts, dtype=float).reshape(-1, 2)
        if len(a) > 1:
            keep = np.concatenate([[True], np.hypot(*np.diff(a, axis=0).T) > 1e-6])
            a = a[keep]
        self.p = a
        self.s = np.concatenate([[0.0], np.cumsum(np.hypot(*np.diff(a, axis=0).T))])
        self.length = float(self.s[-1])

    def at(self, s):
        s = min(max(s, 0.0), self.length)
        return (float(np.interp(s, self.s, self.p[:, 0])), float(np.interp(s, self.s, self.p[:, 1])))

    def dir(self, s, h=8.0):
        a, b = self.at(s - h), self.at(s + h)
        dx, dz, d = b[0] - a[0], b[1] - a[1], math.dist(a, b) or 1.0
        return dx / d, dz / d

    def project(self, q, lo=0.0, hi=None):
        """(s, distance) of the nearest point within [lo, hi]."""
        hi = self.length if hi is None else min(hi, self.length)
        i0 = max(0, int(np.searchsorted(self.s, lo, "right")) - 1)
        i1 = max(i0 + 1, min(len(self.p) - 1, int(np.searchsorted(self.s, hi))))
        a, b = self.p[i0:i1], self.p[i0 + 1:i1 + 1]
        d = b - a
        L2 = (d ** 2).sum(1) + 1e-12
        v = np.asarray(q) - a
        t = np.clip((v * d).sum(1) / L2, 0, 1)
        dist = np.hypot(*(v - d * t[:, None]).T)
        k = int(dist.argmin())
        s = float(self.s[i0 + k] + t[k] * (self.s[i0 + k + 1] - self.s[i0 + k]))
        if s < lo or s > hi:
            s = min(max(s, lo), hi)
            return s, math.dist(q, self.at(s))
        return s, float(dist[k])

    def sub(self, a, b):
        i0, i1 = np.searchsorted(self.s, a, "right"), np.searchsorted(self.s, b, "left")
        return [self.at(a), *[tuple(map(float, q)) for q in self.p[i0:i1]], self.at(b)]


def chain(segs):
    """Join consecutive segments into one point list. Returns (points, number of gaps > 20 m)."""
    segs = [list(s) for s in segs if len(s) >= 2]
    if not segs:
        return [], 0
    pts, gaps = segs[0][:], 0
    if len(segs) > 1:
        d = lambda q: min(math.dist(q, segs[1][0]), math.dist(q, segs[1][-1]))
        if d(pts[0]) < d(pts[-1]):
            pts.reverse()
    for q in segs[1:]:
        q = q[:]
        if math.dist(pts[-1], q[-1]) < math.dist(pts[-1], q[0]):
            q.reverse()
        gaps += math.dist(pts[-1], q[0]) > 20
        pts += q
    return pts, gaps


def norm(name):
    name = re.sub(r"\s*\b(MRT|LRT)( STATION)?\b|\bSTATION\b", "", (name or "").upper())
    return re.sub(r"[^A-Z0-9]", "", name)


def slug(name):
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")


class Osm:
    """The island-wide filtered transit extract."""

    def __init__(self, path):
        self.nodes, self.ways, self.rels = {}, {}, {}
        for o in osmium.FileProcessor(str(path)).with_locations():
            if o.is_node():
                if len(o.tags):
                    self.nodes[o.id] = (*to_xz(o.location.lon, o.location.lat), dict(o.tags))
            elif o.is_way():
                pts = [to_xz(n.lon, n.lat) for n in o.nodes if n.location.valid()]
                if len(pts) >= 2:
                    self.ways[o.id] = (dict(o.tags), pts)
            elif o.is_relation():
                self.rels[o.id] = (dict(o.tags), [(m.type, m.ref, m.role) for m in o.members])

    def routes(self, *kinds):
        for i, (t, m) in self.rels.items():
            if t.get("type") == "route" and t.get("route") in kinds:
                yield i, t, m
