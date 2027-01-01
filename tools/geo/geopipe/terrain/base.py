"""Base layers as shapely geometry."""
import os
import shapely
from shapely.geometry import LineString, Point

from ..common import read_json, unshape
from ..frame import Area


def poly(it):
    g = unshape(it)
    return g if g.is_valid else shapely.make_valid(g)


class Base:
    def __init__(self, path):
        self.path = path
        self.manifest = self._read("manifest") or {}
        c = self.manifest.get("coverage") or self._read("roads")["coverage"]
        self.coverage = Area(c["name"], c["minX"], c["minZ"], c["maxX"], c["maxZ"])
        roads = self._read("roads")
        self.nodes, self.edges = roads["nodes"], roads["edges"]
        for e in self.edges:
            e["geom"] = LineString(e["points"])
        self.buildings, self.water, self.land, self.green, self.ground, self.piers, self.bridges, self.trees, self.rail = (
            self._items(n) for n in ("buildings", "water", "land", "green", "ground", "piers", "bridges", "trees", "rail"))
        self.bridge_names = {b["edge"]: b["name"] for b in self.bridges if b.get("edge") and b.get("name")}

    def _read(self, name):
        p = os.path.join(self.path, f"{name}.json")
        return read_json(p) if os.path.exists(p) else None

    def _items(self, name):
        items = (self._read(name) or {}).get("items", [])
        for it in items:
            it["geom"] = poly(it) if "footprint" in it else LineString(it["points"]) if "points" in it else Point(it["x"], it["z"])
        return items


def road_class(e):
    return e["class"].removesuffix("_link")


def kind(e):
    """'bridge' | 'tunnel' | 'ground'. Layer-only offsets in tag data follow the same convention."""
    layer = e.get("layer") or 0
    if e.get("bridge"):
        return "bridge"
    if e.get("tunnel"):
        return "tunnel"
    if layer < 0:
        return "tunnel"
    if layer > 0:
        return "bridge"
    return "ground"
