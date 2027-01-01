"""buses.json: stops and routes matched onto the base road graph."""
import math, re
from collections import Counter, defaultdict

from shapely.geometry import LineString, box

from ..common import line as L2, lines as glines, pt, r2, read_json
from ..frame import to_xz
from .roadmatch import RoadGraph
from .util import Path2, chain, heading, left_of, read_csv, read_shp

# LTA BusServices bands
PERIODS = [("amPeak", "06:30", "08:30", "AM_Peak_Freq"), ("amOffpeak", "08:30", "17:00", "AM_Offpeak_Freq"),
           ("pmPeak", "17:00", "19:00", "PM_Peak_Freq"), ("pmOffpeak", "19:00", "25:30", "PM_Offpeak_Freq")]
DAYS = {"weekday": "WD", "saturday": "SAT", "sunday": "SUN"}


def natural(s):
    m = re.match(r"(\d+)(.*)", s)
    return (0, int(m.group(1)), m.group(2)) if m else (1, 0, s)


def tmin(v):
    v = str(v or "").strip()
    if not re.fullmatch(r"\d{3,4}", v):
        return None
    v = v.zfill(4)
    m = int(v[:2]) * 60 + int(v[2:])
    return m + 1440 if m < 180 else m


def hhmm(m):
    return None if m is None else f"{m // 60:02d}:{m % 60:02d}"


def span(v):
    n = [int(x) for x in re.findall(r"\d+", str(v or ""))]
    return (min(n), max(n)) if n and min(n) > 0 else None


class Matcher:
    """Viterbi-style matching of a stop sequence onto directed arcs."""
    def __init__(self, g):
        self.g, self.cache = g, {}

    def hop(self, starts, goals, guide, key):
        ck = (starts, goals, key)
        if ck in self.cache:
            return self.cache[ck]
        a = self.g.arcs[starts[0][0][0]].path.at(starts[0][0][1])
        b = self.g.arcs[goals[0][0]].path.at(goals[0][1])
        d = math.dist(a, b)
        base = min(c for _, c in starts)
        st = {s: c - base for s, c in starts}
        res = self.g.route(st, goals, 3.5 * d + 1500, guide)
        if not res:
            res = self.g.route(st, goals, 6 * d + 4000, guide, strict=False)
        res = {gi: (c + base, s, seq) for gi, (c, s, seq) in res.items()}
        self.cache[ck] = res
        return res

    def match(self, wps, guide=frozenset(), key=None):
        """wps: candidate lists. Returns connected runs of (waypoint index, arcs, s0, s1) and each waypoint's (arc, s)."""
        runs, place = [], {}
        states, trail = [], []

        def close():
            if not states:
                return
            k = min(range(len(states)), key=lambda j: states[j][1])
            seq = []
            for wi, layer in reversed(trail):
                cand, _, link = layer[k]
                place[wi] = cand
                if link is None:
                    break
                pk, arcs = link
                seq.append((wi, arcs, trail_at[wi - 1][pk][0][1], cand[1]))
                k = pk
            if seq:
                runs.append(seq[::-1])

        trail_at = {}
        for wi, cands in enumerate(wps):
            if not cands:
                close(); states, trail = [], []
                continue
            if states:
                lo = min(c for _, c, _ in states)
                keep = sorted(((j, s) for j, s in enumerate(states) if s[1] - lo < 400), key=lambda x: x[1][1])[:3]
                starts = tuple((s[0], round((s[1] - lo) / 10) * 10) for _, s in keep)
                which = {s[0]: j for j, s in keep}
                r = self.hop(starts, tuple(c for c, _ in cands), guide, key)
                new = [(cands[gi][0], c + cands[gi][1], (which[s], arcs)) for gi, (c, s, arcs) in r.items()]
                if new:
                    states = new
                    trail.append((wi, states)); trail_at[wi] = states
                    continue
                close()
            states = [(c, p, None) for c, p in cands]
            trail = [(wi, states)]; trail_at[wi] = states
        close()
        return runs, place

    def geometry(self, run):
        """Per hop [(arc, s0, s1)]."""
        pieces = []
        for wi, arcs, s0, s1 in run:
            if len(arcs) == 1:
                part = [(arcs[0], s0, max(s0, s1))]
            else:
                part = [(arcs[0], s0, self.g.arcs[arcs[0]].L)] + [(a, 0.0, self.g.arcs[a].L) for a in arcs[1:-1]] + [(arcs[-1], 0.0, s1)]
            pieces.append((wi, part))
        return pieces


