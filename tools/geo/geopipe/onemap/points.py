"""Pool of OneMap address points and adaptive reverse-geocode sampling."""
import math, re
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass

import numpy as np
from shapely.geometry import Point

from ..frame import to_lat, to_lon, to_xz
from . import addr
from .client import Budget

BUFFER = 300
CAP = 10  # OneMap returns at most this many results per reverse lookup


@dataclass
class Rec:
    block: str
    road: str
    name: str
    pc: str
    x: float
    z: float
    method: str = "reverse"

    @property
    def key(self):
        return (self.pc, self.block, self.road, self.name, round(self.x), round(self.z))

    @property
    def xz(self):
        return (self.x, self.z)


def from_reverse(r):
    return _rec(r.get("BLOCK"), r.get("ROAD"), r.get("BUILDINGNAME"), r.get("POSTALCODE"), r, "reverse")


def from_search(r):
    return _rec(r.get("BLK_NO"), r.get("ROAD_NAME"), r.get("BUILDING"), r.get("POSTAL"), r, "search")


def _rec(b, road, name, pc, r, method):
    try:
        x, z = to_xz(float(r["LONGITUDE"]), float(r["LATITUDE"]))
    except (KeyError, TypeError, ValueError):
        return None
    return Rec(addr.block(b), addr.street(road), addr.clean(name), addr.postcode(pc), x, z, method)


def natural(s):
    return [int(t) if t.isdigit() else t for t in re.split(r"(\d+)", s or "")]


def pick(recs):
    """Primary record among several for one place: prefer a real building name, then the lowest block."""
    def rank(r):
        named = bool(r.name) and not addr.generic_name(r.name)
        tenant = bool(r.name and addr.TENANT.search(r.name))
        return (tenant, not named, addr.generic_name(r.name), natural(r.block), r.pc or "", r.name or "")
    return min(recs, key=rank)


class Pool:
    def __init__(self):
        self.recs = {}
        self.by_pc = defaultdict(list)
        self.by_addr = defaultdict(list)
        self.cells = defaultdict(list)
        self.cover = []  # discs (x, z, r) known to be completely enumerated
        self.cover_cells = defaultdict(list)

    def add(self, r):
        if r is None or r.key in self.recs or not (r.block or r.pc):
            return
        self.recs[r.key] = r
        if r.pc:
            self.by_pc[r.pc].append(r)
        if r.block and r.road:
            self.by_addr[(r.block, r.road)].append(r)
        self.cells[(math.floor(r.x / 50), math.floor(r.z / 50))].append(r)

    def near(self, bounds, m=0.0):
        x0, z0, x1, z1 = bounds
        for i in range(math.floor((x0 - m) / 50), math.floor((x1 + m) / 50) + 1):
            for j in range(math.floor((z0 - m) / 50), math.floor((z1 + m) / 50) + 1):
                for r in self.cells.get((i, j), ()):
                    if x0 - m <= r.x <= x1 + m and z0 - m <= r.z <= z1 + m:
                        yield r

    def add_cover(self, x, z, rad):
        self.cover.append((x, z, rad))
        self.cover_cells[(math.floor(x / 100), math.floor(z / 100))].append((x, z, rad))

    def covered(self, x, z, need):
        i, j = math.floor(x / 100), math.floor(z / 100)
        for a in range(i - 3, i + 4):
            for b in range(j - 3, j + 4):
                for cx, cz, r in self.cover_cells.get((a, b), ()):
                    if r >= need and math.hypot(cx - x, cz - z) + need <= r:
                        return True
        return False


def probe(client, pool, x, z, buffer=BUFFER):
    raw = client.reverse(to_lat(z), to_lon(x), buffer)
    recs = [r for r in map(from_reverse, raw) if r]
    for r in recs:
        pool.add(r)
    if len(raw) < CAP:
        rad = buffer - 5
    else:
        # Ordering is roughly by distance; trust only the inner part of the returned set.
        ds = sorted(math.hypot(r.x - x, r.z - z) for r in recs)
        rad = min(ds[len(ds) // 2], 0.6 * ds[-1]) if ds else 0
    pool.add_cover(x, z, rad)
    return recs


def anchor(geom):
    c = geom.centroid
    return c if geom.contains(c) else geom.representative_point()


def _need(geom, margin):
    a = anchor(geom)
    reach = max(math.hypot(px - a.x, pz - a.y) for px, pz in geom.exterior.coords)
    return a, reach, min(reach, 40) * 0.7 + margin


def _prefetch(client, pool, targets):
    """Warm the cache for mutually distant probes. Only warms the cache, so results stay order-independent."""
    if client.offline or client.calls >= client.max_calls:
        return
    todo = []
    for geom, margin in targets:
        a, _, need = _need(geom, margin)
        if not pool.covered(a.x, a.y, need) and all(math.hypot(a.x - x, a.y - z) > 180 for x, z in todo):
            todo.append((a.x, a.y))

    def one(q):
        try:
            client.reverse(to_lat(q[1]), to_lon(q[0]), BUFFER)
        except Budget:
            pass
    with ThreadPoolExecutor(4) as ex:
        list(ex.map(one, todo))


def sample(client, pool, targets, log=None):
    """targets: iterable of (geom, margin). Each gets coverage of its inner region."""
    for k, (geom, margin) in enumerate(targets):
        if k % 40 == 0:
            _prefetch(client, pool, targets[k:k + 40])
        if log and k and k % 200 == 0:
            log(f"  sampled {k}/{len(targets)} targets, {client.calls} calls")
        a, reach, need = _need(geom, margin)
        x0, z0, x1, z1 = geom.bounds
        if not pool.covered(a.x, a.y, need):
            probe(client, pool, a.x, a.y)
        if reach > 60:
            # Large sites: probe a coarse grid inside the footprint.
            step = max(60.0, math.sqrt(geom.area / 6))
            for gx in np.arange(x0 + step / 2, x1, step):
                for gz in np.arange(z0 + step / 2, z1, step):
                    if geom.contains(Point(gx, gz)) and not pool.covered(gx, gz, step * 0.4):
                        probe(client, pool, float(gx), float(gz))
