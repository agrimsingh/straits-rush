"""Geometry lookup: base layers first, then a cached subset of the OSM extract."""
import os
from pathlib import Path
import shapely
from shapely.geometry import Point, LineString

from ..common import read_json, write_json, unshape
from ..cli import DEFAULT_WORK
from ..osm import load_osm

OVERPASS = "https://overpass-api.de/api/interpreter"
KEEP = ("height", "min_height", "building:levels", "name", "wikidata")


class Base:
    def __init__(self, d):
        self.dir = d
        self.manifest = self.layer("manifest") if os.path.exists(os.path.join(d, "manifest.json")) else {}
        self.items = {}
        self.bridges = {}
        self.layers = {}  # layer -> ids, for replacement lists
        self.bridge_lines = {}  # way id -> line items of bridges.json
        self.streets = {}
        self.buildings = {b["id"]: b for b in self.layer("buildings")["items"]}
        self.parts = {p["id"]: (b, p) for b in self.buildings.values() for p in b["parts"]}
        for n in ("green", "ground", "water", "piers", "bridges"):
            f = os.path.join(d, f"{n}.json")
            if os.path.exists(f):
                for it in read_json(f)["items"]:
                    self.layers.setdefault(n, set()).add(it["id"])
                    if n == "bridges" and it.get("form") == "line":
                        self.bridge_lines.setdefault(it["id"].split(":")[0], []).append(it)
                    if "footprint" in it:
                        self.items.setdefault(it["id"], it)
                        if n == "bridges":
                            self.bridges[it["id"]] = it
        self.items.update(self.buildings)
        for n in ("roads", "walks"):
            f = os.path.join(d, f"{n}.json")
            if os.path.exists(f):
                for e in read_json(f)["edges"]:
                    if e.get("name") and not e.get("tunnel") and e.get("class") != "service" and len(e["points"]) > 1:
                        self.streets.setdefault(e["name"], []).append(LineString([p[:2] for p in e["points"]]))

    def layer(self, n):
        return read_json(os.path.join(self.dir, f"{n}.json"))


def find_pbf(cache, area_name):
    for d in (Path(cache), Path(cache).parent / "osm", Path(DEFAULT_WORK) / "raw"):
        if (d / f"{area_name}.osm.pbf").exists():
            return str(d / f"{area_name}.osm.pbf")
    for d in (Path(cache), Path(cache).parent / "osm"):
        fs = sorted(d.glob("*.osm.pbf"), key=lambda f: -f.stat().st_size) if d.exists() else []
        if fs:
            return str(fs[0])
    return None


def osm_subset(ids, cov, cache, pbf=None):
    """Fetch {id: {geom, line, tags}} for OSM objects missing from the base layers. Cached in world x/z."""
    os.makedirs(cache, exist_ok=True)
    f = os.path.join(cache, "osm-subset.json")
    have = read_json(f) if os.path.exists(f) else {}
    need = set(ids) - set(have)
    if need:
        pbf = pbf or find_pbf(cache, cov.name)
        if not pbf:
            raise SystemExit("no OSM extract found for %d features; pass --osm or put <area>.osm.pbf in --cache" % len(need))
        d = load_osm(pbf, cov)
        areas = {a.id: a for a in d.areas if a.id in need}
        for i in need:
            o = {}
            if i[0] == "n" and int(i[1:]) in d.nodes:
                x, z, t = d.nodes[int(i[1:])]
                o = {"geom": Point(x, z).wkt, "tags": t}
            elif i[0] == "w" and int(i[1:]) in d.ways:
                w = d.ways[int(i[1:])]
                o = {"line": LineString(w.pts).wkt, "tags": w.tags}
            if i in areas:
                o.update(geom=areas[i].geom.wkt, tags=areas[i].tags)
            if o:
                o["tags"] = {k: v for k, v in o["tags"].items() if k in KEEP}
                have[i] = o
        write_json(f, have)
    return {i: {k: (shapely.from_wkt(v) if k != "tags" else v) for k, v in have[i].items()} for i in ids if i in have}
