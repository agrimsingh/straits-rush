# Bootstrap OSM point features until geo v1 street layers exist.
# uv run --with osmium python extract_osm.py in.osm.pbf out.json
import json, sys
from collections import Counter
import osmium

X = lambda lon: round((lon - 103.8530) * 111296.0, 2)
Z = lambda lat: round(-(lat - 1.2830) * 110575.0, 2)
BOX = (-2560, -2048, 2304, 2560)
inb = lambda x, z: BOX[0] <= x <= BOX[2] and BOX[1] <= z <= BOX[3]

def kind(t):
    hw, am, bar = t.get("highway"), t.get("amenity"), t.get("barrier")
    if hw == "bus_stop": return "busStop"
    if am == "taxi": return "taxiStand"
    if hw == "street_lamp": return "lamp"
    if bar == "bollard": return "bollard"
    if bar in ("guard_rail", "handrail", "fence"): return "guardRail" if bar == "guard_rail" else "fence"
    if am == "bench": return "bench"
    if am == "waste_basket": return "bin"
    if t.get("emergency") == "fire_hydrant": return "hydrant"
    if am == "post_box": return "postBox"
    if am == "bicycle_parking": return "bikeParking"
    if t.get("traffic_calming") in ("bump", "hump", "table", "cushion"): return "hump"
    if hw == "elevator": return "lift"
    if hw == "motorway_junction": return "exit"
    if t.get("man_made") == "street_cabinet": return "cabinet"
    if t.get("information") == "guidepost" or hw == "traffic_sign" or "traffic_sign" in t: return "sign"
    return None

KEEP = ["ref", "route_ref", "shelter", "bench", "covered", "lit", "barrier", "fence_type", "height", "traffic_calming", "material", "layer", "level", "traffic_sign", "destination", "lamp_mount"]
out, dest = [], {}

class H(osmium.SimpleHandler):
    def node(self, n):
        if not n.tags: return
        t = {k.k: k.v for k in n.tags}
        k = kind(t)
        if not k: return
        x, z = X(n.location.lon), Z(n.location.lat)
        if not inb(x, z): return
        f = {"geo": f"n{n.id}", "kind": k, "x": x, "z": z, "props": {a: t[a] for a in KEEP if a in t}}
        if "name" in t: f["name"] = t["name"]
        out.append(f)
    def way(self, w):
        t = {k.k: k.v for k in w.tags}
        if "highway" in t:
            d = {a: t[a] for a in ("destination", "destination:ref", "junction:ref", "destination:forward", "destination:lanes") if a in t}
            if d: dest[f"w{w.id}"] = d
            return
        k = kind(t)
        if not k or k in ("sign",): return
        try: pts = [(X(n.lon), Z(n.lat)) for n in w.nodes]
        except osmium.InvalidLocationError: return
        if not pts or not inb(*pts[0]): return
        cx = round(sum(p[0] for p in pts) / len(pts), 2); cz = round(sum(p[1] for p in pts) / len(pts), 2)
        f = {"geo": f"w{w.id}", "kind": k, "x": cx, "z": cz, "props": {a: t[a] for a in KEEP if a in t}}
        if k in ("fence", "guardRail"): f["pts"] = [c for p in pts for c in p]
        if "name" in t: f["name"] = t["name"]
        out.append(f)

H().apply_file(sys.argv[1], locations=True)
json.dump({"features": out, "dest": dest}, open(sys.argv[2], "w"))
print(Counter(f["kind"] for f in out), len(dest))
