"""Input discovery and the per-layer placement policy."""
import math, os, re
from dataclasses import dataclass, field

from ..common import read_json
from .codec import FORM_AREA, FORM_LINE, FORM_NONE, FORM_POINT
from .geom import detect

ENVELOPE = ("schema", "schemaVersion", "release", "frame", "coverage", "sources")

# clip: cut at tile borders.  own: stored whole in one tile, referenced elsewhere.
# points: typed columns.  global: whole layer in the global file.
CLIP = {"land", "water", "green", "ground", "coast", "rail"}
OWN = {"kerbs", "markings", "paths", "furniture", "buildings", "bridges", "piers", "crossings", "structures", "places",
       "planting"}
POINTS = {"trees"}
# Optional global layers stored in a pack of their own, fetched only on request.
SEPARATE = {"places-directory", "mrt", "buses", "schedules", "ridership", "terrain-bed"}
# Canopy bands kept for reference, shipped together in a separate pack.
REFERENCE_BANDS = {"ecosystem", "ndvi", "ethHeight"}
GLOBAL = {"water-levels", "traffic", "hotspots", "landmarks", "mrt", "buses", "schedules", "ridership", "boats", "transit", "ferries"}
GRAPH_PATCH = {"road-heights", "road-extras", "roads-extras", "walk-heights", "walk-extras", "edge-heights", "edge-extras"}
GROUPS = {"streets", "street", "greenery", "transit"}
DROP_KEYS = {"phone", "phones", "telephone", "tel", "email", "emails", "fax", "mobile", "contact:phone", "contact:email"}
PATCH_KEYS = ("edge", "edgeId", "road", "roadId", "id")
BULK_POINTS = 2000
AUTO_CLIP_EXTENT = 1024.0


def norm(name):
    return name.lower().replace("_", "-")


def canonical(name):
    n = norm(name)
    m = re.fullmatch(r"(.+?)-v\d+", n)
    return m.group(1) if m and m.group(1) in (CLIP | OWN | POINTS | GLOBAL) else n


@dataclass
class Source:
    name: str
    path: str
    doc: dict
    nbytes: int
    patched: list = field(default_factory=list)

    @property
    def folder(self):
        return os.path.dirname(self.path)


def clean(v):
    if isinstance(v, dict):
        return {k: clean(x) for k, x in v.items() if k not in DROP_KEYS}
    if isinstance(v, list):
        if v and isinstance(v[0], (int, float)):
            return [clean(x) if isinstance(x, float) and not math.isfinite(x) else x for x in v]
        return [clean(x) for x in v]
    if isinstance(v, float) and not math.isfinite(v):
        return None
    return v


def discover(dirs):
    """Read layer files. Later directories override earlier ones layer by layer."""
    found, manifest = {}, {}
    for d in dirs:
        mp = os.path.join(d, "manifest.json")
        listed = {}
        if os.path.exists(mp):
            m = read_json(mp)
            if isinstance(m, dict) and "coverage" in m:
                if not manifest:
                    manifest = m
                listed = {v["file"]: k for k, v in (m.get("layers") or {}).items() if isinstance(v, dict) and "file" in v}
        files = [f for f in os.listdir(d) if f.endswith(".json") and f != "manifest.json"]
        # plain names first so that e.g. buildings_v1 overrides buildings in the same folder
        for f in sorted(files, key=lambda f: (canonical(f[:-5]) != norm(f[:-5]), f)):
            p = os.path.join(d, f)
            try:
                doc = read_json(p)
            except ValueError as e:
                print(f"warning: skipping unreadable {p}: {e}")
                continue
            if not (isinstance(doc, dict) and str(doc.get("schema", "")).startswith("geo.")) and f not in listed:
                if not isinstance(doc, dict) or canonical(f[:-5]) not in ("terrain", "canopy"):
                    continue
            name = canonical(listed.get(f) or f[:-5])
            doc = clean(doc)
            src = Source(name, p, doc, os.path.getsize(p))
            prev = found.get(name)
            found[name] = _merge(prev, src) if prev else src
    return manifest, found


