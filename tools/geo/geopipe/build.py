"""Build the base layer set from an OSM extract."""
import datetime, os, time

from .buildings import build_buildings
from .common import write_json
from .osm import load_osm
from .roads import build_roads, build_walks
from .surfaces import build_surfaces, build_trees, build_structures, WATER_Y

SCHEMA_VERSION = 1


def envelope(layer, body, coverage, release, sources=("openstreetmap",)):
    head = {"schema": f"geo.{layer}", "schemaVersion": SCHEMA_VERSION, "release": release, "frame": "world-xz",
            "coverage": coverage.to_json(), "sources": list(sources)}
    return {**head, **(body if isinstance(body, dict) else {"items": body})}


def build_base(pbf, area, out_dir, margin=200, release="v0"):
    cov = area.grow(margin).snap()
    t0 = time.time()
    d = load_osm(pbf, cov)
    print(f"osm loaded in {time.time() - t0:.1f}s")
    roads, walks = build_roads(d, cov), build_walks(d, cov)
    layers = {"buildings": build_buildings(d, cov), "roads": roads, "walks": walks, **build_surfaces(d, cov),
              "trees": build_trees(d, cov), **build_structures(d, cov, roads, walks)}
    os.makedirs(out_dir, exist_ok=True)
    counts = {}
    for name, body in layers.items():
        write_json(os.path.join(out_dir, f"{name}.json"), envelope(name, body, cov, release))
        counts[name] = {k: len(v) for k, v in body.items()} if isinstance(body, dict) else len(body)
        print(name, counts[name])
    manifest = {"schemaVersion": SCHEMA_VERSION, "release": release, "area": area.to_json(), "coverage": cov.to_json(),
                "waterY": WATER_Y, "generated": datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds"),
                "layers": {k: {"file": f"{k}.json", "count": v, "release": release} for k, v in counts.items()}}
    write_json(os.path.join(out_dir, "manifest.json"), manifest)
    return manifest
