"""Directed bus routing over the base road graph."""
import heapq, re
from collections import defaultdict

from shapely.geometry import LineString, Point
from shapely.strtree import STRtree

from .util import Path2, left_of

PENALTY = {"motorway": 1.25, "trunk": 1.05, "primary": 1.0, "secondary": 1.0, "tertiary": 1.05, "unclassified": 1.2,
           "residential": 1.25, "living_street": 2.0, "service": 1.8, "road": 1.3}
ABBR = {"rd": "road", "st": "street", "ave": "avenue", "ctr": "centre", "nth": "north", "sth": "south", "upp": "upper", "lor": "lorong",
        "jln": "jalan", "dr": "drive", "cres": "crescent", "bt": "bukit", "blvd": "boulevard", "tg": "tanjong", "kg": "kampong",
        "ctrl": "central", "ln": "lane", "pl": "place", "pk": "park", "gdns": "gardens", "gdn": "garden", "lk": "link", "cl": "close",
        "ter": "terminal", "br": "bridge", "ht": "heights", "sq": "square", "cir": "circle", "mkt": "market", "wy": "way"}


def road_key(s):
    w = re.findall(r"[a-z0-9]+", (s or "").lower().replace("'", ""))
    return [ABBR.get(x, x) if not (x == "st" and i == 0) else x for i, x in enumerate(w)]


def same_road(a, b):
    a, b = road_key(a), road_key(b)
    if not a or not b:
        return False
    if a == b:
        return True
    return len(a) == len(b) and all(y.startswith(x) for x, y in zip(a, b))


class Arc:
    __slots__ = ("i", "eid", "way", "a", "b", "path", "L", "cost", "wcost", "edge", "twin")


class RoadGraph:
    def __init__(self, roads, bus_ways=()):
        self.edges = roads["edges"]
        self.arcs, self.out, self.into = [], defaultdict(list), defaultdict(list)
        self.by_edge = defaultdict(list)
        idx = 0
        for k, e in enumerate(self.edges):
            cls = e["class"].replace("_link", "")
            f = PENALTY.get(cls, 1.3) * (1.1 if e.get("link") else 1.0)
            if e.get("service") in ("parking_aisle", "driveway"):
                f *= 3
            if e["way"] in bus_ways:
                f = 0.7
            else:
                f *= (6 if e.get("restricted") else 1) * (1.3 if bus_ways else 1)
            dirs = [(e["from"], e["to"], e["points"])]
            if not e["oneway"]:
                dirs.append((e["to"], e["from"], e["points"][::-1]))
            made = []
            for a, b, p in dirs:
                A = Arc()
                A.i, A.eid, A.way, A.a, A.b, A.edge = idx, e["id"], e["way"], a, b, e
                A.path = Path2(p); A.L = max(A.path.length, 0.01); A.wcost = f; A.cost = A.L * f; A.twin = -1
                self.arcs.append(A); self.out[a].append(idx); self.into[b].append(idx); self.by_edge[k].append(idx)
                made.append(idx); idx += 1
            if len(made) == 2:
                self.arcs[made[0]].twin, self.arcs[made[1]].twin = made[1], made[0]
        self.lines = [LineString(e["points"]) for e in self.edges]
        self.tree = STRtree(self.lines)
        self.no, self.only = defaultdict(set), {}
        for r in roads.get("restrictions", []):
            via, t = r.get("via") or "", r.get("type") or ""
            if not via.startswith("n"):
                continue
            if t.startswith("no_"):
                self.no[(via, r["from"])].add(r["to"])
            elif t.startswith("only_"):
                self.only.setdefault((via, r["from"]), set()).add(r["to"])
        self.xy = {n["id"]: (n["x"], n["z"]) for n in roads["nodes"]}

    def turn_ok(self, A, B, strict=True):
        if B.i == A.twin:
            return len(self.out[A.b]) == 1 or not strict
        if strict and A.way != B.way:
            k = (A.b, A.way)
            o = self.only.get(k)
            return B.way not in self.no.get(k, ()) and (not o or B.way in o)
        return True

    def route(self, starts, goals, limit, guide=frozenset(), strict=True):
        """starts: {(arc, s): cost}, goals: list of (arc, s). Returns {goal index: (cost, start key, [arcs])}."""
        arcs, G = self.arcs, defaultdict(list)
        for gi, (ai, s) in enumerate(goals):
            G[ai].append((gi, s))
        dist, back, heap, res = {}, {}, [], {}
        w = (lambda A: A.L * 0.35 if A.way in guide else A.cost) if guide else (lambda A: A.cost)
        frac = lambda A, d: w(A) * d / A.L
        for (ai, s), c0 in starts.items():
            A = arcs[ai]
            for gi, t in G.get(ai, ()):
                if t >= s - 1:
                    c = c0 + frac(A, max(0.0, t - s))
                    if c < res.get(gi, (1e18,))[0]:
                        res[gi] = (c, (ai, s), [ai])
            c = c0 + frac(A, A.L - s)
            if c < dist.get(ai, 1e18):
                dist[ai], back[ai] = c, (None, (ai, s))
                heapq.heappush(heap, (c, ai))
        while heap:
            c, i = heapq.heappop(heap)
            if c > dist[i]:
                continue
            if c > limit:
                break
            if len(res) == len(goals) and c >= max(v[0] for v in res.values()):
                break
            A = arcs[i]
            for j in self.out[A.b]:
                B = arcs[j]
                if not self.turn_ok(A, B, strict):
                    continue
                for gi, t in G.get(j, ()):
                    g = c + frac(B, t)
                    if g < res.get(gi, (1e18,))[0]:
                        seq, k = [j], i
                        while back[k][0] is not None:
                            seq.append(k); k = back[k][0]
                        seq.append(k)
                        res[gi] = (g, back[k][1], seq[::-1])
                n = c + w(B)
                if n < dist.get(j, 1e18):
                    dist[j], back[j] = n, (i, None)
                    heapq.heappush(heap, (n, j))
        return res

    def candidates(self, q, radius=35.0, road=None, k=5, main_only=False):
        """[((arc, s), penalty)] for stopping beside point q. Traffic keeps left, so q should lie left of travel."""
        P = Point(q)
        out = []
        for r in (radius, radius * 3):
            for ek in self.tree.query(P.buffer(r)):
                ek = int(ek)
                e = self.edges[ek]
                d = self.lines[ek].distance(P)
                if d > r:
                    continue
                cls = e["class"].replace("_link", "")
                if main_only and cls in ("service", "living_street"):
                    continue
                for ai in self.by_edge[ek]:
                    A = self.arcs[ai]
                    s, _ = A.path.project(q)
                    c = A.path.at(s)
                    lf = left_of(*A.path.dir(s))
                    off = (q[0] - c[0]) * lf[0] + (q[1] - c[1]) * lf[1]
                    pen = d * 8
                    if off < -1.5:
                        pen += 220 + min(200, -off * 10)
                    if cls == "motorway":
                        pen += 600
                    elif cls in ("service", "living_street"):
                        pen += 150
                    if e.get("link"):
                        pen += 120
                    if e.get("tunnel"):
                        pen += 800
                    elif e.get("bridge") and (e.get("layer") or 0) > 0 and d > 12:
                        pen += 100
                    if A.wcost > 3:
                        pen += 500
                    if road and e.get("name"):
                        pen += -80 if same_road(road, e["name"]) else 40
                    out.append(((ai, round(s, 1)), pen))
            if out:
                break
        out.sort(key=lambda x: x[1])
        return out[:k]
