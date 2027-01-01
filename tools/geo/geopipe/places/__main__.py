"""python -m geopipe.places --area core --base <dir> --out <dir> --cache <dir> [--osm file.pbf]"""
import argparse, glob, json, os, shutil, time
from collections import Counter
from pathlib import Path

import osmium
from rapidfuzz import fuzz

from ..build import envelope
from ..cli import DEFAULT_WORK
from ..common import read_json, write_json
from ..frame import Area, parse_area
from ..osm import load_osm
from . import fetch, sources
from .city import City
from .frontage import Streets
from .hotspots import build_hotspots
from .merge import dedupe
from .pipeline import add_wikidata, coalesce, emit, final_dedupe, filter_places, mark_anchors, prominence, settle
from .taxonomy import CATEGORIES, group

HERE = Path(__file__).parent


def coverage(area, base):
    m = os.path.join(base, "manifest.json")
    c = area.grow(200).snap()
    if os.path.exists(m):
        man = read_json(m)
        k = man["coverage"]
        bc = Area(k["name"], k["minX"], k["minZ"], k["maxX"], k["maxZ"])
        if man.get("area", {}).get("name") == area.name or c == bc:
            return bc
        return Area(c.name, max(c.min_x, bc.min_x), max(c.min_z, bc.min_z), min(c.max_x, bc.max_x), min(c.max_z, bc.max_z))
    return c


def covers(path, cov):
    with osmium.io.Reader(str(path)) as r:
        h = r.header().box()
        if not h.valid():
            return False
        w, s, e, n = cov.lonlat_bbox()
        return h.bottom_left.lon <= w and h.bottom_left.lat <= s and h.top_right.lon >= e and h.top_right.lat >= n


def find_osm(arg, cache, cov, area):
    if arg:
        return arg
    dirs = [Path(DEFAULT_WORK) / "raw", Path(cache), Path(cache).parent / "osm", Path(cache).parent]
    # largest preset first so that a fallback without header bounds is the safest choice
    names = [area.name, "wide", "sg-central", "msb", "core"]
    cands = [d / f"{n}.osm.pbf" for n in names for d in dirs] + \
        sorted((Path(f) for d in dirs for f in glob.glob(str(d / "*.osm.pbf"))), key=lambda f: -f.stat().st_size)
    cands = [f for f in cands if f.exists()]
    for f in cands[:1] if cands and cands[0].name == f"{area.name}.osm.pbf" else []:
        return str(f)
    for f in cands:
        if covers(f, cov):
            return str(f)
    if cands:
        return str(cands[0])
    raise SystemExit("no OSM extract found: pass --osm or run `geo fetch --area <area>`")


def main():
    ap = argparse.ArgumentParser(prog="geopipe.places")
    ap.add_argument("--area", default="core")
    ap.add_argument("--base", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--cache", required=True)
    ap.add_argument("--osm")
    ap.add_argument("--buildings", help="newer buildings.json overriding <base>/buildings.json")
    a = ap.parse_args()
    t0 = time.time()
    log = lambda m: print(f"[{time.time() - t0:5.1f}s] {m}", flush=True)
    area = parse_area(a.area)
    cov = coverage(area, a.base)
    os.makedirs(a.cache, exist_ok=True)
    os.makedirs(a.out, exist_ok=True)
    stats = Counter()
    curated = read_json(HERE / "curated.json")

    d = load_osm(find_osm(a.osm, a.cache, cov, area), cov)
    city = City(a.base, d, a.buildings)
    rel, rows = fetch.overture(a.cache, cov)
    log(f"loaded {len(city.B)} buildings, {len(rows)} Overture rows ({rel})")
    recs = sources.from_osm(d, [b.d for b in city.B], cov, int(rel[:4]), stats, curated)
    recs += sources.from_gov(a.cache, cov, stats)
    ovt = sources.from_overture(rows, stats)
    city.learn_postcodes(ovt)
    recs += ovt
    for r in recs:
        stats[f"in:{r.src}"] += 1
        city.assign(r, stats)
    log(f"{len(recs)} candidate records")
    clusters = dedupe(recs, city)
    log(f"{len(clusters)} places after deduplication")
    places = [coalesce(c, city) for c in clusters]
    legacy = sources.legacy_index(a.cache, stats)
    for p in places:
        g = group(p.cat)
        if g in ("food", "shop") and p.postcode in legacy:
            k = p.head.keys[0] if p.head.keys else ""
            for kind, lk in legacy[p.postcode]:
                if (kind == "licences") == (g == "food") and len(k) >= 5 and fuzz.token_set_ratio(k, lk) >= 92:
                    p.sources.append(f"gov:legacy-{kind}")
                    break
    places = final_dedupe(filter_places(places, city, stats))
    places = [p for p in places if cov.contains(p.x, p.z) or cov.contains(p.bx, p.bz)]
    wd = add_wikidata(places, a.cache)
    for p in places:
        p.prom = prominence(p, wd)
        if p.building is not None:
            city.B[p.building].recs.append(p)
    mark_anchors(city)
    streets = Streets(city)
    settle(places, city, streets)
    log(f"settled {sum(p.storefront for p in places)} storefronts")
    places.sort(key=lambda p: p.id)
    items = [emit(p, city) for p in places]
    for it in items:  # keep every point inside the coverage box
        if not cov.contains(it["x"], it["z"]):
            it["x"] = min(max(it["x"], cov.min_x), cov.max_x)
            it["z"] = min(max(it["z"], cov.min_z), cov.max_z)

    def credits(its):
        used = sorted({s for it in its for s in it["sources"]})
        ds = {**{k: v[0] for k, v in sources.GOV.items()}, "exits": sources.EXITS,
              **{f"legacy-{k}": v for k, v in sources.LEGACY.items()}}
        return [{"id": s, "ref": {"osm": "openstreetmap", "overture": f"overture-places/{rel}"}.get(s) or
                 (f"data.gov.sg/{ds[s[4:]]}" if s.startswith("gov:") else s)} for s in used]

    write_json(os.path.join(a.out, "places.json"), envelope("places", {"categories": list(CATEGORIES), "items": items}, cov, "v1",
                                                          sources=[c["ref"] for c in credits(items)] + ["wikidata"]))
    hs = build_hotspots(places, city, a.base, a.cache, cov, curated)
    write_json(os.path.join(a.out, "hotspots.json"), envelope("hotspots", hs, cov, "v1", sources=[c["ref"] for c in credits(hs)]))
    summary = {"overtureRelease": rel, "places": len(items), "storefronts": sum(i["storefront"] for i in items),
               "byCategory": dict(Counter(i["category"] for i in items).most_common()),
               "storefrontsByCategory": dict(Counter(i["category"] for i in items if i["storefront"]).most_common()),
               "bySource": dict(Counter(s for i in items for s in i["sources"]).most_common()),
               "byNameSource": dict(Counter(i["nameSource"] for i in items)),
               "multiSource": sum(len({s.split(":")[0] for s in i["sources"]}) > 1 for i in items),
               "hotspots": dict(Counter(h["kind"] for h in hs).most_common()),
               "pipeline": dict(sorted(stats.items()))}
    Path(a.out, "places-stats.json").write_text(json.dumps(summary, indent=1))
    for f in ("SCHEMA.md", "ATTRIBUTION.md"):
        if (HERE / f).exists():
            shutil.copy(HERE / f, os.path.join(a.out, f))
    log(f"wrote {len(items)} places and {len(hs)} hotspots to {a.out}")


if __name__ == "__main__":
    main()
