"""Water, land, green, trees, bridges, piers, rail, structures."""
import math
import numpy as np
import shapely
from shapely.geometry import box, LineString, Point
from shapely.strtree import STRtree

from .common import num, inum, r2, line, polys, lines, shape, names, yes, h01
from .roads import vertical

WATER_Y = 1.0

GREEN = {("leisure", "park"): "park", ("leisure", "garden"): "garden", ("leisure", "nature_reserve"): "park",
         ("leisure", "golf_course"): "golf", ("leisure", "pitch"): "pitch", ("leisure", "playground"): "playground",
         ("leisure", "recreation_ground"): "park", ("leisure", "dog_park"): "park",
         ("landuse", "grass"): "grass", ("landuse", "meadow"): "meadow", ("landuse", "forest"): "wood",
         ("landuse", "recreation_ground"): "park", ("landuse", "village_green"): "grass", ("landuse", "cemetery"): "cemetery",
         ("landuse", "flowerbed"): "flowerbed", ("landuse", "plant_nursery"): "garden", ("landuse", "shrubbery"): "scrub",
         ("landuse", "greenfield"): "grass", ("natural", "wood"): "wood", ("natural", "scrub"): "scrub",
         ("natural", "grassland"): "grass", ("natural", "heath"): "scrub", ("natural", "wetland"): "wetland",
         ("natural", "park"): "park", ("amenity", "grave_yard"): "cemetery"}


def poly_items(fid, g, region, min_area=2.0, **attrs):
    ps = polys(g if region is None else g.intersection(region), min_area)
    return [{"id": fid if i == 0 else f"{fid}.{i}", **shape(p), "areaM2": r2(p.area), **attrs} for i, p in enumerate(ps)]


def line_items(fid, pts, region, **attrs):
    g = LineString(pts)
    if not g.intersects(region):
        return []
    return [{"id": fid, "points": line(pts), "length": r2(g.length), **attrs}]


def coastline(d, region):
    """Return (land geometry inside bbox, coast polylines)."""
    coast = [w.pts for w in d.ways.values() if w.tags.get("natural") == "coastline"]
    if not coast:
        return region, []
    merged = lines(shapely.line_merge(shapely.MultiLineString(coast), directed=True))
    clipped = []
    for m in merged:
        if m.intersects(region):
            c = m.intersection(region)
            # line clipping can reorder but preserves direction per piece in GEOS; verify below
            for piece in lines(c):
                d0, d1 = m.project(Point(piece.coords[0])), m.project(Point(piece.coords[-1]))
                if piece.is_ring:
                    piece = m
                elif d1 < d0:
                    piece = piece.reverse()
                clipped.append(piece)
    if not clipped:
        # whole bbox on one side: check against the largest coastline ring
        big = [shapely.Polygon(m.coords) for m in merged if len(m.coords) > 3 and math.dist(m.coords[0], m.coords[-1]) < 200 and m.length > 5000]
        inside = [b for b in big if shapely.make_valid(b).contains(region.centroid)]
        if inside:
            b = min(inside, key=lambda b: b.area)
            # ccw in (east,north) == clockwise numerically in (x,z) => land inside
            return (region if not b.exterior.is_ccw else shapely.Polygon()), []
        return (shapely.Polygon() if big else region), []
    noded = shapely.union_all(clipped + [region.exterior])
    faces = list(shapely.get_parts(shapely.polygonize(list(shapely.get_parts(noded)))))
    # sample votes from both sides of each segment
    tree = STRtree(faces)
    votes = np.zeros(len(faces))
    pts, wts = [], []
    for c in clipped:
        a = np.asarray(c.coords)
        seg = a[1:] - a[:-1]
        ln = np.hypot(*seg.T)
        ok = ln > 0.05
        mid = ((a[1:] + a[:-1]) / 2)[ok]
        u = seg[ok] / ln[ok, None]
        left = np.column_stack((u[:, 1], -u[:, 0]))  # real-world left, expressed in (x,z)
        eps = np.minimum(0.2, ln[ok] / 4)[:, None]
        pts += [mid + left * eps, mid - left * eps]
        wts += [ln[ok], -ln[ok]]
    pts, wts = np.concatenate(pts), np.concatenate(wts)
    i, j = tree.query(shapely.points(pts), predicate="intersects")
    np.add.at(votes, j, wts[i])
    land = shapely.union_all([f for f, v in zip(faces, votes) if v > 0])
    return land, clipped


