"""Greenery layers: uv run python -m geopipe.greenery --area core --base DIR --out DIR --cache DIR"""
import argparse, glob, os, shutil, time
from collections import Counter
from pathlib import Path

import numpy as np
import osmium
from shapely.geometry import LineString

from ..build import envelope
from ..cli import DEFAULT_WORK
from ..common import read_json, write_json
from ..frame import Area, parse_area
from ..osm import load_osm, OsmData
from . import sources, verges, trees as T, canopy as C
from .areas import Green, PAL
from .grid import Grid, blocks
from .refine import refine
from .planting import build_planting
from .site import Site, rank
from .streets import find as find_streets
from .species import KINDS, Picker, SP

HERE = Path(__file__).resolve().parent
ECOSYSTEM = {1: "buildings", 2: "impervious", 3: "pervious-bare", 4: "unmanaged-canopy", 5: "unmanaged-open",
             6: "managed-canopy", 7: "managed-open", 8: "freshwater-swamp-forest", 9: "freshwater-marsh", 10: "mangrove",
             11: "watercourse", 12: "waterbody", 13: "marine"}


def coverage(area, base):
    p = os.path.join(base, "manifest.json")
    if os.path.exists(p):
        c = read_json(p)["coverage"]
        return Area(c["name"], c["minX"], c["minZ"], c["maxX"], c["maxZ"])
    return area.grow(200).snap()


def find_pbf(cache, cov, name="core"):
    cands = [f for d in (os.path.join(cache, "osm"), os.path.join(cache, "..", "osm"), os.path.join(DEFAULT_WORK, "raw"))
             for f in glob.glob(os.path.join(d, "*.osm.pbf"))]
    w, s, e, n = cov.lonlat_bbox()
    cands.sort(key=os.path.getsize)
    for f in cands:
        r = osmium.io.Reader(f, osmium.osm.osm_entity_bits.NOTHING)
        b = r.header().box()
        r.close()
        if b.valid() and b.bottom_left.lon <= w and b.bottom_left.lat <= s and b.top_right.lon >= e and b.top_right.lat >= n:
            return f
    named = {os.path.basename(f).split(".")[0]: f for f in cands}
    return named.get(name) or named.get("sg-central") or (cands[-1] if cands else None)


def optional(fn, what):
    try:
        return fn()
    except Exception as e:
        print(f"warning: {what} unavailable ({e}); continuing without it")
        return None


