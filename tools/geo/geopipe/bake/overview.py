"""Simplified vector overview for the city map and minimap."""
import shapely
from shapely.geometry import LineString

from ..common import lines, polys
from .codec import FORM_AREA, FORM_LINE, FORM_POINT
from . import features
from .geom import detect, from_shapely, quant, to_shapely

Q = 2  # 0.5 m
RANK = {"motorway": 6, "trunk": 5, "primary": 4, "secondary": 3, "tertiary": 2, "residential": 1, "unclassified": 1,
        "living_street": 1, "pedestrian": 1}


def rank(cls):
    return RANK.get(str(cls).replace("_link", ""), 0)


def _feat(form, rings, props):
    return features.Feat(form, rings, {k: v for k, v in props.items() if v is not None})


def _areas(geom_m, tol, min_area):
    g = shapely.simplify(geom_m, tol, preserve_topology=True)
    for p in polys(g, min_area):
        iq = [quant(list(p.exterior.coords)[:-1], Q)] + [quant(list(h.coords)[:-1], Q) for h in p.interiors if len(h.coords) > 3]
        for pp in polys(shapely.set_precision(to_shapely(iq), 1.0), min_area * Q * Q):
            rs = from_shapely(pp)
            if rs:
                yield rs


def _poly(rec):
    return shapely.transform(to_shapely([quant(rec["footprint"], 100)] + [quant(h, 100) for h in rec.get("holes") or []]),
                             lambda c: c / 100)


def _lines(pts, tol):
    for ln in lines(shapely.simplify(LineString(pts), tol)):
        r = quant(list(ln.coords), Q)
        r = r[[i == 0 or (r[i] != r[i - 1]).any() for i in range(len(r))]]
        if len(r) > 1:
            yield r


def build(src, bounds):
    """src: layer name -> list of records. Returns overview layer name -> [Feat]."""
    x0, z0, x1, z1 = bounds
    span = max(x1 - x0, z1 - z0)
    k = min(4.0, max(0.5, span / 5000))
    region = shapely.box(x0, z0, x1, z1)
    out = {}

    def areas(name, min_a, tol, keep):
        res = []
        for r in src.get(name, []):
            if detect(r) != FORM_AREA:
                continue
            g = _poly(r).intersection(region)
            if g.area >= min_a:
                props = {f: r.get(f) for f in keep}
                res += [_feat(FORM_AREA, rs, props) for rs in _areas(g, tol, min_a / 4)]
        return res

    out["land"] = areas("land", 400 * k, 3 * k, ("id", "kind"))
    out["water"] = areas("water", 1500 * k, 3 * k, ("id", "kind", "name"))
    out["green"] = areas("green", 4000 * k, 5 * k, ("id", "kind", "name"))

    b = []
    for r in src.get("buildings", []):
        if detect(r) != FORM_AREA:
            continue
        g = _poly(r)
        if g.area < 300 * k * k and not (r.get("height") or 0) > 60:
            continue
        props = {"height": round(r.get("height") or 0), "name": r.get("name") if g.area > 2500 or (r.get("height") or 0) > 120 else None}
        b += [_feat(FORM_AREA, rs, props) for rs in _areas(g, 3 * k, 100)]
    out["buildings"] = b

    roads = []
    for r in src.get("roads", []):
        rk = rank(r.get("class", ""))
        if rk == 0 or r.get("tunnel"):
            continue
        props = {"rank": rk, "width": round(r.get("width") or 6), "name": r.get("name") if rk >= 2 else None,
                 "bridge": True if r.get("bridge") else None}
        roads += [_feat(FORM_LINE, [ln], props) for ln in _lines(r["points"], 3 * k)]
    out["roads"] = sorted(roads, key=lambda f: f.props["rank"])

    rail = []
    for r in src.get("rail", []):
        f = detect(r)
        props = {a: r.get(a) for a in ("kind", "name", "ref", "colour")}
        if f == FORM_LINE and r.get("kind") not in ("disused", "platform") and not r.get("service"):
            for seg in lines(LineString(r["points"]).intersection(region)):
                rail += [_feat(FORM_LINE, [ln], props) for ln in _lines(list(seg.coords), 6 * k)]
        elif f == FORM_POINT and r.get("kind") == "station":
            rail.append(_feat(FORM_POINT, [quant([[r["x"], r["z"]]], Q)], props))
    out["rail"] = rail

    lm = []
    for r in src.get("landmarks", []):
        p = locate(r)
        if p is not None:
            lm.append(_feat(FORM_POINT, [quant([p], Q)], {"id": r.get("id"), "name": r.get("name"), "kind": r.get("kind", r.get("category"))}))
    out["landmarks"] = lm
    return out


def locate(r):
    f = detect(r)
    a = r.get("anchor")
    if isinstance(a, dict) and "x" in a and "z" in a:
        return (a["x"], a["z"])
    if isinstance(r.get("x"), (int, float)) and isinstance(r.get("z"), (int, float)):
        return (r["x"], r["z"])
    if f == FORM_AREA:
        c = _poly(r).centroid
        return (c.x, c.y)
    if f == FORM_LINE:
        return tuple(r["points"][len(r["points"]) // 2])
    for key in ("centroid", "center", "centre", "position", "origin", "anchor", "pos"):
        v = r.get(key)
        if isinstance(v, list) and len(v) == 2:
            return tuple(v)
        if isinstance(v, list) and len(v) == 3:
            return (v[0], v[2])
        if isinstance(v, dict) and "x" in v and "z" in v:
            return (v["x"], v["z"])
    return None
