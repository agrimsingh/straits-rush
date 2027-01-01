"""Compatibility check against a base layer: python -m geopipe.buildings_v1.check BASE OUT"""
import os, sys

from ..common import read_json
from .typology import KITS, TYPOLOGIES

SOURCES = {"measured", "osm-levels", "estimated", "hdb", "published", "overture"}


def signed(ring):
    return sum(x0 * z1 - x1 * z0 for (x0, z0), (x1, z1) in zip(ring, ring[1:] + ring[:1])) / 2


def check(base, out):
    A = {b["id"]: b for b in read_json(os.path.join(base, "buildings.json"))["items"]}
    B = read_json(os.path.join(out, "buildings.json"))["items"]
    err = []
    need = lambda ok, msg: ok or err.append(msg)
    ids = [b["id"] for b in B]
    need(len(ids) == len(set(ids)), "duplicate ids")
    need(not set(A) - set(ids), f"missing ids: {sorted(set(A) - set(ids))[:5]}")
    moved = 0
    ref = signed(next(iter(A.values()))["footprint"]) if A else None
    for b in B:
        i = b["id"]
        need(b["height"] > 0 and b["heightSource"] in SOURCES and b.get("heightRef"), f"{i} height")
        need(b["heightEstimated"] == (b["heightSource"] == "estimated"), f"{i} estimated flag")
        need(0 <= b["heightConfidence"] <= 1 and 0 <= b["typologyConfidence"] <= 1, f"{i} confidence")
        need(b["typology"] in TYPOLOGIES and b["kit"] in KITS, f"{i} class")
        need(all(0 <= e < len(b["footprint"]) for e in b["frontEdges"]), f"{i} edges")
        need(abs(max(p["height"] for p in b["parts"]) - b["height"]) < 0.01, f"{i} top part")
        need(all(0 <= p["minHeight"] < p["height"] for p in b["parts"]), f"{i} part range")
        need(all(not p.get("roof") or (p["roof"].get("height") or 0) <= p["height"] - p["minHeight"] + 0.01 for p in b["parts"]), f"{i} roof")
        need(not b.get("hidden") or b.get("hiddenReason"), f"{i} hidden reason")
        need(all("kit" not in p or p["kit"] in KITS and p["typology"] in TYPOLOGIES for p in b["parts"]), f"{i} part class")
        a = A.get(i)
        if not a:
            need(abs(signed(b["footprint"])) > 0 and (ref is None or signed(b["footprint"]) * ref > 0), f"{i} winding")
            continue
        moved += a["height"] != b["height"] and not a["heightEstimated"]
        need(set(a) <= set(b), f"{i} dropped fields")
        for k in ("footprint", "holes", "centroid", "tile", "areaM2"):
            need(a[k] == b[k], f"{i} {k} changed")
        need([p["id"] for p in a["parts"]] == [p["id"] for p in b["parts"]], f"{i} part ids")
        for p, q in zip(a["parts"], b["parts"]):
            need(set(p) <= set(q) and p["footprint"] == q["footprint"] and p["holes"] == q["holes"], f"{i} part {p['id']}")
    print(f"{len(B)} buildings, {moved} known heights changed, {len(err)} errors")
    for e in err[:20]:
        print(e)
    return not err


if __name__ == "__main__":
    sys.exit(0 if check(*sys.argv[1:3]) else 1)
