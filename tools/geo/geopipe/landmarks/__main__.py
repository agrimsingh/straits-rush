"""python -m geopipe.landmarks --area core --base DIR --out DIR --cache DIR"""
import argparse, os, shutil
from pathlib import Path

from ..build import envelope
from ..common import read_json, write_json
from ..frame import Area, parse_area, to_xz
from .build import Resolver, osm_ids
from .sources import Base, osm_subset
from .sheet import contact_sheet
from . import terrain

HERE = Path(__file__).resolve().parent
SOURCES = ["openstreetmap", "wikidata", "curated-published-facts"]


def coverage(spec, manifest):
    area = parse_area(spec)
    if manifest.get("area", {}).get("name") == area.name:
        c = manifest["coverage"]
        return Area(c["name"], c["minX"], c["minZ"], c["maxX"], c["maxZ"])
    return area.grow(200).snap()


def main(argv=None):
    ap = argparse.ArgumentParser(prog="geopipe.landmarks")
    ap.add_argument("--area", default="core")
    ap.add_argument("--base", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--cache", required=True)
    ap.add_argument("--osm", help="OSM extract (.osm.pbf); default: searched in --cache and its sibling osm/")
    ap.add_argument("--ground", help='terrain dir or JSON {"<site id>": ground y}; default: sibling terrain/ next to --out, else terrain.json in --base')
    ap.add_argument("--sheet", help="optional path for a contact sheet image")
    a = ap.parse_args(argv)

    base = Base(a.base)
    cov = coverage(a.area, base.manifest)
    cat = read_json(HERE / "catalogue.json")["sites"]
    recs = [r for r in cat if cov.contains(*to_xz(r["lon"], r["lat"]))]
    extra = osm_subset(osm_ids(recs, base), cov, a.cache, a.osm) if recs else {}
    ground = None
    gpath = a.ground or os.path.join(os.path.dirname(os.path.abspath(a.out)), "terrain")
    if not a.ground and not os.path.isdir(gpath) and os.path.exists(os.path.join(a.base, "terrain.json")):
        gpath = a.base
    if a.ground:
        ground = terrain.load(gpath)
    elif os.path.isdir(gpath):
        try:
            ground = terrain.load(gpath)
        except ValueError as e:
            print(f"warning: {e}; keeping estimated anchor.y")
    res = Resolver(base, extra, ground)
    items = [res.site(r) for r in recs]
    if res.missing:
        print("missing geometry:", " ".join(sorted(set(res.missing))))
    os.makedirs(a.out, exist_ok=True)
    write_json(os.path.join(a.out, "landmarks.json"), envelope("landmarks", items, cov, "v1", sources=SOURCES + (["terrain"] if ground else [])))
    for f in ("SCHEMA.md", "ATTRIBUTION.md"):
        shutil.copyfile(HERE / f, os.path.join(a.out, f))
    print(f"landmarks: {len(items)} sites, {sum(len(i['subsites']) for i in items)} subsites")
    if a.sheet and items:
        contact_sheet(a.base, items, a.sheet)


if __name__ == "__main__":
    main()
