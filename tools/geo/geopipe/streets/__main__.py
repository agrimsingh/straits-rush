"""python -m geopipe.streets --area core --base <dir> --out <dir> --cache <dir>"""
import argparse, os, shutil, tempfile, time, warnings
from collections import Counter
from pathlib import Path

import shapely
from shapely import affinity
from shapely.geometry import box

from ..build import envelope
from ..common import inum, lines, r2, read_json, shape, write_json
from ..frame import Area, parse_area, to_xz
from ..osm import load_osm
from . import align, codes as C, extras, traffic
from .layers import Builder, yn
from .network import Net, mid
from .sources import LTA_LAYERS, find_pbf, read_dgs, read_lta, stable_key, unpack_cache

HERE = Path(__file__).resolve().parent
RELEASE = "v1"


def coverage(area, base):
    cov = area.grow(200).snap()
    m = os.path.join(base, "manifest.json")
    if os.path.exists(m):
        c = read_json(m)["coverage"]
        if c.get("name") == area.name:
            return Area(c["name"], c["minX"], c["minZ"], c["maxX"], c["maxZ"])
    return cov


def refine_levels(net, lta):
    """OSM bridge edges inside an LTA flyover outline are elevated; other bridges count as grade."""
    fly = [g for _, g, a in lta["VehicleBridge_FlyOver_Underpass"] if a.get("TYP_CD") == "FL"]
    if not fly:
        return
    marks = [g for _, g, a in lta["LaneMarking"] if C.LEVELS.get(a.get("LVL_NUM"), 0) > 0 ]
    mt = shapely.STRtree(marks)
    ft = shapely.STRtree(fly)
    union = {}
    for i, e in enumerate(net.edges):
        if not e["bridge"]:
            continue
        g = net.geoms[i]
        ov = 0.0
        for j in ft.query(g, predicate="intersects").tolist():
            ov += g.intersection(union.setdefault(j, fly[j].buffer(3))).length
        if ov > 0.5 * g.length:
            net.level[i] = max(1, min(2, e["layer"] or 1))
        else:
            near = [marks[j] for j in mt.query(g, predicate="dwithin", distance=6)]
            net.level[i] = 1 if near and e["layer"] >= 1 and net.level[i] > 0 else 0


def load_racks(cache, cov, api):
    rows = api.latest("BicycleParking")
    res, seen = [], set()
    for r in rows:
        x, z = to_xz(float(r["Longitude"]), float(r["Latitude"]))
        k = stable_key(shapely.Point(x, z))
        if k in seen or not cov.contains(x, z):
            continue
        seen.add(k)
        t = (r.get("Type") or r.get("RackType") or "rack").lower().replace(" ", "_")
        res.append((k, x, z, {"type": t, "source": "lta-api", "capacity": r.get("RackCount") or None, "covered": yn(r.get("ShelterIndicator"))}))
    if res:
        return res
    return [(k, x, z, {"type": f"{p['TYP_CD'].lower()}_tier_rack" if p.get("TYP_CD") in ("Single", "Double") else "rack",
                       "source": "data.gov.sg", "capacity": inum(str(p.get("RACK_CNT") or ""), None) or None,
                       "covered": yn(p.get("SHLTR_IND"))})
            for k, x, z, p in read_dgs(cache, "bicycle_rack", cov)]


def flat(recs):
    """One record per polyline."""
    out = []
    for k, g, a in recs:
        if g.geom_type == "LineString":
            out.append((k, g, a))
            continue
        parts = lines(shapely.line_merge(g)) if g.geom_type == "MultiLineString" else lines(g)
        out += [(k if n == 0 else f"{k}.{n}", p, a) for n, p in enumerate(parts)]
    return out


DEST = ("destination", "junction:ref", "exit_to")


