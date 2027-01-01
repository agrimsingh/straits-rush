"""python -m geopipe.transit --area core --base DIR --out DIR --cache DIR"""
import argparse, datetime, os, shutil, time
from pathlib import Path

from ..build import envelope
from ..cli import DEFAULT_WORK
from ..common import read_json, write_json
from ..frame import Area, parse_area
from .boats import build_boats
from .buses import build_buses
from .gtfs import Feed
from .mrt import RailBuilder
from .network import Network
from .ridership import build_ridership
from .schedules import build_schedules
from .sources import gather
from .terrain import Terrain
from .tracks import build_tracks
from .util import Osm

HERE = Path(__file__).resolve().parent


def main():
    ap = argparse.ArgumentParser(prog="geopipe.transit", description="MRT, bus, schedule, ridership and boat layers")
    ap.add_argument("--area", default="core")
    ap.add_argument("--base", required=True, help="directory with the base layers (roads.json, ...)")
    ap.add_argument("--out", required=True)
    ap.add_argument("--cache", default=os.path.join(DEFAULT_WORK, "raw", "transit"))
    ap.add_argument("--lta-cache", default=os.environ.get("LTA_API_CACHE"), help="shared LTA DataMall API cache with index.json")
    ap.add_argument("--terrain", help="directory with terrain.json (default: --base when present, else flat ground at 4.0)")
    ap.add_argument("--date", help="reference date YYYY-MM-DD (default today, SGT)")
    ap.add_argument("--refresh", action="store_true")
    ap.add_argument("--offline", action="store_true")
    ap.add_argument("--stats", help="write build statistics here")
    a = ap.parse_args()

    base_dir, out = Path(a.base), Path(a.out)
    load = lambda n: read_json(base_dir / f"{n}.json") if (base_dir / f"{n}.json").exists() else None
    man = load("manifest")
    if man and man.get("coverage"):
        c = man["coverage"]
        cov = Area(c["name"], c["minX"], c["minZ"], c["maxX"], c["maxZ"])
    else:
        cov = parse_area(a.area).grow(200).snap()
    base = {n: load(n) for n in ("roads", "walks", "buildings", "water", "piers")}
    if not base["roads"]:
        raise SystemExit(f"{base_dir}/roads.json is required")
    today = datetime.date.fromisoformat(a.date) if a.date else (datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(hours=8)).date()

    t0 = time.time()
    paths, meta = gather(a.cache, a.refresh, a.offline, a.lta_cache)
    tag = lambda n: "lta-datamall" if meta.get(n, {}).get("official") else "lta-datamall-mirror"
    md = read_json(paths["mrtdown.json"]) if "mrtdown.json" in paths else None
    holidays = {d["date"] for y in (md or {}).get("public-holiday", {}).values() for d in y["dates"]}
    osm = Osm(paths["osm-transit.osm.pbf"])
    net = Network(Feed(paths["gtfs-train.zip"], today, holidays), md, today)
    stats = {"trackHops": build_tracks(net, osm, paths.get("dgs-railline.geojson"))}
    mrt = RailBuilder(net, osm, paths, base, cov, Terrain(a.terrain or base_dir)).build()
    print(f"rail built ({time.time() - t0:.0f}s)")
    sch = build_schedules(net, cov, tag("gtfs-train.zip"))
    buses, stats["buses"] = build_buses(paths, osm, base, cov, tag("bus-routes.json"))
    print(f"buses built ({time.time() - t0:.0f}s)", stats["buses"])
    ride = build_ridership(net, paths, {"rail": tag("pv-train.csv"), "bus": tag("pv-bus.csv")}, holidays, mrt, [s["id"] for s in buses["stops"]])
    boats = build_boats(osm, base, cov)
    community = ["mrtdown"] if md else []
    layers = {
        "mrt": (mrt, ["openstreetmap", "lta-datamall", "data.gov.sg", *community, "wikipedia", "sgwiki"]),
        "schedules": (sch, [tag("gtfs-train.zip"), *community]),
        "buses": (buses, [tag("bus-routes.json"), "lta-datamall", "openstreetmap"]),
        "ridership": (ride, sorted({tag("pv-train.csv"), tag("pv-bus.csv")})),
        "boats": (boats, ["openstreetmap", "curated"]),
    }
    out.mkdir(parents=True, exist_ok=True)
    for name, (body, src) in layers.items():
        write_json(out / f"{name}.json", envelope(name, body, cov, "v1", sources=list(dict.fromkeys(src))))
    for f in ("SCHEMA.md", "ATTRIBUTION.md"):
        if (HERE / f).exists():
            shutil.copy(HERE / f, out / f)
    stats["inputs"] = {k: v for k, v in meta.items() if k in paths}
    stats["serviceDates"] = sch["serviceDates"]
    if a.stats:
        write_json(a.stats, stats)


if __name__ == "__main__":
    main()
