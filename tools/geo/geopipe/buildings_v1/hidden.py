"""Flag duplicate or redundant footprints without deleting them."""
import shapely
from shapely.strtree import STRtree

from ..common import unshape
from .geo import valid


def solid(r, min_top=0.0):
    return shapely.union_all([valid(unshape(p)) for p in r.b["parts"] if p["height"] >= min_top] or [shapely.Polygon()])


def rank(r):
    return (len(r.b["parts"]), r.h is not None, -r.area)


def flag(recs):
    tree = STRtree([r.g for r in recs]) if recs else None
    for i, r in enumerate(recs):
        if r.cur.get("hidden"):
            r.hidden = r.cur["hidden"]
            continue
        if r.keep_parts or r.pub:
            continue
        if r.area < 4 and r.h is None:
            r.hidden = "degenerate sliver footprint"
            continue
        inner = 0.0
        for j in tree.query(r.g, predicate="intersects"):
            o = recs[j]
            if j == i or o.h is None or o.cur.get("hidden"):
                continue
            a = r.g.intersection(o.g).area
            if a < 0.2 * min(r.area, o.area):
                continue
            if a > 0.9 * max(r.area, o.area) and rank(o) > rank(r) and r.b["minHeight"] < 2 and o.b["minHeight"] < 2 and len(r.b["parts"]) == 1:
                if r.g.intersection(solid(o, max(2.0, 0.6 * (r.h or 0)))).area > 0.8 * r.area:
                    r.hidden = f"duplicate footprint of {o.id}"
                    break
            if r.h is None and not r.multi and r.b["minHeight"] < 2 and o.b["minHeight"] < 2:
                if a > 0.9 * r.area and r.g.intersection(solid(o, 2.0)).area > 0.85 * r.area:
                    r.hidden = f"unmeasured footprint inside {o.id}"
                    break
                if o.area < r.area and a > 0.8 * o.area:
                    inner += a
        if r.hidden is None and inner > 0.7 * r.area:
            r.hidden = "unmeasured envelope around separately modelled buildings"