def _merge(prev, new):
    """An overlay of id-keyed records without geometry patches the previous layer."""
    a, b = prev.doc.get("items"), new.doc.get("items")
    if isinstance(a, list) and isinstance(b, list) and b and a and all(detect(r) == FORM_NONE for r in b[:50]) \
            and detect(a[0]) != FORM_NONE:
        by = {r.get("id"): r for r in b}
        items = [{**r, **by.get(r.get("id"), {})} for r in a]
        doc = {**new.doc, "items": items, "sources": sorted(set(prev.doc.get("sources", [])) | set(new.doc.get("sources", [])))}
        return Source(new.name, new.path, doc, prev.nbytes + new.nbytes, prev.patched + [prev.path])
    return new


def is_graph(body):
    n, e = body.get("nodes"), body.get("edges")
    return isinstance(n, list) and isinstance(e, list) and all(
        isinstance(x, dict) and "from" in x and "to" in x and detect(x) == FORM_LINE for x in e[:20])


def is_records(v):
    return isinstance(v, list) and len(v) > 0 and all(isinstance(x, dict) for x in v)


def _extent(r, form):
    pts = r["footprint"] if form == FORM_AREA else r["points"]
    xs = [p[0] for p in pts]; zs = [p[1] for p in pts]
    return max(max(xs) - min(xs), max(zs) - min(zs))


def _index_bound(r, form):
    """True when attributes look tied to vertex indices, so cutting would corrupt them."""
    pts = r["footprint"] if form == FORM_AREA else r["points"]
    n = len(pts)
    for k, v in r.items():
        if k in ("points", "footprint", "holes"):
            continue
        if isinstance(v, list) and v and len(v) in (n, n - 1) and n > 3:
            return True
        if isinstance(v, list) and v and "edge" in k.lower() and form == FORM_AREA:
            return True
        if isinstance(v, list) and any(isinstance(x, dict) and detect(x) != FORM_NONE for x in v[:3]):
            return True
    return False


def policy(name, items, overrides):
    base = name.split(".")[-1]
    if name in overrides or base in overrides:
        return overrides.get(name, overrides.get(base))
    if name in GLOBAL or name.split(".")[0] in GLOBAL:
        return "global"
    forms = [detect(r) for r in items]
    geo = [(r, f) for r, f in zip(items, forms) if f != FORM_NONE]
    if not geo:
        return "global"
    if all(f == FORM_POINT for _, f in geo) and (base in POINTS or (base not in OWN and len(items) >= BULK_POINTS)):
        return "points"
    if base in OWN:
        return "own"
    shapes = [(r, f) for r, f in geo if f in (FORM_AREA, FORM_LINE)]
    if any(_index_bound(r, f) for r, f in shapes):
        return "own"
    if base in CLIP:
        return "clip"
    return "auto"


def clip_this(mode, r, form):
    if form not in (FORM_AREA, FORM_LINE):
        return False
    return mode == "clip" or (mode == "auto" and _extent(r, form) > AUTO_CLIP_EXTENT)


def patch_records(body):
    """(target id, attrs) pairs from a graph patch layer, or None."""
    for key in ("items", "edges", "byEdge", "heights"):
        v = body.get(key)
        if isinstance(v, list) and v and isinstance(v[0], dict):
            k = next((k for k in PATCH_KEYS if k in v[0]), None)
            if k is None:
                return None
            return [(r.get(k), {a: b for a, b in r.items() if a not in (k, "id")}) for r in v]
        if isinstance(v, dict) and v:
            field_name = "heights" if key == "heights" else "values"
            return [(i, a if isinstance(a, dict) else {field_name: a}) for i, a in v.items()]
    rest = {k: v for k, v in body.items() if isinstance(v, (dict, list))}
    if rest and len(rest) == len(body):
        return [(i, a if isinstance(a, dict) else {"heights": a}) for i, a in rest.items()]
    return None
