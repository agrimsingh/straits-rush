"""Drivable road graph and pedestrian network."""
from collections import Counter
import math

from .common import num, inum, r2, line, names, yes

# class -> (default lanes oneway, default lanes two-way, lane width)
DRIVABLE = {"motorway": (3, 4, 3.6), "trunk": (3, 4, 3.5), "primary": (3, 4, 3.4), "secondary": (2, 4, 3.3),
            "tertiary": (2, 2, 3.3), "unclassified": (1, 2, 3.2), "residential": (1, 2, 3.2), "living_street": (1, 1, 4.0),
            "service": (1, 1, 3.5), "road": (1, 2, 3.2)}
WALK = {"footway": 2.0, "pedestrian": 6.0, "path": 1.5, "steps": 2.0, "cycleway": 2.0, "corridor": 3.0, "bridleway": 2.0, "track": 3.0}


def road_class(hw):
    base = hw[:-5] if hw.endswith("_link") else hw
    return base if base in DRIVABLE else None


def is_signal(t):
    return "traffic_signals" in (t.get("highway") or "") or t.get("crossing") == "traffic_signals" or t.get("crossing:signals") == "yes"


def plen(pts):
    return sum(math.dist(pts[i], pts[i + 1]) for i in range(len(pts) - 1))


def split(ways, area, keep_node=lambda n: False):
    use = Counter()
    for w, *_ in ways:
        for n in set(w.nodes):
            use[n] += 1
        use[w.nodes[0]] += 2
        use[w.nodes[-1]] += 2
    inside = lambda p: area.contains(*p)
    for w, attrs, rev in ways:
        seq = list(zip(w.nodes, w.pts))
        if rev:
            seq.reverse()
        s, k = 0, 0
        for i in range(1, len(seq)):
            n = seq[i][0]
            if i == len(seq) - 1 or use[n] > 1 or keep_node(n):
                seg = seq[s:i + 1]
                s = i
                if any(inside(p) for _, p in seg):
                    pts = line([p for _, p in seg])
                    if len(pts) >= 2:
                        yield w, k, seg, pts, attrs
                k += 1


def vertical(t):
    tun = t.get("tunnel")
    return {"layer": inum(t.get("layer")), "bridge": yes(t.get("bridge")), "tunnel": tun == "yes",
            "passage": tun == "building_passage", "covered": yes(t.get("covered")) or tun == "covered"}


def sidewalk(t):
    v = t.get("sidewalk") or t.get("sidewalk:both")
    if v:
        return v
    l, r = t.get("sidewalk:left"), t.get("sidewalk:right")
    if l or r:
        return f"left={l or 'unknown'};right={r or 'unknown'}"
    return None


