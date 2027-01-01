"""Optional surveyed street layers (geopipe.streets output) used to keep planting off carriageways and paths."""
import os
import shapely
from shapely.geometry import LineString

from ..common import read_json, unshape

MAX_WIDEN = 3.0   # metres a surveyed kerb may extend the base carriageway; larger gaps are usually mismatches
FURNITURE = {"lamp_post": 1.8, "signal": 1.8, "control_box": 1.8, "hydrant": 1.5, "bus_stop": 7.0, "taxi_stand": 4.0,
             "bicycle_parking": 3.0, "barrier_gate": 3.0}
STRUCTURES = ("linkway", "overhead_bridge", "footbridge", "flyover", "vehicle_bridge")


def find(explicit, base):
    b = os.path.abspath(base)
    for d in ([explicit] if explicit else [base, os.path.join(b, "..", "streets"), os.path.join(b, "..", "..", "approved", "streets"),
                            os.path.join(b, "..", "..", "..", "staging", "approved", "streets")]):
        if d and os.path.exists(os.path.join(d, "kerbs.json")):
            return d
    if explicit:
        raise SystemExit(f"no kerbs.json in {explicit}")
    return None


def layer(d, name):
    p = os.path.join(d, f"{name}.json") if d else None
    return read_json(p)["items"] if p and os.path.exists(p) else []


def load(d, region):
    out = {"kerb": {}, "keepout": [], "struct": [], "paths": [], "feat": []}
    if not d:
        return out
    for x in layer(d, "road-extras"):
        if x.get("kerbLeft") and x.get("kerbRight") and (x.get("kerbCoverage") or 0) >= 0.5:
            out["kerb"][x["edge"]] = (x["kerbLeft"], x["kerbRight"])
    ln = lambda items: [i for i in items if i.get("points") and len(i["points"]) > 1 and (i.get("level") or 0) == 0
                        and region.intersects(LineString(i["points"]))]
    buf = lambda items, f: list(shapely.buffer([LineString(i["points"]) for i in items], [f(i) for i in items], quad_segs=2)) if items else []
    out["keepout"] = buf(ln(layer(d, "kerbs")), lambda i: 0.6) + buf(ln(layer(d, "crossings")), lambda i: (i.get("width") or 3) / 2 + 1.5)
    for s in layer(d, "structures"):
        if s["kind"] in STRUCTURES:
            g = shapely.make_valid(unshape(s)) if s.get("footprint") else \
                LineString(s["points"]).buffer((s.get("width") or 3) / 2, quad_segs=2) if len(s.get("points") or []) > 1 else None
            if g is not None and g.intersects(region):
                out["struct"].append(g)
    out["paths"] = [(LineString(p["points"]), min((p.get("width") or 1.8) / 2, 1.5)) for p in ln(layer(d, "paths"))]
    out["feat"] = [(f["x"], f["z"], FURNITURE[f["kind"]]) for f in layer(d, "furniture")
                   if f["kind"] in FURNITURE and "x" in f and (f.get("level") or 0) == 0 and region.bounds[0] <= f["x"] <= region.bounds[2]
                   and region.bounds[1] <= f["z"] <= region.bounds[3]]

    return out


def widen(line, half, left, right):
    """Strip out to the surveyed kerbs. In (x, z) the road's left lies on GEOS's right-hand side."""
    parts = [line.buffer(-w if sgn < 0 else w, single_sided=True) for w, sgn in ((left, -1), (right, 1)) if w > half + 0.05]
    return [shapely.make_valid(p) for p in parts if not p.is_empty]