def load_inputs(paths):
    stops = {s["BusStopCode"]: s for s in read_json(paths["bus-stops.json"])}
    routes = defaultdict(list)
    for r in read_json(paths["bus-routes.json"]):
        if r["BusStopCode"] in stops:
            routes[(str(r["ServiceNo"]), int(r["Direction"]))].append(r)
    for v in routes.values():
        v.sort(key=lambda r: int(r["StopSequence"]))
    svc = {}
    if "bus-services-older.csv" in paths:
        svc.update({(r["ServiceNo"], int(r["Direction"])): r for r in read_csv(paths["bus-services-older.csv"])})
    if "bus-services.json" in paths:
        svc.update({(str(r["ServiceNo"]), int(r["Direction"])): r for r in read_json(paths["bus-services.json"])})
    return stops, routes, svc


def osm_bus(osm):
    out = defaultdict(list)
    ways = set()
    for rid, t, m in osm.routes("bus"):
        mem = [r for ty, r, ro in m if ty == "w" and r in osm.ways and not ro.startswith("platform")]
        ways.update(f"w{r}" for r in mem)
        refs = [osm.nodes[r][2].get("ref") for ty, r, ro in m if ty == "n" and r in osm.nodes and ("platform" in ro or "stop" in ro)]
        out[str(t.get("ref", ""))].append({"id": rid, "ways": mem, "refs": [x for x in refs if x], "dir": t.get("direction")})
    return out, ways


def pick_osm(cands, codes, d):
    best, score = None, 0.0
    pairs = set(zip(codes, codes[1:]))
    for c in cands:
        refs = [x for i, x in enumerate(c["refs"]) if i == 0 or x != c["refs"][i - 1]]
        s = len(pairs & set(zip(refs, refs[1:]))) / max(1, len(pairs))
        if not refs and c["dir"] == str(d):
            s = 0.3
        if s > score:
            best, score = c, s
    return (best, score) if score >= 0.3 else (None, 0)


def frequency(sv, rows):
    bands = {p: span((sv or {}).get(f)) for p, _, _, f in PERIODS}
    known = [b for b in bands.values() if b]
    table, first_last = {}, {}
    to_m = lambda s: int(s[:2]) * 60 + int(s[3:])
    for day, pre in DAYS.items():
        f = [x for x in (tmin(r.get(f"{pre}_FirstBus")) for r in rows) if x is not None]
        l = [x for x in (tmin(r.get(f"{pre}_LastBus")) for r in rows) if x is not None]
        if not f:
            table[day], first_last[day] = {p: None for p, *_ in PERIODS}, None
            continue
        first, last = min(f), max(l or f)
        first_last[day] = {"first": hhmm(first), "last": hhmm(last)}
        cells = {}
        # early departures before 06:30 belong to the first band
        active_in = {p: min(to_m(b), last + 1) - max(240 if p == "amPeak" else to_m(a), first) for p, a, b, _ in PERIODS}
        short = len(known) < 3  # peak-only and short-working services spill across LTA's band edges
        need = 1 if len(known) <= 1 or last - first < 120 else 15
        for p, *_ in PERIODS:
            active = active_in[p]
            band, est = bands[p], day != "weekday"
            if day != "weekday" and p in ("amPeak", "pmPeak") and (band or not known):
                band = bands["amOffpeak"] or band
            if active < need and p != max(active_in, key=active_in.get):
                cells[p] = None
                continue
            if band is None:
                if known and not short and day == "weekday" and active < 45:
                    cells[p] = None
                    continue
                band, est = (max(known, key=lambda x: x[1]) if known else (12, 18)), True
            cells[p] = {"min": band[0], "max": band[1], "headway": (band[0] + band[1]) / 2, "estimated": est}
        table[day] = cells
    return table, first_last