def build_surfaces(d, area):
    region = box(*area.bounds)
    coast_land, coast = coastline(d, region)
    water, inland, green = [], [], []
    for a in d.areas:
        t = a.tags
        if not a.geom.intersects(region):
            continue
        kind = None
        if t.get("natural") == "water" or t.get("waterway") in ("riverbank", "dock") or t.get("landuse") in ("reservoir", "basin"):
            kind = t.get("water") or ("fountain" if "fountain" in (t.get("name") or "").lower() else "water")
        elif t.get("leisure") == "swimming_pool":
            kind = "swimming_pool"
        elif t.get("amenity") == "fountain":
            kind = "fountain"
        if kind:
            layer = inum(t.get("layer"))
            body = kind in ("river", "reservoir", "canal", "lake", "lagoon", "bay", "harbour", "basin", "dock", "stream") or (kind == "water" and a.geom.area > 5000)
            ground = kind not in ("swimming_pool", "fountain") and layer <= 0
            if ground and (body or a.geom.area > 500):
                inland.append(a.geom)
            water += poly_items(a.id, a.geom, region, 1.0, kind=kind, name=t.get("name"), names=names(t),
                                surfaceY=WATER_Y if body and ground else None, cutsLand=bool(ground and (body or a.geom.area > 500)),
                                navigable=kind in ("river", "reservoir") or "Singapore River" in (t.get("name") or ""), layer=layer)
            continue
        g = next((v for (k, val), v in GREEN.items() if t.get(k) == val), None)
        if g:
            green += poly_items(a.id, a.geom, region, 2.0, kind=g, name=t.get("name"), names=names(t), layer=inum(t.get("layer")),
                                sport=t.get("sport"), surface=t.get("surface"))
    sea = region.difference(coast_land)
    for it in poly_items("sea", sea, region, 2.0, kind="sea", name="Singapore Strait" if coast else None, names={}, surfaceY=WATER_Y, cutsLand=True, navigable=True, layer=0):
        water.append(it)
    land = coast_land.difference(shapely.union_all(inland)) if inland else coast_land
    land_items = poly_items("land", land, region, 2.0, kind="land")
    coast_items = [{"id": f"coast{i}", "points": line(c.coords), "kind": "coast", "landSide": "left"} for i, c in enumerate(coast)]
    return {"water": water, "land": land_items, "coast": coast_items, "green": green}


