"""python -m geopipe.transit.check --base DIR --out DIR: structural checks on built transit layers."""
import argparse, math, sys
from pathlib import Path

from shapely.geometry import Polygon

from ..common import read_json
from .util import Path2

LAYERS = {"mrt": ("lines", "stations"), "schedules": ("directions",), "buses": ("stops", "routes"),
          "ridership": ("stations", "busStops"), "boats": ("jetties", "routes")}


def shoelace(r):
    return sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(r, r[1:] + r[:1]))


def check(out, base):
    errs = []

    def need(ok, what):
        if not ok:
            errs.append(what)

    def ids(items, what):
        seen = set()
        for i in items:
            need(isinstance(i.get("id"), str) and i["id"] and i["id"] not in seen, f"{what}: bad or duplicate id {i.get('id')}")
            seen.add(i.get("id"))
        return seen

    def ring(d, what):
        r = d["footprint"]
        need(len(r) >= 3 and r[0] != r[-1] and shoelace(r) < 0 and all(shoelace(h) > 0 for h in d.get("holes", [])), f"{what}: ring winding")
        need(Polygon(r, d.get("holes") or []).is_valid, f"{what}: invalid polygon")

    def head(i, what):
        need(-3.1417 <= i["heading"] <= 3.1417, f"{what}: heading out of range")

    L = {n: read_json(Path(out) / f"{n}.json") for n in LAYERS}
    for n, keys in LAYERS.items():
        d = L[n]
        need(d.get("schema") == f"geo.{n}" and d.get("frame") == "world-xz" and d.get("sources"), f"{n}: envelope")
        for k in keys:
            ids(d[k], f"{n}.{k}")
    mrt, sch, bus, ride, boats = (L[n] for n in LAYERS)

    st = {s["id"]: s for s in mrt["stations"]}
    dirs = {d["id"]: d for l in mrt["lines"] for d in l["directions"]}
    lines = {l["id"] for l in mrt["lines"]}
    for l in mrt["lines"]:
        ids(l["patterns"], l["id"]); ids(l["directions"], l["id"])
        for d in l["directions"]:
            P = Path2(d["points"])
            ss = [s["s"] for s in d["stops"]]
            need(len(d["y"]) == len(d["points"]), f"{d['id']}: y length")
            need(abs(P.length - d["length"]) < 2, f"{d['id']}: length")
            need(all(b > a for a, b in zip(ss, ss[1:])) and ss[-1] <= P.length + 2, f"{d['id']}: stop order")
            for s in d["stops"]:
                need(math.dist(P.at(s["s"]), (st[s["station"]]["x"], st[s["station"]]["z"])) < 700, f"{d['id']}: {s['code']} far from its stop mark")
            if d["circular"]:
                need(math.dist(d["points"][0], d["points"][-1]) < 150, f"{d['id']}: loop open")
            for a, b in d["inAreaSpans"]:
                need(0 <= a <= b < len(d["points"]), f"{d['id']}: span")
                need(all(math.dist(p, q) < 400 for p, q in zip(d["points"][a + 1:b - 1], d["points"][a + 2:b - 1])), f"{d['id']}: gap in track")
    for s in st.values():
        for k in ("exits", "platforms", "transfers"):
            ids(s[k], f"{s['id']}.{k}")
        need(set(s["lines"]) <= lines and s["platforms"], f"{s['id']}: lines or platforms")
        if "footprint" in s:
            for g in [s, *s.get("moreFootprints", [])]:
                ring(g, s["id"])
        for e in s["exits"]:
            head(e, e["id"])
        decks = {}
        for p in s["platforms"]:
            ring(p, p["id"])
            need(abs(p["groundY"] - p["depth"] - p["depthY"]) < 0.03, f"{p['id']}: depth")
            need(decks.setdefault(p["deck"], (p["footprint"], p["depthY"])) == (p["footprint"], p["depthY"]), f"{p['id']}: shared deck")
            for f in p["faces"]:
                head(f, p["id"])
                need(f["direction"] in dirs and (f["next"] is None or f["next"] in st), f"{p['id']}: face refs")
        for t in s["transfers"]:
            need(t["station"] in st and t["from"] in lines and t["to"] in lines, f"{t['id']}: refs")

    for d in sch["directions"]:
        need(d["id"] in dirs and d["referenceStation"] in st, f"{d['id']}: schedule refs")
        for day in d["headways"].values():
            need(all(v is None or 80 <= v <= 3600 for v in day.values()), f"{d['id']}: implausible headway")
        for g in d["segments"]:
            need(g["runSeconds"] > 0 and g["distance"] / g["runSeconds"] * 3.6 < 100 and 0 <= g["dwellSeconds"] < 300, f"{d['id']}: implausible run {g['fromCode']}")

    edges = {e["id"]: e for e in read_json(Path(base) / "roads.json")["edges"]}
    stops = {s["id"]: s for s in bus["stops"]}
    for s in stops.values():
        head(s, s["id"])
        need(isinstance(s["services"], list), f"{s['id']}: services")
        need(s["edge"] is None or s["edge"] in edges, f"{s['id']}: edge")
    for r in bus["routes"]:
        need(len(r["points"]) > 1 and r["edges"], f"{r['id']}: empty path")
        need([c["stop"] for c in r["calls"]] == r["stops"], f"{r['id']}: calls")
        for day, fl in r["firstLast"].items():
            need(not fl or any(r["frequency"][day].values()), f"{r['id']}: no frequency on {day}")
        if not all(e in edges for e in r["edges"]):
            errs.append(f"{r['id']}: unknown edge")
            continue
        E = [edges[e] for e in r["edges"]]
        ends = {E[0]["to"]} if E[0]["oneway"] else {E[0]["to"], E[0]["from"]}
        for e in E[1:]:
            nxt = ({e["to"]} if e["from"] in ends else set()) | ({e["from"]} if not e["oneway"] and e["to"] in ends else set())
            if not nxt:
                errs.append(f"{r['id']}: illegal transition into {e['id']}")
                break
            ends = nxt
        for c in r["calls"]:
            need(c["stop"] in stops and r["service"] in stops[c["stop"]]["services"], f"{r['id']}: service missing at {c['stop']}")
            need(c["s"] is None or c["s"] <= r["length"] + 2, f"{r['id']}: call past end")

    for i, known in [*((x, st) for x in ride["stations"]), *((x, stops) for x in ride["busStops"])]:
        need(i["id"] in known, f"ridership {i['id']}: unknown")
        for day in ride["dayTypes"]:
            need(all(len(i[day][k]) == 24 for k in ("tapIn", "tapOut", "crowd")) and all(0 <= v <= 1 for v in i[day]["crowd"]), f"{i['id']}: hours")

    jet = {j["id"] for j in boats["jetties"]}
    for j in boats["jetties"]:
        head(j, j["id"])
    for r in boats["routes"]:
        need(set(r["stops"]) <= jet and len(r["points"]) > 1, f"{r['id']}: boat route")
    return errs


def main():
    ap = argparse.ArgumentParser(prog="geopipe.transit.check")
    ap.add_argument("--base", required=True); ap.add_argument("--out", required=True)
    a = ap.parse_args()
    errs = check(a.out, a.base)
    for e in errs:
        print(e)
    print(f"{len(errs)} problems")
    sys.exit(1 if errs else 0)


if __name__ == "__main__":
    main()
