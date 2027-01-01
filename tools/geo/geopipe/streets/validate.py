"""Cross-check built layers against independent evidence.

python -m geopipe.streets.validate BASE OUT PBF report.json
"""
import sys
from collections import Counter

import numpy as np
import shapely
from shapely.geometry import LineString, Point

from ..common import read_json, unshape, write_json
from ..frame import Area
from ..osm import load_osm
from .network import Net, dir_diff, heading_of
from .render import load


def q(v):
    v = np.asarray(v, float)
    return {"n": len(v), "median": round(float(np.median(v)), 2), "p25": round(float(np.percentile(v, 25)), 2),
            "p75": round(float(np.percentile(v, 75)), 2)} if len(v) else {"n": 0}


def main(base, out, pbf, dest):
    d = load(base, out)
    tr = read_json(f"{out}/traffic.json")
    c = d["kerbs"]["coverage"]
    cov = Area(c["name"], c["minX"], c["minZ"], c["maxX"], c["maxZ"])
    osm = load_osm(pbf, cov, pad=50)
    net = Net(d["roads"]["edges"], d["roads"]["nodes"])
    ext = {r["edge"]: r for r in d["road-extras"]["items"]}
    rep = {}

    rep["widthPerLane"] = q([r["measuredWidth"] / e["lanes"] for e in net.edges
                             for r in [ext.get(e["id"])] if r and r["measuredWidth"] and not e["lanesEstimated"] and e["lanes"] >= 2])
    rep["widthVsTagged"] = q([ext[e["id"]]["measuredWidth"] - e["width"] for e in net.edges
                              if e["widthSource"] == "measured" and ext.get(e["id"], {}).get("measuredWidth")])

    M = [m for m in d["markings"]["items"] if m["kind"] == "arrow" and m["edge"]]
    hits = tot = 0
    for m in M:
        i = net.index[m["edge"]]
        e = net.edges[i]
        s = net.project(i, m["x"], m["z"])[0]
        tl = e.get("turnLanes") if (e["oneway"] or dir_diff(m["heading"], heading_of(*net.tangent(i, s))) < 1.5) else e.get("turnLanesBackward")
        if not tl:
            continue
        want = set(m["subtype"].split("_")) & {"left", "right", "straight"}
        if not want:
            continue
        have = tl.replace("through", "straight").replace(";", "|").split("|")
        have = {"right" if "right" in t else "left" if "left" in t else t for t in have}
        tot += 1; hits += want <= have
    rep["arrowTurnsInOsmTurnLanes"] = {"n": tot, "share": round(hits / max(tot, 1), 3)}

    X = [LineString(x["points"]) for x in d["crossings"]["items"] if x["source"] == "lta"]
    XS = [x["subtype"] for x in d["crossings"]["items"] if x["source"] == "lta"]
    xt = shapely.STRtree(X)
    conf = Counter()
    for x, z, t in osm.nodes.values():
        if t.get("highway") != "crossing" or not cov.contains(x, z):
            continue
        k = "signalised" if t.get("crossing") == "traffic_signals" else "zebra" if (t.get("crossing") == "zebra" or t.get("crossing_ref") == "zebra" or t.get("crossing:markings", "").startswith("zebra")) else None
        if not k:
            continue
        js = xt.query(Point(x, z), predicate="dwithin", distance=5)
        if not len(js):
            conf[(k, "none")] += 1
            continue
        j = min(js.tolist(), key=lambda j: X[j].distance(Point(x, z)))
        conf[(k, XS[j])] += 1
    rep["osmCrossingToLta"] = {f"{a}->{b}": n for (a, b), n in sorted(conf.items())}

    S = [s for s in d["structures"]["items"] if s["kind"] == "gantry" and s["subtype"] == "erp" and s["source"] == "lta"]
    gt = shapely.STRtree([LineString(s["points"]) for s in S])
    g = [(x, z) for x, z, t in osm.nodes.values() if t.get("highway") == "toll_gantry" and cov.contains(x, z)]
    rep["osmGantriesWithLtaWithin25m"] = {"n": len(g), "hit": sum(len(gt.query(Point(p), predicate="dwithin", distance=25)) > 0 for p in g)}

    F = d["furniture"]["items"]
    st = shapely.STRtree([Point(f["x"], f["z"]) for f in F if f["kind"] == "signal"])
    sig = [s for s in d["roads"]["signals"] if s["kind"] == "vehicle" and cov.grow(-50).contains(s["x"], s["z"])]
    rep["osmSignalsWithLtaWithin30m"] = {"n": len(sig), "hit": sum(len(st.query(Point(s["x"], s["z"]), predicate="dwithin", distance=30)) > 0 for s in sig)}
    ob = [unshape(s).buffer(5) for s in d["structures"]["items"] if s["source"] == "lta" and s["kind"] == "overhead_bridge"]
    fw = shapely.STRtree([LineString(w["points"]) for w in d["walks"]["edges"] if w["bridge"]])
    rep["ltaFootbridgesWithOsmBridge"] = {"n": len(ob), "hit": sum(len(fw.query(p, predicate="intersects")) > 0 for p in ob)}

    lm = [e for e in net.edges if e["length"] >= 40]
    tab = Counter((("osm" if e["busLanes"] else "-") + "/" + ("lta" if ext.get(e["id"], {}).get("busLane", {}).get("source") == "lta" else "-")) for e in lm)
    rep["busLanesEdges40m"] = dict(tab)

    pairs = [(f["flow"], net.edges[net.index[f["edge"]]]) for f in tr["items"] if "flow" in f]
    rep["flowPerLaneByMethod"] = {m: q([f["vehiclesPerHour"] / max(1, e["lanes"]) for f, e in pairs if f["method"] == m]) for m in sorted({f["method"] for f, _ in pairs})}
    # mid-block survey peak against the flow assigned to the edge
    sites = {s["id"]: s for s in tr["countSites"]}
    cmp = []
    for s in sites.values():
        if s["kind"] == "midblock" and s["edge"] and s["movements"] == 1:
            am = [v for h, v in s["hourly"].items() if h in ("07", "08")]
            f = ext.get(s["edge"], {}).get("trafficFlow")
            if am and f and f["method"] == "api":
                cmp.append({"site": s["location"], "survey": round(float(np.mean(am))), "api": f["vehiclesPerHour"]})
    if cmp:
        rep["surveyVsApi0730to0900"] = cmp
    write_json(dest, rep)


if __name__ == "__main__":
    main(*sys.argv[1:5])
