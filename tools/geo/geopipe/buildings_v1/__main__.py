"""python -m geopipe.buildings_v1 --area core --base DIR --out DIR --cache DIR"""
import argparse, collections, copy, json, os, shutil
from pathlib import Path

import numpy as np
from shapely.strtree import STRtree

from ..build import build_base, envelope
from ..buildings import address
from ..cli import DEFAULT_WORK
from ..common import pt, polys, r2, read_json, shape, unshape, write_json
from ..frame import Area, parse_area, tile_id, to_xz
from ..osm import load_osm
from . import estimate, hdb, heights, hidden, typology
from .context import CURATED, attach_overture, gather, overture_rows, title
from .fronts import Streets
from .geo import gov_features, valid

HERE = Path(__file__).parent
SOURCES = ["openstreetmap", "hdb-data.gov.sg", "ura-masterplan-2025", "nea-data.gov.sg", "jtc-data.gov.sg",
           "wikipedia", "wikidata", "overture-maps", "gem-15"]


def find_osm(args, cov):
    if args.osm:
        return args.osm
    cands = [Path(args.cache) / f"{cov.name}.osm.pbf", Path(DEFAULT_WORK) / "raw" / f"{cov.name}.osm.pbf"]
    cands += sorted(Path(args.cache).glob("*.osm.pbf")) + sorted((Path(args.cache).parent / "osm").glob("*.osm.pbf"), key=lambda p: -p.stat().st_size)
    for c in cands:
        if c.exists():
            return str(c)
    raise SystemExit("no OSM extract found; pass --osm or put <area>.osm.pbf in --cache")


def load_base(args, area, cov, pbf):
    man_p = Path(args.base) / "manifest.json" if args.base else None
    if man_p and man_p.exists():
        c = read_json(man_p)["coverage"]
        bc = Area(c["name"], c["minX"], c["minZ"], c["maxX"], c["maxZ"])
        if bc.min_x <= cov.min_x and bc.min_z <= cov.min_z and bc.max_x >= cov.max_x and bc.max_z >= cov.max_z:
            if c["name"] == area.name or bc.bounds == cov.bounds:
                return args.base, bc, False
            return args.base, cov, True
    gen = Path(args.cache) / "base" / cov.name
    if not (gen / "manifest.json").exists():
        print(f"base lacks coverage for {cov.name}; building v0 layers in {gen}")
        build_base(pbf, area, str(gen))
    return str(gen), cov, False


def overture_additions(buildings, rows, cache, cov):
    """Non-OSM Overture footprints confirmed by an HDB footprint that no base building covers."""
    if not buildings:
        return []
    G = [valid(unshape(b)) for b in buildings]
    tree = STRtree(G)
    extra = [(g, r) for g, r in rows if r["sources"][0]["dataset"] != "OpenStreetMap" and g.area > 60]
    if not extra:
        return []
    etree = STRtree([g for g, _ in extra])
    out, seen = [], set()
    for hg, p in gov_features(cache, "hdb_footprints", cov, 0):
        if sum(G[i].intersection(hg).area for i in tree.query(hg)) > 0.15 * hg.area:
            continue
        for k in etree.query(hg, predicate="intersects"):
            g, r = extra[k]
            a = g.intersection(hg).area
            if r["id"] in seen or a < 0.6 * hg.area or a < 0.5 * g.area:
                continue
            if sum(G[i].intersection(g).area for i in tree.query(g)) > 0.1 * g.area:
                continue
            ps = sorted(polys(g, 20), key=lambda q: -q.area)
            if not ps or not cov.contains(ps[0].representative_point().x, ps[0].representative_point().y):
                continue
            seen.add(r["id"])
            q, c = ps[0], ps[0].centroid
            bid, sh = f"ov-{r['id']}", shape(q)
            out.append({"id": bid, **sh, "centroid": pt((c.x, c.y)), "tile": tile_id(c.x, c.y), "areaM2": r2(q.area),
                        "height": 12.0, "minHeight": 0.0, "heightSource": "estimated", "heightEstimated": True, "levels": None,
                        "name": None, "names": {}, "type": "yes", "use": None, "landuse": None, "site": None,
                        "underConstruction": False, "address": None, "year": None, "layer": 0, "appearance": {}, "wikidata": None,
                        "parts": [{"id": bid, **copy.deepcopy(sh), "minHeight": 0.0, "height": 12.0, "heightSource": "estimated",
                                   "levels": None, "minLevel": None, "name": None, "roof": None, "appearance": {}, "synthetic": True}],
                        "source": f"overture:{r['sources'][0]['dataset']}"})
    return out


