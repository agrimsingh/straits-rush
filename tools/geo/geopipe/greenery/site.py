"""Base layers as geometry and exclusion masks."""
import os
import numpy as np
import shapely
from scipy import ndimage
from shapely.geometry import LineString, box
from shapely.strtree import STRtree

from ..common import read_json, unshape, num
from ..roads import vertical
from . import streets as ST
from .grid import Grid

RANK = {"motorway": 6, "trunk": 5, "primary": 4, "secondary": 3, "tertiary": 2, "residential": 1, "unclassified": 1,
        "living_street": 1, "road": 1}


def underground(it, tags):
    t = tags.get(it["id"].split(".")[0], {})
    return ((it.get("layer") or 0) < 0 or t.get("location") == "underground" or t.get("underground") in ("yes", "station")
            or str(t.get("level", "")).startswith("-") or (t.get("station") == "subway" and "building" not in t))


def rank(e):
    return RANK.get(e["class"].replace("_link", ""), 0)


def valid(g):
    return g if g.is_valid else shapely.make_valid(g)


def dist(mask, res):
    """Distance in metres to the nearest True cell."""
    if not mask.any():
        return np.full(mask.shape, 1e4, np.float32)
    return (ndimage.distance_transform_edt(~mask) * res).astype(np.float32)


class Index:
    def __init__(self, geoms):
        self.geoms = np.array(geoms, dtype=object)
        self.tree = STRtree(self.geoms)

    def hit(self, pts):
        out = np.zeros(len(pts), bool)
        if len(self.geoms) and len(pts):
            out[self.tree.query(pts, predicate="intersects")[0]] = True
        return out

    def union_in(self, g):
        idx = self.tree.query(g, predicate="intersects") if len(self.geoms) else []
        return shapely.union_all(self.geoms[idx]) if len(idx) else shapely.Polygon()


