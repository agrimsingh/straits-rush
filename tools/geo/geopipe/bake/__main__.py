"""uv run python -m geopipe.bake --base <layers dir> --out <dir>"""
import argparse, os, sys, time

from ..common import read_json, write_json
from ..frame import AREAS, parse_area
from . import baker


def subdirs(root):
    if not root or not os.path.isdir(root):
        return []
    return [os.path.join(root, d) for d in sorted(os.listdir(root))
            if os.path.isdir(os.path.join(root, d)) and d != "bake" and not d.startswith(("_", "."))]


def table(rep):
    kb = lambda n: f"{n / 1024:10.1f}"
    out = ["| layer | mode | count | source KiB | baked KiB | gzip KiB |", "|---|---|---:|---:|---:|---:|"]
    for r in rep["layers"]:
        out.append(f"| {r['layer']} | {r['mode']} | {r['count']} | {kb(r['sourceBytes']).strip()} | {kb(r['rawBytes']).strip()} | {kb(r['gzipBytes']).strip()} |")
    raw, gz = (sum(r[k] for r in rep["layers"]) for k in ("rawBytes", "gzipBytes"))
    out.append(f"| **total** | | | {kb(rep['sourceBytes']).strip()} | {kb(raw).strip()} | {kb(gz).strip()} |")
    out.append(f"\n{rep['tiles']} tiles in {rep['files']} files, {rep['outputBytes'] / 1e6:.2f} MB on disk.")
    return "\n".join(out) + "\n"


def main(argv=None):
    ap = argparse.ArgumentParser(prog="geopipe.bake", description="Bake processed geo layers into runtime tiles.")
    ap.add_argument("--base", required=True, help="directory of processed layers")
    ap.add_argument("--out", required=True)
    ap.add_argument("--overlay", action="append", default=[], help="extra layer dir overriding --base (repeatable)")
    ap.add_argument("--staging", help="directory whose subfolders are overlays, e.g. staging/approved")
    ap.add_argument("--area", help="preset or minx,minz,maxx,maxz; defaults to the base manifest coverage")
    ap.add_argument("--cache", help="unused; accepted for interface compatibility")
    ap.add_argument("--mode", action="append", default=[], metavar="LAYER=MODE", help="override clip|own|points|global")
    ap.add_argument("--raw", action="store_true", help="store chunks without internal gzip")
    ap.add_argument("--strict", action="store_true", help="fail instead of passing a broken layer through")
    ap.add_argument("--report", help="write the per-layer size report (.json) and a .md table beside it")
    a = ap.parse_args(argv)

    bounds = None
    if a.area:
        area = parse_area(a.area)
        mp = os.path.join(a.base, "manifest.json")
        man = read_json(mp) if os.path.exists(mp) else {}
        if man.get("area", {}).get("name") != area.name:
            bounds = area.grow(200).snap().bounds if a.area in AREAS else area.snap().bounds
    t0 = time.time()
    _, rep = baker.bake([a.base, *subdirs(a.staging), *a.overlay], a.out, bounds,
                        dict(m.split("=", 1) for m in a.mode), not a.raw, strict=a.strict)
    rep["seconds"] = round(time.time() - t0, 1)
    print(table(rep))
    if a.report:
        write_json(a.report, rep)
        with open(os.path.splitext(a.report)[0] + ".md", "w") as f:
            f.write(table(rep))


if __name__ == "__main__":
    sys.exit(main())