def emit(r, S, streets, i):
    b = r.b
    v0 = r.v0
    heights.fit_parts(r)
    top = max(b["parts"], key=lambda p: p["height"])
    b["height"] = top["height"]
    b["minHeight"] = min(p["minHeight"] for p in b["parts"])
    top["heightSource"] = r.src
    b["heightSource"] = r.src
    b["heightEstimated"] = r.src == "estimated"
    b["underConstruction"] = bool(r.construction)
    if r.hdb and r.storeys and r.src == "hdb" or r.pub and r.storeys or r.src in ("published", "overture") and r.storeys:
        b["levels"] = float(r.storeys)
    row = (r.hdb or {}).get("row")
    if row and (b["address"] is None or not b["address"].get("houseNumber")):
        b["address"] = address({"addr:housenumber": r.hdb["block"], "addr:street": hdb.long_street(r.hdb["street"]).title(),
                                "addr:postcode": r.hdb["postcode"]})
    if r.year:
        b["year"] = r.year
    elif r.year_src is None and r.year_bulk:
        b["year"] = None
    b.setdefault("source", "openstreetmap")
    b["heightRef"] = r.ref or ""
    b["heightConfidence"] = r.conf
    if abs(v0 - b["height"]) > 0.005 and not b["id"].startswith("ov-"):
        b["heightV0"] = v0

    heritage = r.cons_name is not None or bool(r.monument)
    st = r.storeys
    if not st and r.typo not in ("canopy", "station") and not r.keep_parts:
        st = S.count(b["height"], r.typo if r.typo in heights.STOREY and r.uc in ("modern-midrise", "office", "condo") and r.typo != "modern-midrise" else r.uc)
        b["storeysEstimated"] = True
    edges = streets.front(i, b["footprint"], (b["address"] or {}).get("street"), single=r.typo in ("shophouse", "landed"))
    ca = r.cons_name or r.cons_area
    attrs = {
        "typology": r.typo, "typologyConfidence": r.tconf, "typologyReason": r.twhy,
        "storeys": st, "hdbBlock": r.hdb["block"] if r.hdb else None, "hdb": hdb.summary(row) if row else None,
        "conserved": heritage, "conservationArea": title(ca) if ca else None,
        "nationalMonument": title(r.monument) if r.monument else None,
        "zoning": r.zone, "plotRatio": r.gpr, "zoningCode": r.gpr_code if r.gpr is None else None,
        "heightLimit": r.ctl_storeys and f"{r.ctl_storeys} storeys" or (r.ctl_m and f"{r.ctl_m + 4:g} m SHD") or None,
        "era": typology.era(r, r.osm_year if r.year is None and r.year_bulk and r.osm_year < 1880 else None), "yearSource": r.year_src if r.year else None,
        "district": r.subzone,
        "frontEdges": edges, "fiveFootWay": r.typo == "shophouse" and bool(edges),
    }
    if r.construction:
        k = r.construction
        attrs["construction"] = {"progress": k["progress"], "plannedHeight": k["planned"], "plannedStoreys": k["storeys"], "expectedYear": k["expect"]}
        if st and k["progress"] < 1:
            attrs["storeys"] = max(1, round(st * k["progress"]) if k["progress"] else round(b["height"] / 3.4))
            b["storeysEstimated"] = True
    attrs = {"typology": attrs.pop("typology"), "kit": r.kit, **attrs}
    b.update({k: v for k, v in attrs.items() if v is not None})
    if r.hidden:
        b["hidden"], b["hiddenReason"] = True, r.hidden
    pc = typology.part_classes(r)
    for p in b["parts"]:
        if p["id"] in pc:
            p["typology"], p["kit"] = pc[p["id"]]


