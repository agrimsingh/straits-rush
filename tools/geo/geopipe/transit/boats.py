"""boats.json: OSM ferry terminals and routes plus curated river-cruise jetties and loop."""
import math

import shapely
from shapely.geometry import LineString, MultiLineString, Point, Polygon, box
from shapely.ops import linemerge, nearest_points

from ..common import line as L2, lines as glines, names, pt, r2, unshape, yes
from ..frame import to_xz
from .util import Path2, curated, heading, left_of


def _centre(p):
    c = Polygon(p).representative_point() if len(p) > 3 and p[0] == p[-1] else Point(p[len(p) // 2])
    return (c.x, c.y)


def build_boats(osm, base, cov):
    water = shapely.union_all([unshape(w).buffer(0) for w in (base.get("water") or {}).get("items", []) if w.get("navigable") or w.get("cutsLand")])
    inner = water.buffer(-10)
    piers = [(p["id"], unshape(p)) for p in (base.get("piers") or {}).get("items", []) if p.get("footprint") and p["kind"] == "pier"]
    region = box(*cov.bounds)
    cur = curated("boats.json")

    shape_of = {i: g for i, g in piers}

    def moor(q):
        """(landing point, berth 10 m out in open water, pier id)"""
        P = Point(q)
        pier = min(((g.distance(P), i) for i, g in piers), default=None)
        pid = pier[1] if pier and pier[0] < 40 and shape_of[pier[1]].area < 5000 else None
        if pid:
            P = shape_of[pid].representative_point()
        if inner.is_empty:
            return (P.x, P.y), (P.x, P.y), pid
        # local window keeps the boolean work small
        win = P.buffer(300, quad_segs=4)
        sea = water.intersection(win)
        if sea.is_empty:
            return (P.x, P.y), (P.x, P.y), pid
        room = sea.difference(shapely.union_all([g.buffer(0) for _, g in piers if g.intersects(win)])).buffer(-10)
        if room.is_empty:
            room = sea
        land = P if pid or not sea.contains(P) else nearest_points(sea.boundary, P)[0]
        b = nearest_points(room, land)[0]
        if room.contains(land) or math.dist((land.x, land.y), (b.x, b.y)) < 5:
            deep = sea.buffer(-30)
            if not deep.is_empty:
                c = nearest_points(deep, land)[0]
                f = min(1.0, 10 / max(math.dist((land.x, land.y), (c.x, c.y)), 1e-6))
                b = Point(land.x + (c.x - land.x) * f, land.y + (c.y - land.y) * f)
        return (land.x, land.y), (b.x, b.y), pid

    jetties, routes, taken = [], [], []
    for j in cur["jetties"]:
        q = to_xz(*j["lonlat"])
        if not cov.contains(*q):
            continue
        land, berth, pid = moor(q)
        taken.append(q)
        jetties.append({"id": j["id"], "name": j["name"], "names": {}, "kind": "river-jetty", "operator": j["operator"], **_at(land, berth, pid),
                        "hours": j["hours"], "estimated": j["osm"] is None, "osm": j["osm"], "source": "openstreetmap" if j["osm"] else "curated"})
    terms = [(f"n{i}", (x, z), t) for i, (x, z, t) in osm.nodes.items() if t.get("amenity") == "ferry_terminal" and cov.contains(x, z)]
    terms += [(f"w{i}", _centre(p), t) for i, (t, p) in osm.ways.items() if t.get("amenity") == "ferry_terminal"]
    terms = [t for t in terms if cov.contains(*t[1]) and not yes(t[2].get("disused"))]
    for i, q, t in sorted(terms, key=lambda v: (not v[2].get("name"), v[0][0] != "w")):
        nm = t.get("name") or t.get("addr:housename")
        if not nm or any(math.dist(q, o) < 80 for o in taken):
            continue
        taken.append(q)
        land, berth, pid = moor(q)
        jetties.append({"id": i, "name": nm, "names": names(t), "kind": "ferry-terminal", "operator": t.get("operator"), **_at(land, berth, pid),
                        "hours": None, "estimated": False, "osm": i, "source": "openstreetmap"})

    byid = {j["id"]: j for j in jetties}
    for r in cur["routes"]:
        start, via = to_xz(*r["start"]), [to_xz(*v) for v in r["via"]]
        segs = [p for t, p in osm.ways.values() if t.get("waterway") == "river" and t.get("name") == r["river"]]
        if not segs:
            continue
        river = max(glines(linemerge(MultiLineString(segs))), key=lambda g: g.length)
        R = Path2(river.coords)
        a, b = R.project(start)[0], R.project(via[0])[0]
        down = R.sub(a, b) if a < b else R.sub(b, a)[::-1]
        D = Path2(down)
        loop = _smooth(lane(D) + via + lane(Path2(down[::-1])))
        loop.append(loop[0])
        whole = LineString(loop)
        parts = [whole] if region.contains(whole) else glines(whole.intersection(region))
        if not parts:
            continue
        g = max(parts, key=lambda g: g.length)
        pts = L2(g.simplify(0.5).coords)
        R = Path2(pts)
        ids = [k for k in r["jetties"] if k in byid]
        calls = [{"stop": k, "s": r2(t), "at": pt(R.at(t))} for k, t in zip(ids, _passes(R, [byid[k]["berth"] for k in ids]))]
        routes.append({"id": r["id"], "name": r["name"], "kind": "bumboat", "loop": g is whole, "points": pts,
                       "length": r2(R.length), "stops": [c["stop"] for c in calls], "calls": calls,
                       "durationMinutes": r["durationMinutes"], "headwayMinutes": r["headwayMinutes"], "hours": r["hours"],
                       "estimated": True, "source": "openstreetmap+curated"})
    for wid, (t, p) in osm.ways.items():
        if t.get("route") != "ferry":
            continue
        for k, g in enumerate(glines(LineString(p).intersection(region))):
            if g.length > 50:
                routes.append({"id": f"w{wid}" + (f".{k}" if k else ""), "name": t.get("name:en") or t.get("name"), "kind": "ferry", "loop": False,
                               "points": L2(g.coords), "length": r2(g.length), "stops": [], "calls": [], "durationMinutes": _dur(t.get("duration")),
                               "headwayMinutes": None, "hours": None, "estimated": False, "source": "openstreetmap"})
    return {"jetties": jetties, "routes": routes}


def _passes(R, qs, step=5.0):
    """Non-decreasing arc lengths that pass closest to qs in order."""
    marks = [i * step for i in range(int(R.length / step) + 1)]
    xy = [R.at(t) for t in marks]
    total, back = [0.0] * len(marks), []
    for q in qs:
        best, pick, row, src = total[0], 0, [], []
        for i, c in enumerate(xy):
            if total[i] <= best:
                best, pick = total[i], i
            row.append(best + math.dist(q, c)); src.append(pick)
        total = row; back.append(src)
    out, i = [], min(range(len(marks)), key=total.__getitem__)
    for src in reversed(back):
        out.append(marks[i]); i = src[i]
    return out[::-1]


def _at(land, berth, pid):
    return {"x": r2(land[0]), "z": r2(land[1]), "berth": pt(berth), "heading": heading(berth[0] - land[0], berth[1] - land[1]), "pier": pid}


def _dur(v):
    try:
        if v and ":" in v:
            h, m = v.split(":")[:2]
            return int(h) * 60 + int(m)
        return int(v) if v else None
    except ValueError:
        return None


def _smooth(p, n=2):
    """Chaikin corner cutting."""
    for _ in range(n):
        q = [p[0]]
        for a, b in zip(p, p[1:]):
            q += [(0.75 * a[0] + 0.25 * b[0], 0.75 * a[1] + 0.25 * b[1]), (0.25 * a[0] + 0.75 * b[0], 0.25 * a[1] + 0.75 * b[1])]
        p = q + [p[-1]]
    return p


def lane(P, off=5.0):
    """Boats keep left of the centreline."""
    out = []
    for k in range(int(P.length // 15) + 1):
        c, l = P.at(k * 15.0), left_of(*P.dir(k * 15.0, 15))
        out.append((c[0] + l[0] * off, c[1] + l[1] * off))
    return out
