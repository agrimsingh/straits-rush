"""Shared helpers: tag parsing, geometry encoding, layer files."""
import json, os, re, zlib
import shapely
from shapely.geometry import Polygon, MultiPolygon, LineString, MultiLineString

NUM = re.compile(r"^\s*(-?\d+(?:\.\d+)?)\s*(m|ft|')?")


def num(v, default=None):
    if v is None:
        return default
    m = NUM.match(v)
    if not m:
        return default
    x = float(m.group(1))
    return x * 0.3048 if m.group(2) in ("ft", "'") else x


def inum(v, default=0):
    x = num(v)
    return default if x is None else int(round(x))


def r2(v):
    return round(float(v), 2)


def pt(p):
    return [round(p[0], 2), round(p[1], 2)]


def line(pts):
    out = []
    for p in pts:
        q = pt(p)
        if not out or q != out[-1]:
            out.append(q)
    return out


def polys(g, min_area=0.5):
    if g is None or g.is_empty:
        return []
    if isinstance(g, Polygon):
        return [g] if g.area >= min_area else []
    if hasattr(g, "geoms"):
        return [p for s in g.geoms for p in polys(s, min_area)]
    return []


def lines(g):
    if g is None or g.is_empty:
        return []
    if isinstance(g, LineString):
        return [g]
    if hasattr(g, "geoms"):
        return [p for s in g.geoms for p in lines(s)]
    return []


def ring(coords):
    r = line(coords)
    if len(r) > 1 and r[0] == r[-1]:
        r.pop()
    return r


def shape(p: Polygon):
    """Outer ring counter-clockwise seen from above (north up); numerically clockwise in (x,z)."""
    o = shapely.geometry.polygon.orient(p, sign=-1.0)
    return {"footprint": ring(o.exterior.coords), "holes": [h for h in (ring(i.coords) for i in o.interiors) if len(h) >= 3]}


def unshape(d):
    return Polygon(d["footprint"], d.get("holes") or [])


def names(tags):
    out = {}
    for lang, keys in (("en", ("name:en",)), ("zh", ("name:zh", "name:zh-Hans")), ("ms", ("name:ms",)), ("ta", ("name:ta",))):
        for k in keys:
            if k in tags:
                out[lang] = tags[k]
                break
    return out


def yes(v):
    return v is not None and v not in ("no", "false", "0")


def h01(s):
    return (zlib.crc32(s.encode()) & 0xFFFF) / 65535.0


def write_json(path, obj):
    tmp = f"{path}.tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, separators=(",", ":"))
    os.replace(tmp, path)


def read_json(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)
