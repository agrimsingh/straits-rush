"""python -m geopipe.lta_api --cache DIR [--area core]"""
import argparse
import gzip
import os
import sys
import zipfile
from pathlib import Path

from ..frame import parse_area
from . import cache as C
from .client import KEY_ENV, ApiClient, AuthError, has_secret, read_key, scrub
from .fetch import MARKERS, Fetcher, log

HERE = Path(__file__).resolve().parent
DEFAULT = os.path.join(os.environ.get("GEO_WORK", str(HERE.parents[3] / ".cache" / "geo")), "raw", "lta-api")


def write_readme(cache):
    attr = cache.index.get("attribution") or C.credit(f"{C.now():%Y-%m-%d}")
    body = (HERE / "SCHEMA.md").read_text(encoding="utf-8").split("\n## Running the downloader")[0]
    text = f"{body.rstrip()}\n\n## Licence and attribution\nSource: [LTA DataMall](https://datamall.lta.gov.sg/). Licence: [{C.LICENCE}]({C.LICENCE_URL}).\n\n> {attr}\n"
    C.put_bytes(cache.root / "README.md", text.encode("utf-8"))


def check(root, key=None):
    """Scan every cached file, decompressing as needed. Returns offending paths."""
    bad = []
    leak = lambda b: has_secret(b, key)
    for p in sorted(Path(root).rglob("*")):
        if not p.is_file():
            continue
        if p.suffix == ".zip":
            try:
                C.inspect_zip(p, leak)
            except ValueError:
                bad.append(str(p))
            with zipfile.ZipFile(p) as z:
                if leak(z.comment) or any(leak(i.filename.encode() + i.comment) for i in z.infolist()):
                    bad.append(str(p))
        elif leak(gzip.decompress(p.read_bytes()) if p.suffix == ".gz" else p.read_bytes()):
            bad.append(str(p))
    return bad


def main(argv=None):
    ap = argparse.ArgumentParser(prog="python -m geopipe.lta_api", description="Download and cache LTA DataMall data.")
    ap.add_argument("--cache", help="cache directory (default $GEO_WORK/raw/lta-api)")
    ap.add_argument("--out", help="alias of --cache")
    ap.add_argument("--base", help="accepted for CLI compatibility; unused")
    ap.add_argument("--area", default="core", help="area for bus-arrival stops and bicycle parking")
    ap.add_argument("--stages", default=",".join(MARKERS), help="comma list of transit,bulk,samples")
    ap.add_argument("--refresh", action="store_true", help="download again what is already cached")
    ap.add_argument("--rounds", type=int, default=3, help="sample rounds")
    ap.add_argument("--span", type=float, default=600, help="seconds between first and last round start")
    ap.add_argument("--stops", type=int, default=40, help="bus stops sampled for arrivals")
    ap.add_argument("--month", help="force passenger-volume month YYYYMM")
    ap.add_argument("--interval", type=float, default=0.25, help="minimum seconds between API requests")
    ap.add_argument("--no-align", action="store_true", help="don't wait for a consistent speed-band version")
    ap.add_argument("--check", action="store_true", help="only scan the cache for leaked secrets")
    a = ap.parse_args(argv)
    root = Path(a.cache or a.out or DEFAULT)
    stages = [s for s in a.stages.split(",") if s]
    if bad := [s for s in stages if s not in MARKERS]:
        ap.error(f"unknown stage {bad[0]}")
    cache = C.Cache(root)
    key = read_key()
    if a.check:
        bad = check(root, key)
        print("\n".join(f"LEAK {p}" for p in bad) or f"clean: {root}")
        return 1 if bad else 0
    if not key:
        print(f"{KEY_ENV} is not set; using the existing cache ({len(cache.ok())} entries) and fetching nothing.")
        return 0 if cache.ok() else 2
    root.mkdir(parents=True, exist_ok=True)
    api = ApiClient(key, interval=max(a.interval, 0.1), log=log)
    f = Fetcher(cache, api, parse_area(a.area), refresh=a.refresh, rounds=a.rounds, span=a.span,
                stops=a.stops, month=a.month)
    write_readme(cache)
    cache.save()
    try:
        for s in stages:
            info = f.samples(align=not a.no_align) if s == "samples" else getattr(f, s)()
            log(f"{info['marker']} ({len(info['entries']) - len(info['missing'])}/{len(info['entries'])} cached)")
            write_readme(cache)
    except AuthError as e:
        print(f"aborted: {scrub(e, key)}", file=sys.stderr)
        return 3
    except Exception as e:  # never let an unscrubbed traceback out
        print(f"aborted: {type(e).__name__}: {scrub(e, key)}", file=sys.stderr)
        return 1
    finally:
        api.close()
    log(f"{api.requests} API requests")
    return 0


if __name__ == "__main__":
    sys.exit(main())
