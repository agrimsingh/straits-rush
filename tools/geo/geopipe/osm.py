"""Load an OSM extract into in-memory features in world x/z."""
from dataclasses import dataclass, field
import osmium
import shapely
from shapely.geometry import box
import numpy as np

from .frame import Area, LAT0, LON0, M_PER_DEG_LAT, M_PER_DEG_LON, to_xz



@dataclass
class Way:
    id: int
    tags: dict
    nodes: list
    pts: list


@dataclass
class OsmArea:
    id: str
    tags: dict
    geom: shapely.Geometry


@dataclass
class OsmData:
    nodes: dict = field(default_factory=dict)  # id -> (x, z, tags)
    ways: dict = field(default_factory=dict)
    areas: list = field(default_factory=list)
    relations: dict = field(default_factory=dict)  # id -> (tags, [(type, ref, role)])


def lonlat_to_xz(g):
    return shapely.transform(g, lambda c: np.column_stack(((c[:, 0] - LON0) * M_PER_DEG_LON, -(c[:, 1] - LAT0) * M_PER_DEG_LAT)))




def load_osm(path, area: Area, pad=400.0) -> OsmData:
    a = area.grow(pad)
    region = box(*a.bounds)
    shapely.prepare(region)
    wkb = osmium.geom.WKBFactory()
    out = OsmData()
    fp = osmium.FileProcessor(str(path)).with_locations().with_areas().with_filter(osmium.filter.EmptyTagFilter())
    for o in fp:
        if o.is_node():
            x, z = to_xz(o.location.lon, o.location.lat)
            if a.contains(x, z):
                out.nodes[o.id] = (x, z, dict(o.tags))
        elif o.is_way():
            tags = dict(o.tags)
            try:
                pts = [to_xz(n.lon, n.lat) for n in o.nodes]
            except osmium.InvalidLocationError:
                continue
            xs = [p[0] for p in pts]
            zs = [p[1] for p in pts]
            if tags.get("natural") != "coastline" and (max(xs) < a.min_x or min(xs) > a.max_x or max(zs) < a.min_z or min(zs) > a.max_z):
                continue
            out.ways[o.id] = Way(o.id, tags, [n.ref for n in o.nodes], pts)
        elif o.is_area():
            try:
                g = lonlat_to_xz(shapely.from_wkb(wkb.create_multipolygon(o)))
            except Exception:
                continue
            if not g.intersects(region):
                continue
            if not g.is_valid:
                g = shapely.make_valid(g)
            out.areas.append(OsmArea(("w" if o.from_way() else "r") + str(o.orig_id()), dict(o.tags), g))
        elif o.is_relation():
            tags = dict(o.tags)
            if tags.get("type") in ("boundary", "network"):
                continue
            out.relations[o.id] = (tags, [(m.type, m.ref, m.role) for m in o.members])
    return out
