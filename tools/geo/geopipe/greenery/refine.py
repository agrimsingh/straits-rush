"""Post-pass over placed trees. Placement stays untouched so ids of surviving trees are stable."""
import math
from collections import Counter

import numpy as np
import shapely

from .areas import PAL, anchored
from .site import Index
from .species import SP, u01
from .streets import layer
from .trees import size, trunk
from ..common import unshape

WIDE = ("rain-tree", "angsana")


def nearest(idx, pts):
    if not len(idx.geoms) or not len(pts):
        return np.full(len(pts), 1e6)
    (i, _), d = idx.tree.query_nearest(pts, return_distance=True, all_matches=False)
    return d[np.argsort(i)]


def inside(idx, pts):
    """Distance of each point inside the union of nearby polygons (0 if outside)."""
    out = [(0.0, -1)] * len(pts)
    for i, j in zip(*idx.tree.query(pts, predicate="intersects")):
        d = idx.geoms[j].exterior.distance(pts[i])
        if d > out[i][0]:
            out[i] = (d, j)
    return out


def reassign(t, sp):
    key = t["id"]
    t["height"], t["crown"] = size(sp, None, None, key)
    t["species"], t["commonName"], t["kind"] = sp, SP[sp]["common"], SP[sp]["kind"]
    t["leafType"] = "palm" if t["kind"] == "palm" else "broadleaved"


def recompute(t):
    t["trunkDiameter"] = trunk(t["kind"], t["height"], t["crown"], t["id"])


def refine(site, pick, trees):
    if not trees:
        return trees, {}
    stats = Counter()
    edge = {e["id"]: i for i, e in enumerate(site.roads)}
    P = shapely.points([(t["x"], t["z"]) for t in trees])
    cfg = PAL["refine"]
    streets = {r["road"]: r for r in anchored(cfg["narrow"], site.cov)}
    avenues = {r["road"]: r for r in anchored(cfg["avenues"], site.cov)}
    near = lambda r, t: r is not None and math.dist((r["x"], r["z"]), (t["x"], t["z"])) < r["radius"]

    via = [site.road_geoms[i] for i, e in enumerate(site.roads) if (e["bridge"] or (e.get("layer") or 0) > 0) and e["class"].startswith(("motorway", "trunk"))]
    via += [shapely.make_valid(unshape(s)) for s in layer(site.streets, "structures") if s["kind"] == "flyover" and s.get("footprint")]
    solid = Index([g for b, g in zip(site.buildings, site.outlines) if b["type"] not in ("roof", "carport") and (b.get("minHeight") or 0) < 6])
    tower = Index([g for b, g in zip(site.buildings, site.outlines) if (b["height"] or 0) > 40])
    d_via, d_bld, d_tower = nearest(Index(via), P), nearest(solid, P), nearest(tower, P)
    d_road = nearest(site.idx["road"], P)

    base_roads = Index(list(shapely.buffer(site.road_lines, site.road_half, quad_segs=4)))
    fixed = [k for k, t in enumerate(trees) if not t["estimated"]]
    if fixed:
        for k, (d, j) in zip(fixed, inside(base_roads, P[fixed])):
            if d > 0.2:
                trees[k].update(onCarriageway=True, onCarriagewayDepth=round(d, 1), carriagewayRoad=site.roads[j]["id"])
                stats["flagged"] += 1

    # avenues apply to surveyed and estimated trees beside the named road
    av = [(r, Index([site.road_lines[i] for i, e in enumerate(site.roads) if e.get("name") == name])) for name, r in avenues.items()]
    av = [(r, nearest(ix, P)) for r, ix in av if len(ix.geoms)]

    out = []
    for k, t in enumerate(trees):
        e = site.roads[edge[t["road"]]] if "road" in t else None
        if t["source"] == "verge-fill":
            why = ("expressway" if e["class"].startswith("motorway") else "viaduct" if d_via[k] < 12
                   else "no-verge" if d_bld[k] < 2.5 or (t["context"] == "median" and d_road[k] < 1.2) else None)
            if why:
                stats["dropped-" + why] += 1
                continue
        avenue = next((r for r, d in av if d[k] < 28 and near(r, t)), None)
        if t["estimated"] and e is not None:
            r = streets.get(e.get("name"))
            side = t["context"] != "median"
            if near(r, t) and side:
                row = e["name"] + str(int((t["x"] + t["z"]) // 300))
                sp = pick.pick(r["mix"], row if u01(t["id"]) < 0.75 else t["id"])
                reassign(t, sp)
                recompute(t)
                stats["narrowed"] += 1
            elif t["kind"] in WIDE and side and d_tower[k] < 6 and not avenue and e.get("name") not in cfg["keep"]:
                reassign(t, pick.pick("canyon", e.get("name") or e["way"]))
                recompute(t)
                stats["narrowed"] += 1
        if avenue and t.get("sizeEstimated") and not t.get("heritage") and t["kind"] in ("rain-tree", "angsana", "broadleaf") and t["height"] >= 7:
            g = 0.92 + 0.16 * u01(t["id"] + "a")
            h, c = round(max(t["height"], avenue["h"] * g), 1), round(max(t["crown"], avenue["crown"] * g), 1)
            if (h, c) != (t["height"], t["crown"]):
                t["observedHeight"], t["observedCrown"] = t["height"], t["crown"]
                t["height"], t["crown"], t["sizeAdjusted"] = h, c, "mature-avenue"
                if t["trunkEstimated"]:
                    recompute(t)
                stats["enlarged"] += 1
        if t["estimated"] and t["crown"] / 2 > d_bld[k] + 4:
            t["crown"] = round(max(3.0, 2 * (d_bld[k] + 3.5)), 1)
            stats["trimmed"] += 1
        out.append(t)
    return out, dict(stats)