def build_buses(paths, osm, base, cov, src="lta-datamall"):
    stops, routes, svc = load_inputs(paths)
    xy = {c: to_xz(float(s["Longitude"]), float(s["Latitude"])) for c, s in stops.items()}
    inside = {c for c, q in xy.items() if cov.contains(*q)}
    guides, bus_ways = osm_bus(osm)
    G = RoadGraph(base["roads"], bus_ways)
    M = Matcher(G)
    region = box(*cov.bounds)
    osm_at = {}
    for x, z, t in osm.nodes.values():
        if t.get("highway") == "bus_stop" and t.get("ref") in inside and math.dist((x, z), xy[t["ref"]]) < 40:
            osm_at[t["ref"]] = (x, z)

    # which routes touch coverage
    touch = {}
    for k, rows in routes.items():
        cs = [r["BusStopCode"] for r in rows]
        if len(cs) > 1 and (any(c in inside for c in cs) or LineString([xy[c] for c in cs]).intersects(region)):
            touch[k] = rows

    # anchor every inside stop on one directed arc, using the flow of all routes through it
    flow = defaultdict(list)
    for rows in touch.values():
        cs = [r["BusStopCode"] for r in rows]
        for i, c in enumerate(cs):
            if c in inside:
                a, b = xy[cs[max(0, i - 1)]], xy[cs[min(len(cs) - 1, i + 1)]]
                d = math.dist(a, b)
                if d > 20:
                    flow[c].append(((b[0] - a[0]) / d, (b[1] - a[1]) / d))
    cands = {}
    for c in inside:
        cs = G.candidates(xy[c], road=stops[c].get("RoadName"), k=10)
        out = []
        for (ai, s), pen in cs:
            u = G.arcs[ai].path.dir(s)
            if flow[c]:
                agree = sum(u[0] * f[0] + u[1] * f[1] for f in flow[c]) / len(flow[c])
                pen += 250 * (1 - agree)
            out.append(((ai, s), pen))
        out.sort(key=lambda x: x[1])
        cands[c] = [(a, p) for a, p in out if p - out[0][1] < 260][:3] if out else []

    used = defaultdict(Counter)
    stats = Counter()
    res = []
    for (no, d), rows in sorted(touch.items(), key=lambda kv: (natural(kv[0][0]), kv[0][1])):
        cs = [r["BusStopCode"] for r in rows]
        O, _ = pick_osm(guides.get(no, []), cs, d)
        guide = frozenset(f"w{w}" for w in O["ways"]) if O else frozenset()
        gkey = O["id"] if O else None
        G_path = None
        if O:
            pts, gaps = chain([osm.ways[w][1] for w in O["ways"]])
            if len(pts) > 1:
                G_path = Path2(pts)
                if G_path.project(xy[cs[0]])[0] > G_path.project(xy[cs[min(3, len(cs) - 1)]])[0]:
                    G_path = Path2(pts[::-1])
        # groups of consecutive waypoints
        groups, cur = [], []
        for i, c in enumerate(cs):
            if c in inside:
                if not cur and i > 0:
                    cur.append(("in", i - 1, gate(M, G_path, xy[cs[i - 1]], xy[c], True, cov)))
                cur.append(("stop", i, cands[c]))
            elif cur:
                cur.append(("out", i, gate(M, G_path, xy[cs[i - 1]], xy[c], False, cov)))
                groups.append(cur); cur = []
        if cur:
            groups.append(cur)
        groups = [[w for w in g if not (w[0] != "stop" and not w[2])] for g in groups]
        if not groups and G_path is not None:
            for L in glines(LineString(G_path.p).intersection(region)):
                if L.length > 300:
                    P = Path2(L.coords)
                    groups.append([("thru", 0, gate_at(M, P, 5)), ("thru", 1, gate_at(M, P, P.length - 5))])
        parts, edge_parts, where = [], [], {}
        routed_m = guided_m = 0.0
        for g in groups:
            runs, place = M.match([w[2] for w in g], guide, gkey)
            stats["hops"] += len(g) - 1
            for wi, pl in place.items():
                if g[wi][0] == "stop":
                    used[cs[g[wi][1]]][pl] += 1
            for run in runs:
                pts, eids, acc = [], [], 0.0
                w0 = g[run[0][0] - 1]
                if w0[0] == "stop":
                    where[w0[1]] = (len(parts), 0.0)
                for wi, pieces in M.geometry(run):
                    stats["matched"] += 1
                    w = g[wi]
                    for ai, s0, s1 in pieces:
                        A = G.arcs[ai]
                        seg = A.path.sub(s0, s1)
                        ln = s1 - s0
                        routed_m += ln
                        if A.way in guide:
                            guided_m += ln
                        pts += seg if not pts else seg[1:]
                        acc += ln
                        if not eids or eids[-1] != A.eid:
                            eids.append(A.eid)
                    if w[0] == "stop":
                        where[w[1]] = (len(parts), acc)
                clipped = L2(pts)
                if len(clipped) > 1 and acc > 1:
                    parts.append(clipped); edge_parts.append(eids)
        if not parts:
            stats["dropped"] += 1
            continue
        if O:
            stats["guidedM"] += guided_m; stats["routedWithGuideM"] += routed_m
        stats["routedM"] += routed_m

        sv = svc.get((no, d))
        idx = [i for i, c in enumerate(cs) if c in inside]
        freq, fl = frequency(sv, [rows[i] for i in idx] if any(tmin(rows[i].get(f"{p}_FirstBus")) is not None for i in idx for p in DAYS.values()) else rows)
        offs = [0]
        for a, b in zip(rows, rows[1:]):
            t0, t1 = tmin(a.get("WD_FirstBus")), tmin(b.get("WD_FirstBus"))
            if t0 is None or t1 is None:
                t0, t1 = tmin(a.get("SAT_FirstBus")), tmin(b.get("SAT_FirstBus"))
            km = max(0.0, float(b.get("Distance") or 0) - float(a.get("Distance") or 0))
            dt = (t1 - t0) * 60 if t0 is not None and t1 is not None else -1
            guess = max(30, km / (18 if km < 2 else 35) * 3600)
            offs.append(offs[-1] + (max(20, dt) if 0 <= dt <= max(600, 3 * guess) else guess))
        loop_desc = ((sv or {}).get("LoopDesc") or "").strip()
        rec = {"service": no, "direction": d, "operator": rows[0].get("Operator") or (sv or {}).get("Operator"),
               "category": (sv or {}).get("Category"), "loop": bool(loop_desc) or cs[0] == cs[-1], "loopDesc": loop_desc or None,
               "origin": stops[cs[0]]["Description"], "destination": stops[cs[-1]]["Description"]}
        # one record per continuous stretch inside coverage, so `points` is always a single polyline
        owner, k = {}, 0
        for i in idx:
            k = where[i][0] if i in where else k
            owner[i] = min(k, len(parts) - 1)
        for k, (pts, eids) in enumerate(zip(parts, edge_parts)):
            mine = [i for i in idx if owner[i] == k]
            res.append({"id": f"{no}:{d}" + (f".{k}" if k else ""), **rec, "part": k, "partCount": len(parts),
                        "stops": [cs[i] for i in mine],
                        "calls": [{"stop": cs[i], "seq": int(rows[i]["StopSequence"]),
                                   "s": r2(where[i][1]) if i in where and where[i][0] == k else None, "t": int(offs[i] - offs[mine[0]])} for i in mine],
                        "points": pts, "length": r2(Path2(pts).length), "edges": eids, "frequency": freq, "firstLast": fl,
                        "source": src, "pathSource": "osm-guided" if O else "routed", "osm": f"r{O['id']}" if O else None})

    services = defaultdict(set)
    for (no, _), rows in touch.items():
        for r in rows:
            if r["BusStopCode"] in inside:
                services[r["BusStopCode"]].add(no)
    static = {a["BUS_STOP_N"]: a for a, _ in read_shp(paths["busstop.zip"], ["BUS_STOP_N", "BUS_ROOF_N", "SERVICE_TY"])} if "busstop.zip" in paths else {}
    nodes = {}
    for x, z, t in osm.nodes.values():
        if (t.get("highway") == "bus_stop" or t.get("amenity") == "bus_station") and t.get("ref") in inside:
            nodes.setdefault(t["ref"], t)
    out = []
    for c in sorted(inside):
        s, (x, z), ro, t = stops[c], xy[c], static.get(c, {}), nodes.get(c, {})
        roof = (ro.get("BUS_ROOF_N") or "").strip()
        m = re.fullmatch(r"B(\d+)", roof)
        if m:
            sh, ss = True, "lta-datamall"
        elif roof == "NIL":
            sh, ss = False, "lta-datamall"
        elif t.get("shelter") in ("yes", "no"):
            sh, ss = t["shelter"] == "yes", "openstreetmap"
        elif ro.get("SERVICE_TY") in ("BI", "BT"):
            sh, ss = True, "lta-datamall"
        else:
            sh, ss = True, "estimate"
        pl = used[c].most_common(1)[0][0] if used[c] else (cands[c][0][0] if cands[c] else None)
        rec = {"id": c, "code": c, "name": s["Description"], "road": s.get("RoadName"), "x": r2(x), "z": r2(z), "positionSource": src}
        if pl:
            A = G.arcs[pl[0]]
            k, l = A.path.at(pl[1]), left_of(*A.path.dir(pl[1]))
            side = lambda q: (q[0] - k[0]) * l[0] + (q[1] - k[1]) * l[1]
            if side((x, z)) < 0 and c in osm_at and side(osm_at[c]) > 0:
                rec.update(x=r2(osm_at[c][0]), z=r2(osm_at[c][1]), positionSource="openstreetmap")
            rec.update(heading=heading(*A.path.dir(pl[1])), edge=A.eid, kerb=pt(A.path.at(pl[1])))
        else:
            rec.update(heading=0.0, edge=None, kerb=None)
        rec.update(shelter=sh, shelterSource=ss, shelterBays=int(m.group(1)) if m else None,
                   services=sorted(services[c], key=natural), source=src)
        out.append(rec)
    summary = {"stops": len(out), "routes": sum(r["part"] == 0 for r in res), "routeParts": len(res), "hopMatchRate": round(stats["matched"] / max(1, stats["hops"]), 4),
               "hops": stats["hops"], "osmGuided": sum(r["osm"] is not None and r["part"] == 0 for r in res),
               "guideAgreement": round(stats["guidedM"] / max(1, stats["routedWithGuideM"]), 4),
               "routedKm": round(stats["routedM"] / 1000, 1), "stopsOnEdge": sum(1 for s in out if s["edge"]), "dropped": stats["dropped"]}
    body = {"dayTypes": list(DAYS), "periods": [{"id": p, "start": a, "end": b} for p, a, b, _ in PERIODS], "stops": out, "routes": res}
    return body, summary