class Site:
    def __init__(self, base, cov, osm, streets=None):
        L = lambda n: read_json(os.path.join(base, f"{n}.json"))
        self.cov, self.osm = cov, osm
        self.region = box(*cov.bounds)
        self.g = Grid.over(cov, 1)
        self.g2 = self.g.coarse(2)
        self.buildings = L("buildings")["items"]
        R, W = L("roads"), L("walks")
        self.nodes = {n["id"]: n for n in R["nodes"]}
        self.signals = R.get("signals", [])
        self.roads = [e for e in R["edges"] if not e["tunnel"] and len(e["points"]) > 1]
        self.walks = [e for e in W["edges"] if not e["tunnel"] and (e.get("layer") or 0) >= 0 and len(e["points"]) > 1]
        self.water, self.land = L("water")["items"], L("land")["items"]
        self.green0, self.trees0, self.ground = L("green")["items"], L("trees")["items"], L("ground")["items"]
        bridges, piers, rail = L("bridges")["items"], L("piers")["items"], L("rail")["items"]

        self.bld_geoms, self.outlines = [], []
        for b in self.buildings:
            self.outlines.append(valid(unshape(b)))
            self.bld_geoms.append(self.outlines[-1])
            self.bld_geoms += [valid(unshape(p)) for p in b["parts"] if not p.get("synthetic")]
        self.road_lines = np.array([LineString(e["points"]) for e in self.roads], dtype=object)
        self.road_half = np.array([(e["width"] or 4) / 2 for e in self.roads])
        self.road_geoms = list(shapely.buffer(self.road_lines, self.road_half, quad_segs=4))
        S = ST.load(streets, self.region)
        self.streets = streets
        # per-side carriageway extent (left, right), never narrower than the base width
        self.road_side = np.column_stack((self.road_half, self.road_half))
        for i, e in enumerate(self.roads):
            k = S["kerb"].get(e["id"])
            if k and rank(e) > 0 and not e["bridge"]:
                h = self.road_half[i]
                self.road_side[i] = np.clip(k, h, h + ST.MAX_WIDEN)
                self.road_geoms += ST.widen(self.road_lines[i], h, *self.road_side[i])
        self.water_geoms = [valid(unshape(w)) for w in self.water]
        self.land_geoms = [valid(unshape(l)) for l in self.land]
        # line waterways (drains, canals without an outline)
        self.drains = []
        for w in osm.ways.values():
            t = w.tags
            if t.get("waterway") in ("canal", "ditch", "stream", "drain", "river") and not t.get("tunnel") and vertical(t)["layer"] >= 0 and len(w.pts) > 1:
                d = {"canal": 6, "river": 8, "stream": 3, "drain": 2.5, "ditch": 2}[t["waterway"]]
                self.drains.append(LineString(w.pts).buffer(num(t.get("width"), d) / 2, quad_segs=2))
        other = list(S["struct"])
        atags = {a.id: a.tags for a in osm.areas}
        rail_under = {it["id"] for it in rail if it["form"] == "area" and underground(it, atags)}
        for it in bridges + piers + rail:
            if it.get("tunnel") or it["id"] in rail_under or (it.get("layer") or 0) < 0:
                continue
            if it["form"] == "area":
                if it["kind"] != "quay":
                    other.append(valid(unshape(it)))
            elif it["form"] == "line" and len(it["points"]) > 1 and it["kind"] != "road":
                other.append(LineString(it["points"]).buffer((it.get("width") or 4) / 2 + 0.5, quad_segs=2))
        self.hard = {k: [valid(unshape(g)) for g in self.ground if g["kind"] in ks]
                     for k, ks in (("plaza", ("plaza", "cycleway")), ("construction", ("construction",)),
                                   ("parking", ("parking",)), ("bare", ("beach", "sand", "bare_rock")))}
        self.sport = [valid(unshape(g)) for g in self.green0 if g["kind"] in ("pitch", "playground")]
        self.sport += [a.geom for a in osm.areas if a.tags.get("leisure") in ("track", "fitness_station", "outdoor_seating") and "building" not in a.tags]
        self.path_lines = np.array([LineString(e["points"]) for e in self.walks] + [l for l, _ in S["paths"]], dtype=object)
        self.path_half = np.array([min((e["width"] or 2) / 2, 4) for e in self.walks] + [h for _, h in S["paths"]])
        self.walk_lines = self.path_lines[:len(self.walks)]
        wl = shapely.buffer(self.path_lines, self.path_half, quad_segs=2)

        self.idx = {"building": Index(self.bld_geoms), "road": Index(self.road_geoms), "water": Index(self.water_geoms),
                    "land": Index(self.land_geoms), "other": Index(other + self.drains),
                    "kerb": Index(S["keepout"]),
                    "hard": Index(self.hard["construction"] + self.hard["parking"] + self.hard["bare"] + self.sport),
                    "walk": Index(list(wl))}
        keep = [(n["x"], n["z"], 5.0) for n in self.signals]
        keep += [(n["x"], n["z"], 4.0) for n in self.nodes.values() if n.get("kind") in ("crossing",)]
        keep += [(r["x"], r["z"], 8.0) for r in rail if r["form"] == "point" and r["kind"] == "entrance"]
        keep += [(x, z, 8.0 if t.get("highway") in ("bus_stop", "platform") else 4.0) for x, z, t in osm.nodes.values()
                 if t.get("highway") in ("bus_stop", "crossing", "traffic_signals") or t.get("amenity") in ("taxi",)
                 or t.get("barrier") in ("gate", "lift_gate")]
        keep += S["feat"]
        self.idx["feature"] = Index(list(shapely.buffer(shapely.points([(a, b) for a, b, _ in keep]), [r for *_, r in keep], quad_segs=3))) if keep else Index([])

        g = self.g
        self.m_bld = g.mask(self.bld_geoms, True)
        self.m_road = g.mask(self.road_geoms, True)
        self.m_land = g.mask(self.land_geoms)
        self.m_water = g.mask(self.water_geoms + self.drains, True) | ~g.mask([l.buffer(-0.7) for l in self.land_geoms])
        self.m_other = g.mask(other)
        self.m_hard = g.mask(list(self.idx["hard"].geoms), True)
        self.m_walk = g.mask(list(wl))
        self.m_feat = g.mask(list(self.idx["feature"].geoms))
        self.m_plaza = g.mask(self.hard["plaza"])
        self.m_con = g.mask(self.hard["construction"])
        self.m_kerb = g.mask(S["keepout"])
        self.free = ~(self.m_bld | self.m_road | self.m_water | self.m_other | self.m_hard | self.m_kerb)

    def clear(self, x, z, extra=("hard", "walk")):
        """Exact vector test that points are plantable."""
        pts = shapely.points(np.asarray(x, float), np.asarray(z, float))
        ok = self.idx["land"].hit(pts) & self.g.inside(np.asarray(x), np.asarray(z))
        for k in ("building", "road", "water", "other", "kerb") + tuple(extra):
            ok &= ~self.idx[k].hit(pts)
        return ok
