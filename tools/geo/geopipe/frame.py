"""World frame and area definitions. Constants mirror src/core/geo.ts."""
from dataclasses import dataclass
import math

LAT0, LON0 = 1.2830, 103.8530
M_PER_DEG_LON, M_PER_DEG_LAT = 111296.0, 110575.0
TILE = 256


def to_x(lon):
    return (lon - LON0) * M_PER_DEG_LON


def to_z(lat):
    return -(lat - LAT0) * M_PER_DEG_LAT


def to_lon(x):
    return LON0 + x / M_PER_DEG_LON


def to_lat(z):
    return LAT0 - z / M_PER_DEG_LAT


def to_xz(lon, lat):
    return (to_x(lon), to_z(lat))


def tile_id(x, z):
    return f"{math.floor(x / TILE)}_{math.floor(z / TILE)}"


@dataclass(frozen=True)
class Area:
    name: str
    min_x: float
    min_z: float
    max_x: float
    max_z: float

    @property
    def bounds(self):
        return (self.min_x, self.min_z, self.max_x, self.max_z)

    def grow(self, m):
        return Area(self.name, self.min_x - m, self.min_z - m, self.max_x + m, self.max_z + m)

    def snap(self):
        f = lambda v: math.floor(v / TILE) * TILE
        c = lambda v: math.ceil(v / TILE) * TILE
        return Area(self.name, f(self.min_x), f(self.min_z), c(self.max_x), c(self.max_z))

    def contains(self, x, z):
        return self.min_x <= x <= self.max_x and self.min_z <= z <= self.max_z

    def lonlat_bbox(self):
        """(west, south, east, north)"""
        return (to_lon(self.min_x), to_lat(self.max_z), to_lon(self.max_x), to_lat(self.min_z))

    def to_json(self):
        return {"name": self.name, "minX": self.min_x, "minZ": self.min_z, "maxX": self.max_x, "maxZ": self.max_z}


AREAS = {
    "slice": Area("slice", -700, -1500, 1600, 1100),
    "core": Area("core", -2200, -1600, 2000, 2200),
    "wide": Area("wide", -6000, -4000, 6000, 5000),
}


def parse_area(spec: str) -> Area:
    """Named preset or 'minx,minz,maxx,maxz' in world metres."""
    if spec in AREAS:
        return AREAS[spec]
    a, b, c, d = (float(v) for v in spec.split(","))
    if a >= c or b >= d:
        raise ValueError(f"bad bbox {spec}")
    return Area(f"custom_{a:g}_{b:g}_{c:g}_{d:g}", a, b, c, d)