def run(a):
    t0 = time.time()
    log = lambda m: print(f"[{time.time() - t0:6.1f}s] {m}", flush=True)
    cov = coverage(parse_area(a.area), a.base)
    os.makedirs(a.out, exist_ok=True)
    os.makedirs(a.cache, exist_ok=True)
    pbf = a.pbf or find_pbf(a.cache, cov, a.area)
    if not pbf:
        log("no OSM extract found (pass --pbf); skipping OSM-only extras")
    osm = load_osm(pbf, cov, 100) if pbf else OsmData()
    g = Grid.over(cov, 1)
    chm, chm_src = sources.chm(a.cache, g)
    ncs = optional(lambda: sources.ncs(a.cache, g.coarse(2)), "ecosystem map")
    eth = optional(lambda: sources.eth(a.cache, g.coarse(8)), "ETH canopy")
    ndvi = None if a.no_ndvi else optional(lambda: sources.ndvi(a.cache, g.coarse(8)), "Sentinel-2")
    dgs = {k: optional(lambda k=k: sources.load_dgs(k, a.cache, cov), k) or [] for k in sources.DGS}
    srcs = ["openstreetmap", "data.gov.sg", chm_src] + [n for n, v in (("natural-capital-singapore", ncs), ("eth-gchm-2020", eth), ("sentinel-2", ndvi)) if v is not None] + ["greenery-palette"]
    log("sources loaded")
    st = find_streets(a.streets, a.base)
    if st:
        srcs.append("lta-streets")
    site = Site(a.base, cov, osm, st)
    log("masks built")
    can = C.Canopy(site, chm, ncs if ncs is not None else np.zeros(g.coarse(2).shape, np.uint8), eth, ndvi)
    log(f"canopy {can.stats}")
    green = Green(site, can, dgs)
    log(f"green {len(green.items)}")
    V = verges.sample_verges(site, rank)
    V["keep"] = verges.median_owner(V)
    ctx, obs, pick = T.Context(site, can, green, V), T.Obs(can), Picker(cov)
    routes = [LineString(r["points"]) for r in green.routes if r["kind"] == "nature-way"]
    log(f"verge stations {len(V['x'])}")

    land_km2 = site.m_land.sum() / 1e6
    budget = a.max_trees or int(2300 * land_km2)
    scale = a.spacing
    for _ in range(6):
        sp_ = T.Spacer()
        fixed = T.fix_v0(site, ctx, obs, pick, dgs, sp_)
        street, usable = T.street_trees(site, can, ctx, obs, pick, V, sp_, scale, routes)
        limit = max(budget - len(fixed) - len(street), 1000)
        try:
            ground = T.ground_trees(site, can, ctx, obs, pick, sp_, scale, limit)
            break
        except OverflowError as err:
            scale *= max(1.03, (err.args[0] / limit) ** 0.5 * 1.01)
            log(f"over budget, spacing scale {scale:.2f}")
    else:
        ground = T.ground_trees(site, can, ctx, obs, pick, sp_, scale, 1 << 60)
    allt, seen = [], set()
    for t in fixed + street + ground:
        while t["id"] in seen:
            t["id"] += "b"
        seen.add(t["id"])
        allt.append(t)
    allt, refined = refine(site, pick, allt)
    log(f"refined {refined}")
    allt.sort(key=lambda t: (int(t["x"] // 256), int(t["z"] // 256)))
    log(f"trees {len(allt)}")
    planting = build_planting(site, can, green, ctx, V, usable, obs, routes)
    log(f"planting {len(planting)}")

    log(f"dropped {green.prune()} bare areas")
    bands, cover, height = C.raster_bands(can, allt, eth)
    g4 = g.coarse(C.CELL)
    land4 = blocks(site.m_land, 4).mean((1, 3)) > 0.5
    n = g4.w * g4.h
    meta = []
    for i, (name, arr, sc, unit, desc) in enumerate(bands):
        meta.append({"name": name, "offset": i * n, "length": n, "scale": sc, "bias": -1 if name == "ndvi" else 0, "unit": unit, "description": desc})
    with open(os.path.join(a.out, "canopy.bin"), "wb") as f:
        for b in bands:
            f.write(np.ascontiguousarray(b[1], dtype=np.uint8).tobytes())
    k = 64
    items = []
    for r in range(0, g4.h, k):
        for c in range(0, g4.w, k):
            cv, lf = cover[r:r + k, c:c + k], land4[r:r + k, c:c + k]
            if lf.mean() < 0.05:
                continue
            x, z = g4.x0 + c * 4, g4.z0 + r * 4
            wt = cv.sum()
            items.append({"id": f"{int(x // 256)}_{int(z // 256)}", "minX": x, "minZ": z, "canopyCover": round(float(cv[lf].mean()), 3),
                          "canopyHeight": round(float((height[r:r + k, c:c + k] * cv).sum() / wt), 1) if wt else 0.0})
    final = float(cover[land4].mean()) if land4.any() else 0.0
    stats = {**can.stats, "cover": round(final, 4), "landKm2": round(float(land_km2), 2),
             "meanHeight": round(float((height * cover).sum() / max(cover.sum(), 1)), 1)}
    save = lambda name, body: write_json(os.path.join(a.out, f"{name}.json"), envelope(name, body, cov, "v1", sources=srcs))
    save("canopy", {"raster": {"file": "canopy.bin", "encoding": "uint8", "layout": "planar", "cellSize": 4, "width": g4.w, "height": g4.h,
                               "originX": g4.x0, "originZ": g4.z0, "bands": meta, "minCanopyHeight": C.MIN_H,
                               "ecosystemClasses": ECOSYSTEM}, "stats": stats, "items": items})
    save("green", {"items": green.items, "zones": green.zones, "routes": green.routes})
    used = sorted({t["species"] for t in allt if t["species"] in SP})
    save("trees", {"kinds": KINDS, "contexts": T.CONTEXTS,
                   "species": {s: {"commonName": SP[s]["common"], "kind": SP[s]["kind"]} for s in used}, "items": allt})
    save("planting", {"palettes": {k: {"title": v["title"], "plants": [{"species": p, "height": h} for p, h in v["plants"]]} for k, v in PAL["palettes"].items()},
                      "items": planting})
    for f in ("SCHEMA.md", "ATTRIBUTION.md"):
        if (HERE / f).exists():
            shutil.copy(HERE / f, a.out)
    summ = {"green": dict(Counter(i["source"] for i in green.items)), "greenKind": dict(Counter(i["kind"] for i in green.items)),
            "trees": len(allt), **{f: dict(Counter(t[f] for t in allt).most_common()) for f in ("source", "kind", "context")},
            "planting": dict(Counter(i["kind"] for i in planting)), "canopy": stats}
    print(summ)
    log("done")


def main():
    ap = argparse.ArgumentParser(prog="geopipe.greenery", description=__doc__)
    ap.add_argument("--area", default="core")
    ap.add_argument("--base", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--cache", default=os.path.join(DEFAULT_WORK, "greenery"))
    ap.add_argument("--pbf", help="OSM extract covering the area")
    ap.add_argument("--max-trees", type=int, help="tree budget (default 2300 per km2 of land)")
    ap.add_argument("--spacing", type=float, default=1.0, help="initial spacing multiplier")
    ap.add_argument("--streets", help="geopipe.streets output with kerbs and paths; auto-detected beside --base")
    ap.add_argument("--no-ndvi", action="store_true")
    run(ap.parse_args())


if __name__ == "__main__":
    main()