def road_attrs(t):
    hw = t["highway"]
    base = road_class(hw)
    link = hw.endswith("_link")
    ow = t.get("oneway")
    rev = ow == "-1"
    oneway = 1 if (ow in ("yes", "1", "true", "-1") or (ow is None and (hw == "motorway" or t.get("junction") in ("roundabout", "circular")))) else 0
    d1, d2, lw = DRIVABLE[base]
    lanes = inum(t.get("lanes"), 0)
    est = lanes <= 0
    if est:
        lanes = 1 if link else (d1 if oneway else d2)
        if base in ("residential", "unclassified") and oneway:
            lanes = 2 if "name" in t else 1
    fwd, bwd = inum(t.get("lanes:forward"), None), inum(t.get("lanes:backward"), None)
    if oneway:
        fwd, bwd = lanes, 0
    else:
        fwd = fwd if fwd is not None else (lanes - bwd if bwd is not None else (lanes + 1) // 2)
        bwd = bwd if bwd is not None else max(0, lanes - fwd)
    svc = t.get("service")
    width = num(t.get("width"))
    wsrc = "measured" if width else "estimated"
    if not width:
        width = lanes * lw + (1.5 if base in ("motorway", "trunk") else 0.6 if base != "service" else 0.5)
        if base == "service" and est:
            width = 3.5 if svc in ("driveway", "alley", "drive-through") else 5.0
        elif base == "residential" and est and not oneway:
            width = 7.0
    bus = num(t.get("lanes:bus")) or num(t.get("lanes:bus:conditional"))
    v = vertical(t)
    restricted = t.get("access") in ("no", "private") or t.get("motor_vehicle") in ("no", "private") or t.get("motorcar") == "no"
    a = {"class": hw, "link": link, "service": svc, "name": t.get("name"), "names": names(t), "ref": t.get("ref"),
         "lanes": lanes, "lanesForward": max(fwd, 0), "lanesBackward": max(bwd, 0), "lanesEstimated": est,
         "width": r2(width), "widthSource": wsrc, "oneway": oneway, **v,
         "maxspeed": num(t.get("maxspeed")), "restricted": restricted, "access": t.get("access"),
         "roundabout": t.get("junction") in ("roundabout", "circular"), "surface": t.get("surface"),
         "lit": yes(t["lit"]) if "lit" in t else None, "sidewalk": sidewalk(t),
         "busLanes": int(bus) if bus else (1 if "lane" in (t.get("busway:left"), t.get("busway:right"), t.get("busway")) else 0),
         "busLanesConditional": t.get("lanes:bus:conditional"),
         "turnLanes": t.get("turn:lanes:forward") or t.get("turn:lanes"), "turnLanesBackward": t.get("turn:lanes:backward")}
    return a, rev


def graph(ways, d, area, kind_of):
    keep = lambda n: n in d.nodes and kind_of(d.nodes[n][2]) is not None
    nodes, edges, degree = {}, [], Counter()
    for w, k, seg, pts, attrs in split(ways, area, keep):
        a, b = seg[0][0], seg[-1][0]
        for n, p in (seg[0], seg[-1]):
            if n not in nodes:
                t = d.nodes[n][2] if n in d.nodes else {}
                kind = kind_of(t) if t else None
                nodes[n] = {"id": f"n{n}", "x": r2(p[0]), "z": r2(p[1]), "signal": kind == "signal", "kind": kind}
            degree[n] += 1
        edges.append({"id": f"w{w.id}:{k}", "way": f"w{w.id}", "from": f"n{a}", "to": f"n{b}", "points": pts,
                      "length": r2(plen(pts)), **attrs})
    for n, rec in nodes.items():
        rec["degree"] = degree[n]
        rec["boundary"] = not area.grow(-30).contains(rec["x"], rec["z"]) and degree[n] == 1
    return list(nodes.values()), edges


def road_kind(t):
    hw = t.get("highway") or ""
    if "traffic_signals" in hw:
        return "signal"
    if hw in ("crossing", "motorway_junction", "turning_circle", "turning_loop", "stop", "give_way", "mini_roundabout", "toll_gantry"):
        return hw
    return None


def build_roads(d, area):
    ways = []
    for w in d.ways.values():
        hw = w.tags.get("highway")
        if hw and road_class(hw) and w.tags.get("area") != "yes":
            a, rev = road_attrs(w.tags)
            ways.append((w, a, rev))
    nodes, edges = graph(ways, d, area, road_kind)
    restrictions = []
    used = {e["way"] for e in edges}
    for rid, (t, mem) in d.relations.items():
        if t.get("type") == "restriction" and "restriction" in t:
            m = {role: f"{k}{r}" for k, r, role in mem}
            if m.get("from") in used and m.get("to") in used:
                restrictions.append({"id": f"r{rid}", "from": m["from"], "via": m.get("via"), "to": m["to"], "type": t["restriction"]})
    on_road = {n for w, *_ in ways for n in w.nodes}
    signals = []
    for n, (x, z, t) in d.nodes.items():
        if area.contains(x, z) and is_signal(t):
            signals.append({"id": f"n{n}", "x": r2(x), "z": r2(z), "onRoad": n in on_road,
                            "kind": "vehicle" if "traffic_signals" in (t.get("highway") or "") else "crossing",
                            "direction": t.get("traffic_signals:direction")})
    return {"nodes": nodes, "edges": edges, "signals": signals, "restrictions": restrictions}


def build_walks(d, area):
    ways = []
    for w in d.ways.values():
        t = w.tags
        hw = t.get("highway")
        if hw not in WALK or t.get("area") == "yes" or "indoor" in t and t["indoor"] == "yes":
            continue
        width = num(t.get("width"))
        a = {"class": hw, "subtype": t.get("footway"), "name": t.get("name"),
             "width": r2(width or WALK[hw]), "widthSource": "measured" if width else "estimated",
             **vertical(t), "incline": t.get("incline"), "conveying": t.get("conveying"),
             "stepCount": inum(t.get("step_count"), None), "crossing": t.get("crossing"),
             "surface": t.get("surface"), "level": t.get("level")}
        ways.append((w, a, False))
    kind = lambda t: "elevator" if t.get("highway") == "elevator" else road_kind(t)
    nodes, edges = graph(ways, d, area, kind)
    return {"nodes": nodes, "edges": edges}