def destination_tags(e, osm):
    """Raw OSM direction-sign tags of the way, overridden by those on the edge's end node."""
    pick = lambda t: {k: v for k, v in t.items() if k.split(":")[0] in ("destination", "exit_to") or k in DEST}
    wid, node = e["way"][1:], lambda n: osm.nodes.get(int(n[1:]), (0, 0, {}))[2] if n[1:].isdigit() else {}
    w = osm.ways.get(int(wid)) if wid.isdigit() else None
    wt = w.tags if w else {}
    rev = wt.get("oneway") == "-1"
    tags = {}
    for k, v in pick(wt).items():
        if rev and wt.get("oneway"):
            k = k.replace(":forward", ":@").replace(":backward", ":forward").replace(":@", ":backward")
        tags[k] = v
    end = node(e["to"])
    tags.update(pick(end))
    out = {"destinationTags": dict(sorted(tags.items()))} if tags else {}
    # OSM keeps the exit number in `ref` on the motorway_junction node where the exit leaves
    start = node(e["from"])
    jn = start if e["link"] and start.get("highway") == "motorway_junction" else end
    if jn.get("highway") == "motorway_junction" and (jn.get("ref") or jn.get("name")):
        out["junction"] = {k: jn[k] for k in ("ref", "name") if k in jn}
    return out


def prepare(cov, net, lta):
    kerbs = [g for _, g, _ in lta["KerbLine"]]
    caster = extras.KerbCaster(net, kerbs)
    P, T, E = extras.stations(net)
    L, R = caster.measure(P, T, E)
    return caster, P, T, E, L, R


