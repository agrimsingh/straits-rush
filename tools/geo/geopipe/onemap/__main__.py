"""uv run python -m geopipe.onemap --area core --base DIR --out DIR --cache DIR"""
import argparse, datetime, os, shutil, sys

from ..build import envelope
from ..common import read_json, write_json
from ..frame import Area, parse_area
from . import fill, geocode, points, themes
from .client import Budget, Cache, Client, Stop, have_credentials
from .policy import LICENCE, POLICY, notice

HERE = os.path.dirname(os.path.abspath(__file__))


def coverage(area, base):
    path = os.path.join(base, "manifest.json")
    if os.path.exists(path):
        m = read_json(path)
        if m.get("area") == area.to_json() and m.get("coverage"):
            c = m["coverage"]
            return Area(c["name"], c["minX"], c["minZ"], c["maxX"], c["maxZ"])
    return area.grow(200).snap()


def log(msg):
    print(msg, flush=True)


def main(argv=None):
    ap = argparse.ArgumentParser(prog="geopipe.onemap")
    ap.add_argument("--area", default="core")
    ap.add_argument("--base", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--cache", required=True)
    ap.add_argument("--raw", help="folder of teammates' cached downloads, read only")
    ap.add_argument("--geocode", action="append", default=[], help="extra CSV/JSON of unmatched queries")
    ap.add_argument("--max-calls", type=int, default=1500)
    ap.add_argument("--rate", type=float, default=2.5, help="requests per second, capped at 3")
    ap.add_argument("--name-min-area", type=float, default=150.0)
    ap.add_argument("--no-themes", action="store_true")
    ap.add_argument("--offline", action="store_true", help="use cached responses only")
    a = ap.parse_args(argv)

    if not a.offline and not have_credentials():
        log("onemap: skipped, ONEMAP_API_EMAIL / ONEMAP_API_PASSWORD not set")
        return 0
    cov = coverage(parse_area(a.area), a.base)
    load = lambda n: read_json(os.path.join(a.base, n + ".json"))
    index = fill.Index(load("buildings")["items"])
    edges = [e for n in ("roads", "walks") if os.path.exists(os.path.join(a.base, n + ".json")) for e in load(n)["edges"]]

    cache = Cache(a.cache)
    client = Client(cache, a.rate, a.max_calls, offline=a.offline)
    pool = points.Pool()
    try:
        th = ([], [], []) if a.no_themes else themes.build_themes(client, cov, index)
        outliers = fill.street_outliers(index, edges)
        targets = fill.plan(index, cov, outliers, a.name_min_area)
        log(f"onemap: {len(targets)} sampling targets, {len(outliers)} suspicious OSM streets")
        complete = True
        # Hold back a small share of the budget for forward lookups.
        client.max_calls = max(0, a.max_calls - 50)
        try:
            points.sample(client, pool, targets, log)
        except Budget:
            complete = False
            log("onemap: sampling stopped at the call cap or end of cache")
        client.max_calls = a.max_calls

        fills, conflicts, stats, ev = fill.match_all(index, pool, cov, fill.known_streets(index, edges), outliers)
        queries, hstats = geocode.hdb_uncovered(a.raw, cov)
        queries += geocode.extra_queries(a.geocode + geocode.discover(a.raw))
        found, gstats = geocode.geocode(client, pool, queries, cov, index)
    except Stop as err:
        log(f"onemap: stopped without writing output ({err})")
        return 2
    finally:
        cache.flush()

    dates = cache.dates()
    day = dates[-1] if dates else datetime.date.today().isoformat()
    if len(dates) > 1:
        day = f"{dates[0]} to {dates[-1]}"
    os.makedirs(a.out, exist_ok=True)

    def write(name, items, dataset, body=None, sources=("onemap", "openstreetmap")):
        for it in items:
            it["licence"] = LICENCE
        pol = {"verdict": POLICY["verdict"], "ship": True, "licence": LICENCE, "file": "policy.json",
               "attribution": notice(dataset, day)}
        write_json(os.path.join(a.out, name + ".json"),
                   envelope(name, {"policy": pol, "items": items, **(body or {})}, cov, "v1", sources=sources))

    for c in conflicts:
        c["licence"] = LICENCE
    stats.update({"suspiciousStreets": sum(1 for i in outliers if cov.contains(*index.b[index.pos[i]]["centroid"])),
                  "clearErrors": sum(c["severity"] == "error" for c in conflicts),
                  "samplingComplete": complete, "addressPoints": len(pool.recs)})
    write("address-fill", fills, "OneMap Reverse Geocode",
          {"conflicts": [c for c in conflicts if c["severity"] == "error"],
           "possibleConflicts": [c for c in conflicts if c["severity"] != "error"],
           "stats": stats, "evaluation": ev})
    # `lookup` maps normalized query -> item, alongside the standard items array.
    write("geocoded", list(found.values()), "OneMap Search",
          {"lookup": {k: {f: v[f] for f in ("id", "x", "z", "postcode", "confidence")} for k, v in found.items()},
           "stats": {**hstats, **gstats}}, ("onemap", "openstreetmap", "data.gov.sg"))
    if not a.no_themes:
        write("themes", th[0], "; ".join(f"{m['name']} ({m['owner']})" for m in th[1]) or "OneMap Themes",
              {"themes": th[1], "errors": th[2]})
    write_json(os.path.join(a.out, "policy.json"),
               {**POLICY, "coverage": cov.to_json(),
                "attribution": [notice("OneMap Search, Reverse Geocode and Themes", day)]})
    for doc in ("SCHEMA.md", "ATTRIBUTION.md", "TERMS.md"):
        shutil.copy(os.path.join(HERE, doc), os.path.join(a.out, doc))
    log(f"onemap: {client.calls} calls, {client.hits} cache hits, {client.throttled} throttled")
    log(f"stats {stats}\nevaluation {ev}\ngeocoded {len(found)} {({**hstats, **gstats})}\nthemes {len(th[0])}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