def gate_at(M, P, s):
    q, u = P.at(s), P.dir(s, 15)
    out = []
    for (ai, t), pen in M.g.candidates(q, radius=25, k=8):
        v = M.g.arcs[ai].path.dir(t)
        agree = u[0] * v[0] + u[1] * v[1]
        if agree > 0.6:
            out.append(((ai, t), 100 * (1 - agree) + 5 * math.dist(q, M.g.arcs[ai].path.at(t))))
    return sorted(out, key=lambda x: x[1])[:2]


def gate(M, path, a, b, entering, cov):
    """Where a route crosses into or out of coverage between stops a and b."""
    inner = box(*cov.grow(-10).bounds)
    if path:
        sa, ea = path.project(a)
        sb, eb = path.project(b, sa, sa + 4 * math.dist(a, b) + 2000)
        if ea > 80 or eb > 80:
            sb, eb = path.project(b)
            if sb <= sa:
                sb, eb = sa, 1e9
        if ea < 80 and eb < 80 and sb > sa:
            parts = glines(LineString(path.sub(sa, sb)).intersection(inner))
            if parts:
                P = Path2(list(parts[-1].coords if entering else parts[0].coords))
                if P.length > 20:
                    r = gate_at(M, P, min(5, P.length / 2) if entering else max(P.length - 5, P.length / 2))
                    if r:
                        return r
    parts = glines(LineString([a, b]).intersection(inner))
    if not parts or math.dist(a, b) < 1:
        return []
    E = parts[0].coords[0 if entering else -1]
    d = math.dist(a, b)
    u = ((b[0] - a[0]) / d, (b[1] - a[1]) / d)
    out = []
    for (ai, t), pen in M.g.candidates(E, radius=250, k=40, main_only=True):
        A = M.g.arcs[ai]
        v = A.path.dir(t)
        agree = u[0] * v[0] + u[1] * v[1]
        if agree > 0.2:
            out.append(((ai, t), 200 * (1 - agree) + math.dist(E, A.path.at(t))))
    return sorted(out, key=lambda x: x[1])[:3]