def run(args):
    area = parse_area(args.area)
    cov = area.grow(200).snap()
    pbf = find_osm(args, cov)
    base, cov, subset = load_base(args, area, cov, pbf)
    B = read_json(os.path.join(base, "buildings.json"))["items"]
    if subset:
        B = [b for b in B if cov.contains(*b["centroid"])]
    layer = lambda n, k: read_json(os.path.join(base, f"{n}.json"))[k] if os.path.exists(os.path.join(base, f"{n}.json")) else []
    d = load_osm(pbf, cov)
    try:
        rows = overture_rows(args.cache, cov)
    except Exception as e:
        print("overture unavailable:", e)
        rows = []
    added = overture_additions(B, rows, args.cache, cov)
    B = B + added
    recs, unmatched = gather(B, d, args.cache, cov)
    report = {"area": cov.name, "buildings": len(recs), "addedFromOverture": len(added)}
    if recs:
        attach_overture(recs, rows)
        for r in recs:
            if r.cur.get("name"):
                r.b["name"] = r.cur["name"]
            if r.cur.get("type"):
                r.b["type"] = r.cur["type"]
            r.uc = heights.use_class(r)
        S = heights.Storeys()
        heights.resolve(recs, S)
        hidden.flag(recs)
        for r in recs:
            if r.hidden:
                heights.set_h(r, r.b["height"], r.b["heightSource"], "hidden footprint; v0 height kept", 0.1)
        for r in recs:
            r.construction = heights.construction(r, S, CURATED["asOf"])
            if r.construction and r.h is None:
                r.h = 3.0
            heights.apply_construction(r)
        report["estimator"] = estimate.fit_predict(recs, not args.no_eval, args.save_fallback)
        streets = Streets(layer("roads", "edges"), layer("walks", "edges"), [r.g for r in recs])
        for i, r in enumerate(recs):
            r.typo, r.tconf, r.twhy = typology.classify(r, r.h)
            typology.check(r.typo)
            r.kit = r.cur.get("kit") or typology.kit_for(r, r.typo, r.h)
            assert r.kit in typology.KITS
            emit(r, S, streets, i)
        report.update(stats(recs, unmatched, cov))
    B.sort(key=lambda b: b["id"])
    os.makedirs(args.out, exist_ok=True)
    write_json(os.path.join(args.out, "buildings.json"), envelope("buildings", B, cov, "v1", sources=SOURCES))
    with open(os.path.join(args.out, "stats.json"), "w") as f:
        json.dump(report, f, indent=1, ensure_ascii=False)
    for n in ("SCHEMA.md", "ATTRIBUTION.md"):
        if (HERE / n).exists():
            shutil.copy(HERE / n, os.path.join(args.out, n))
    print(json.dumps({k: v for k, v in report.items() if k != "towers"}, indent=1, ensure_ascii=False))


def stats(recs, unmatched, cov):
    B = [r.b for r in recs]
    cnt = lambda f: sum(1 for b in B if f(b))
    towers = [{"tower": t["name"], "id": r.id, "published": t["height"], "v0": r.b.get("heightV0", r.b["height"]), "v1": r.b["height"], "keptBelowDeck": r.ref.startswith("OSM tower below")}
              for r in recs for t in r.pub[:1]]
    return {
        "heightSource": dict(collections.Counter(b["heightSource"] for b in B).most_common()),
        "heightsChanged": cnt(lambda b: "heightV0" in b),
        "typology": typology.counts(recs),
        "kit": dict(collections.Counter(b["kit"] for b in B).most_common()),
        "partsWithOwnKit": sum(1 for b in B for p in b["parts"] if "kit" in p),
        "hidden": cnt(lambda b: b.get("hidden")),
        "meanTypologyConfidence": round(float(np.mean([b["typologyConfidence"] for b in B])), 2),
        "coverage": {k: cnt(lambda b, k=k: b.get(k) not in (None, [], False)) for k in
                     ("storeys", "hdbBlock", "conserved", "conservationArea", "nationalMonument", "zoning", "plotRatio", "era",
                      "year", "frontEdges", "fiveFootWay", "underConstruction", "heightLimit")},
        "publishedTowers": len(towers),
        "towersWithin5mV0": sum(abs(t["v0"] - t["published"]) <= 5 for t in towers),
        "towersWithin5mV1": sum(abs(t["v1"] - t["published"]) <= 5 for t in towers),
        "towersKeptBelowDeck": sum(t["keptBelowDeck"] for t in towers),
        "unmatchedTowers": [t["name"] for t in unmatched if cov.contains(*to_xz(t["lon"], t["lat"]))],
        "towers": towers,
    }


def main():
    ap = argparse.ArgumentParser(prog="geopipe.buildings_v1")
    ap.add_argument("--area", default="core")
    ap.add_argument("--base", default="")
    ap.add_argument("--out", required=True)
    ap.add_argument("--cache", default=str(Path(DEFAULT_WORK) / "buildings_v1"))
    ap.add_argument("--osm")
    ap.add_argument("--no-eval", action="store_true")
    ap.add_argument("--save-fallback", action="store_true", help="store a training sample in the package for small areas")
    run(ap.parse_args())


if __name__ == "__main__":
    main()