def build(cov, base, out, cache, pbf, lta_api=None, allow_shift=True):
    t0 = time.time()
    log = lambda m: print(f"[{time.time() - t0:6.1f}s] {m}", flush=True)
    roads = read_json(os.path.join(base, "roads.json"))
    walks = read_json(os.path.join(base, "walks.json"))["edges"]
    net = Net(roads["edges"], roads["nodes"])
    pad = cov.grow(100)
    lta = {k: read_lta(cache, k, pad) for k in LTA_LAYERS}
    for k in ("KerbLine", "LaneMarking", "RoadSectionLine", "RoadCrossing", "CyclingPath"):
        lta[k] = flat(lta[k])
    log("LTA layers read: " + ", ".join(f"{k}={len(v)}" for k, v in lta.items()))
    refine_levels(net, lta)
    osm = load_osm(pbf, cov, pad=100)
    log("OSM read")

    caster, P, T, E, L, R = prepare(cov, net, lta)
    shift = align.measure(net, osm, lta, P, T, E, L, R, walks)
    api = traffic.ApiCache(cache, lta_api)
    racks = load_racks(cache, pad, api)
    if shift["applied"] and allow_shift:
        dx, dz = shift["applied"]
        lta = {k: [(i, affinity.translate(g, dx, dz), a) for i, g, a in v] for k, v in lta.items()}
        racks = [(k, x + dx, z + dz, p) for k, x, z, p in racks]
        caster, P, T, E, L, R = prepare(cov, net, lta)
    elif shift["applied"]:
        shift["skipped"], shift["applied"] = shift["applied"], None
    log(f"alignment {shift}")

    codes, cats = extras.match_sections(net, lta["RoadSectionLine"])
    by_code = {}
    for c, k in zip(codes, cats):
        if c and k:
            by_code.setdefault(c, Counter())[k] += 1
    before = sum(c is not None for c in codes)
    sample = [(g, a["RD_CD"], C.LEVELS.get(a.get("LVL_NUM"), 0)) for g, a in
              ((g, a) for _, g, a in lta["LaneMarking"][::3]) if a.get("RD_CD") and g.length > 15]
    extras.fallback_codes(net, codes, sample)
    cats = [k or (by_code[c].most_common(1)[0][0] if c in by_code else None) for c, k in zip(codes, cats)]

    b = Builder(cov, net, walks, lta, osm)
    b.codes = codes
    b.infer_levels()
    widths = extras.measure_widths(net, L, R, E)   # crossing spans keep the unfiltered widths so ids stay stable
    rejected = set()
    widths_out = extras.measure_widths(net, L, R, E, rejected)
    b.widths, b.caster = widths_out, caster
    for i, (l, r, _) in widths_out.items():
        e = net.edges[i]
        f, bk = e.get("lanesForward") or 0, e.get("lanesBackward") or 0
        share = f / (f + bk) if f and bk and not e["oneway"] else 0.5   # lanes in the edge's direction lie on the left
        net.shift[i] = l - share * (l + r)
    os.makedirs(out, exist_ok=True)
    counts = {}

    def emit(name, body, sources):
        items = body["items"] if isinstance(body, dict) else body
        ids = [it["id"] for it in items]
        assert len(ids) == len(set(ids)), f"duplicate ids in {name}"
        items.sort(key=lambda it: it["id"])
        write_json(os.path.join(out, f"{name}.json"), envelope(name, body, cov, RELEASE, sources=sources))
        if items and "kind" in items[0]:
            counts[name] = dict(sorted(Counter(it["kind"] for it in items).items()))
        log(f"{name}: {len(items)} items, {os.path.getsize(os.path.join(out, name + '.json')) / 1e6:.1f} MB")

    SRC = {"lta": "lta-datamall", "osm": "openstreetmap", "data.gov.sg": "data.gov.sg", "lta-api": "lta-datamall-api"}
    used = lambda items: sorted({SRC[i["source"]] for i in items} | {"openstreetmap"})

    k = b.kerbs(); emit("kerbs", k, used(k))
    m, styles = b.markings(); emit("markings", {"styles": styles, "items": m}, used(m))
    c = b.crossings(caster, widths); emit("crossings", c, used(c))
    signs = {}
    f = b.furniture(racks, signs, api.bus_stops())
    stands = api.taxi_stands()
    taken_ids = {it["id"] for it in c}
    for it in f:
        if it["id"] in taken_ids:   # one OSM node tagged as both crossing and traffic calming
            it["id"] += "-" + it["kind"]
        r = stands.pop(it.get("ref"), None) if it["kind"] == "taxi_stand" else None
        if r:
            if r.get("Name"): it["name"] = r["Name"]
            if yn(r.get("Bfa")) is not None: it["barrierFree"] = yn(r["Bfa"])
    loose = [it for it in f if it["kind"] == "taxi_stand" and "barrierFree" not in it]
    for code, r in sorted(stands.items()):
        x, z = to_xz(r["Longitude"], r["Latitude"])
        if cov.contains(x, z) and not any(abs(it["x"] - x) < 25 and abs(it["z"] - z) < 25 for it in loose):
            f.append(b.point(f"txa-{code}", "taxi_stand", (r.get("Type") or "stand").lower(), x, z, 0, b.match(x, z, 0, r=50, service_penalty=0),
                             source="lta-api", ref=code, name=r.get("Name"), barrierFree=yn(r.get("Bfa"))))
    emit("furniture", {"signs": dict(sorted(signs.items())), "items": f}, used(f))
    s = b.structures(); emit("structures", s, used(s))
    p = b.paths(); emit("paths", p, used(p))

    # road extras
    bus = extras.bus_lanes(net, lta["LaneMarking"], [C.LEVELS.get(a.get("LVL_NUM"), 0) for _, _, a in lta["LaneMarking"]])
    sites, flow, priors = traffic.assign_counts(net, traffic.load_counts(cache), cov)
    api_flow = traffic.assign_traffic_flow(net, api.latest("TrafficFlow"), cov)
    flow.update(api_flow)
    traffic.priors_from(net, flow, priors)
    traffic.spread_flow(net, flow)
    per_lane = traffic.estimate_rest(net, flow, priors)

    zones, zone_of = [], {}
    region = box(*cov.bounds)
    for prefix, kind in (("SchoolZone", "school"), ("SilverZone", "silver")):
        for zid, g, a in b.clip_polys(prefix, kind[:2] + "z", 10):
            zones.append({"id": zid, "kind": kind, "name": a.get("SITENAME"), **shape(g.simplify(0.5) if not g.simplify(0.5).is_empty else g)})
            for i in net.tree.query(g, predicate="intersects").tolist():
                if not net.edges[i]["tunnel"] and net.edges[i]["class"] != "motorway" and net.geoms[i].intersection(g).length > 0.5 * net.length(i):
                    zone_of[i] = kind
    items = []
    for i, e in enumerate(net.edges):
        mx, mz = mid(net.geoms[i])
        if not cov.contains(mx, mz) and not region.intersects(net.geoms[i]):
            continue
        w = widths_out.get(i)
        rec = {"id": e["id"], "edge": e["id"], "measuredWidth": r2(w[0] + w[1]) if w else None,
               "kerbLeft": r2(w[0]) if w else None, "kerbRight": r2(w[1]) if w else None,
               "ltaRoadCode": codes[i], "ltaCategory": cats[i]}
        if w:
            rec["kerbCoverage"] = round(w[2], 2)
            if extras.off_centre(rec["kerbLeft"], rec["kerbRight"]):
                rec["offCentre"] = True
        elif i in rejected:
            rec["widthRejected"] = True
        if i in bus: rec["busLane"] = bus[i]
        if i in flow:
            t = flow[i]
            rec["trafficFlow"] = {kk: t[kk] for kk in ("vehiclesPerHour", "source", "method", "estimated", "site") if kk in t}
        if i in zone_of: rec["zone"] = zone_of[i]
        rec.update(destination_tags(e, osm))
        items.append(rec)
    srcs = ["lta-datamall", "openstreetmap"] + (["lta-datamall-api"] if api_flow else [])
    emit("road-extras", {"alignment": shift, "zones": zones, "items": items}, srcs)
    emit_extras = [it["edge"] for it in items]
    tbody, tsrc, tstats = traffic.build_layer(net, api, cov, flow, sites, per_lane, set(emit_extras))
    emit("traffic", tbody, tsrc)

    main = [it for it in items if net.edges[net.index[it["edge"]]]["class"] != "service"]
    share = lambda rows, key: round(sum(net.length(net.index[r["edge"]]) for r in rows if r.get(key)) /
                                    max(1.0, sum(net.length(net.index[r["edge"]]) for r in rows)), 3)
    dec = {k: {"known": v["known"], "unknown": v["unknown"], **({"unknownCodes": dict(b.unknown[k])} if k in b.unknown else {})}
           for k, v in sorted(b.decoded.items())}
    known, unk = sum(v["known"] for v in dec.values()), sum(v["unknown"] for v in dec.values())
    stats = {"coverage": cov.to_json(), "counts": counts, "decoding": {"known": known, "unknown": unk, "unknownShare": round(unk / max(1, known + unk), 5), "layers": dec},
             "alignment": shift,
             "roadExtras": {"edges": len(items), "measured": sum(1 for r in items if r["measuredWidth"]),
                            "widthRejected": sum(1 for r in items if r.get("widthRejected")),
                            "offCentre": sum(1 for r in items if r.get("offCentre")),
                            "measuredLengthShareMainRoads": share(main, "measuredWidth"), "measuredLengthShareAll": share(items, "measuredWidth"),
                            "codeLengthShareMainRoads": share(main, "ltaRoadCode"), "categoryLengthShareMainRoads": share(main, "ltaCategory"),
                            "codesFromSections": before, "busLaneEdges": len(bus),
                            "trafficMethods": dict(Counter(r["trafficFlow"]["method"] for r in items if "trafficFlow" in r))},
             "traffic": tstats}
    for fn in ("SCHEMA.md", "ATTRIBUTION.md"):
        if (HERE / fn).exists():
            shutil.copy(HERE / fn, os.path.join(out, fn))
    log("done")
    return stats


