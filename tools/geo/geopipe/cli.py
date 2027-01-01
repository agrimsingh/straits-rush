"""geo command line."""
import argparse, os, shutil, subprocess, urllib.request
from pathlib import Path

from .build import build_base
from .frame import parse_area
from .pipeline import STAGES, run_all
from .render import render_map

GEOFABRIK = "https://download.geofabrik.de/asia/malaysia-singapore-brunei/malaysia-singapore-brunei-latest.osm.pbf"
HERE = Path(__file__).resolve().parent.parent
DEFAULT_WORK = os.environ.get("GEO_WORK", str(HERE.parent.parent / ".cache" / "geo"))


def fetch(args):
    work = Path(args.work) / "raw"
    work.mkdir(parents=True, exist_ok=True)
    src = Path(args.source) if args.source else work / "msb.osm.pbf"
    if not src.exists():
        print("downloading", GEOFABRIK)
        urllib.request.urlretrieve(GEOFABRIK, f"{src}.part")
        os.replace(f"{src}.part", src)
    area = parse_area(args.area)
    # generous pad so coastline survives; smart extract keeps whole multipolygons
    bbox = ",".join(f"{v:.5f}" for v in area.grow(3000).lonlat_bbox())
    out = args.out or str(work / f"{area.name}.osm.pbf")
    if not shutil.which("osmium"):
        raise SystemExit("osmium-tool is required (apt install osmium-tool)")
    subprocess.run(["osmium", "extract", "-s", "smart", "-b", bbox, str(src), "-o", out, "--overwrite"], check=True)
    print(out)


def build(args):
    area = parse_area(args.area)
    pbf = args.pbf or str(Path(args.work) / "raw" / f"{area.name}.osm.pbf")
    build_base(pbf, area, args.out or str(Path(args.work) / "out" / area.name), args.margin, args.release)


def run(args):
    area = parse_area(args.area)
    pbf = args.pbf or str(Path(args.work) / "raw" / f"{area.name}.osm.pbf")
    if not os.path.exists(pbf):
        args.source = args.source or None
        args.out = pbf
        fetch(args)
    run_all(area, args.work, pbf, args.caches, args.only.split(",") if args.only else None, args.fresh)


def render(args):
    b = parse_area(args.area).bounds if args.area else None
    render_map(args.src, args.out, b, args.width, args.title)


def main():
    ap = argparse.ArgumentParser(prog="geo")
    ap.add_argument("--work", default=DEFAULT_WORK, help="cache/output dir (env GEO_WORK)")
    sub = ap.add_subparsers(required=True)
    p = sub.add_parser("fetch", help="download and clip OSM")
    p.add_argument("--area", default="core"); p.add_argument("--source"); p.add_argument("--out"); p.set_defaults(f=fetch)
    p = sub.add_parser("build", help="build base layers")
    p.add_argument("--area", default="core"); p.add_argument("--pbf"); p.add_argument("--out")
    p.add_argument("--margin", type=float, default=200); p.add_argument("--release", default="v0"); p.set_defaults(f=build)
    p = sub.add_parser("all", help="run the full v1 pipeline and bake tiles")
    p.add_argument("--area", default="core"); p.add_argument("--pbf"); p.add_argument("--source")
    p.add_argument("--caches", help="folder of per-topic caches to seed from"); p.add_argument("--only", help="comma list of " + ",".join(STAGES))
    p.add_argument("--fresh", action="store_true"); p.set_defaults(f=run)
    p = sub.add_parser("render", help="render a map")
    p.add_argument("src"); p.add_argument("out"); p.add_argument("--area"); p.add_argument("--width", type=int, default=1600)
    p.add_argument("--title"); p.set_defaults(f=render)
    args = ap.parse_args()
    args.f(args)