def build_trees(d, area):
    out = []

    def tree(fid, x, z, t, src):
        h = num(t.get("height"))
        c = num(t.get("diameter_crown"))
        out.append({"id": fid, "x": r2(x), "z": r2(z), "species": t.get("species") or t.get("genus"),
                    "commonName": t.get("species:en") or t.get("taxon:en"), "leafType": t.get("leaf_type"),
                    "denotation": t.get("denotation"), "name": t.get("name"),
                    "height": r2(h or (9 + 5 * h01(fid))), "crown": r2(c or (6 + 4 * h01(fid + "c"))),
                    "sizeEstimated": not h, "source": src})

    for n, (x, z, t) in d.nodes.items():
        if t.get("natural") == "tree" and area.contains(x, z):
            tree(f"n{n}", x, z, t, "osm")
    for w in d.ways.values():
        if w.tags.get("natural") == "tree_row":
            g = LineString(w.pts)
            k = max(2, int(g.length // 8) + 1)
            for i in range(k):
                p = g.interpolate(i / (k - 1), normalized=True)
                if area.contains(p.x, p.y):
                    tree(f"w{w.id}:{i}", p.x, p.y, w.tags, "osm-row")
    return out


def build_structures(d, area, roads, walks):
    region = box(*area.bounds)
    bridges, piers, rail, misc = [], [], [], []
    seen = set()
    for a in d.areas:
        t = a.tags
        mm = t.get("man_made")
        if not a.geom.intersects(region):
            continue
        if mm == "bridge":
            seen.add(a.id)
            bridges += poly_items(a.id, a.geom, None, 1, form="area", kind="bridge", name=t.get("name"), names=names(t),
                                  structure=t.get("bridge:structure"), layer=inum(t.get("layer"), 1))
        elif mm in ("pier", "breakwater", "quay"):
            seen.add(a.id)
            piers += poly_items(a.id, a.geom, None, 1, form="area", kind=mm, name=t.get("name"), floating=yes(t.get("floating")))
        elif t.get("railway") in ("platform", "station") or (t.get("public_transport") == "station" and t.get("station") in ("subway", "light_rail", "monorail")):
            if t.get("bus") != "yes":
                rail += poly_items(a.id, a.geom, None, 1, form="area", kind=t.get("railway") or "station",
                                   name=t.get("name"), layer=inum(t.get("layer")), ref=t.get("ref"))
        elif (t.get("highway") in ("pedestrian", "footway") and (t.get("area") == "yes" or a.id[0] == "r")) or "area:highway" in t or t.get("place") == "square":
            misc += poly_items(a.id, a.geom, region, 2, kind="plaza" if t.get("highway") != "cycleway" else "cycleway", name=t.get("name"),
                               layer=inum(t.get("layer")), surface=t.get("surface"), tag=t.get("area:highway") or t.get("highway"))
        elif t.get("landuse") == "construction":
            misc += poly_items(a.id, a.geom, region, 4, kind="construction", name=t.get("name"), layer=0)
        elif t.get("amenity") == "parking" and t.get("parking") in (None, "surface", "street_side", "lane", "layby") and "building" not in t:
            misc += poly_items(a.id, a.geom, region, 4, kind="parking", name=t.get("name"), layer=inum(t.get("layer")))
        elif t.get("natural") in ("beach", "sand", "bare_rock"):
            misc += poly_items(a.id, a.geom, region, 4, kind=t["natural"], name=t.get("name"), layer=0)
    for w in d.ways.values():
        t, fid = w.tags, f"w{w.id}"
        mm = t.get("man_made")
        if fid in seen:
            continue
        if mm in ("pier", "breakwater", "quay", "groyne"):
            piers += line_items(fid, w.pts, region, form="line", kind=mm, name=t.get("name"), width=num(t.get("width"), 3.0), floating=yes(t.get("floating")))
        elif mm == "bridge" or t.get("bridge:name"):
            if not t.get("highway"):
                bridges += line_items(fid, w.pts, region, form="line", kind="bridge", name=t.get("name"), structure=t.get("bridge:structure"), layer=inum(t.get("layer"), 1))
        rw = t.get("railway")
        if rw in ("rail", "subway", "light_rail", "monorail", "tram", "narrow_gauge", "funicular", "disused"):
            rail += line_items(fid, w.pts, region, form="line", kind=rw, name=t.get("name"), names=names(t), ref=t.get("ref"),
                               colour=t.get("colour"), service=t.get("service"), **vertical(t))
        elif rw == "platform" and w.nodes[0] != w.nodes[-1]:
            rail += line_items(fid, w.pts, region, form="line", kind="platform", name=t.get("name"), ref=t.get("ref"), **vertical(t))
    for net, g in (("road", roads), ("walk", walks)):
        for e in g["edges"]:
            if e["bridge"]:
                w = d.ways[int(e["way"][1:])]
                bridges.append({"id": e["id"], "form": "line", "kind": "road" if net == "road" else "foot", "name": w.tags.get("bridge:name") or e["name"],
                                "edge": e["id"], "points": e["points"], "length": e["length"], "width": e["width"], "layer": e["layer"],
                                "structure": w.tags.get("bridge:structure") or (w.tags["bridge"] if w.tags["bridge"] != "yes" else None)})
    for n, (x, z, t) in d.nodes.items():
        rw = t.get("railway")
        if rw in ("station", "subway_entrance", "train_station_entrance", "halt", "stop") and area.contains(x, z):
            rail.append({"id": f"n{n}", "form": "point", "kind": {"subway_entrance": "entrance", "train_station_entrance": "entrance"}.get(rw, rw),
                         "x": r2(x), "z": r2(z), "name": t.get("name"), "names": names(t), "ref": t.get("ref"), "layer": inum(t.get("layer")), "level": t.get("level")})
    return {"bridges": bridges, "piers": piers, "rail": rail, "ground": misc}