def main():
    ap = argparse.ArgumentParser(prog="geopipe.streets")
    ap.add_argument("--area", default="core"); ap.add_argument("--base", required=True)
    ap.add_argument("--out", required=True); ap.add_argument("--cache", required=True)
    ap.add_argument("--pbf", help="OSM extract (default: looked up in --cache)")
    ap.add_argument("--lta-api", help="cached LTA API responses (default: <cache>/lta-api or <cache>/../lta-api)")
    ap.add_argument("--stats", help="write build statistics here")
    ap.add_argument("--no-shift", action="store_true", help="never apply a measured LTA-to-OSM shift")
    a = ap.parse_args()
    warnings.filterwarnings("ignore", category=RuntimeWarning)
    warnings.filterwarnings("ignore", module="shapely")
    area = parse_area(a.area)
    cov = coverage(area, a.base)
    os.makedirs(a.cache, exist_ok=True)
    pbf = a.pbf or find_pbf(a.cache, area.name, cov)
    sibling = Path(a.cache).resolve().parent / "lta-api"
    lta_api = a.lta_api or (str(sibling) if sibling.is_dir() else None)
    with tempfile.TemporaryDirectory() as tmp:
        stats = build(cov, a.base, a.out, unpack_cache(a.cache, tmp), pbf, lta_api, not a.no_shift)
    if a.stats:
        write_json(a.stats, stats)


if __name__ == "__main__":
    main()
