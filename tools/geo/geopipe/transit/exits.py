"""Direction a person faces when leaving an MRT exit, read from the surrounding base layers."""
import math
from collections import defaultdict

from shapely.geometry import LineString, Point, Polygon
from shapely.ops import nearest_points
from shapely.strtree import STRtree

from ..common import unshape
from .util import Path2, heading


def unit(dx, dz):
    d = math.hypot(dx, dz)
    return (dx / d, dz / d) if d > 1e-6 else (0.0, 0.0)


def dot(a, b):
    return a[0] * b[0] + a[1] * b[1]


def to(a, b):
    return unit(b[0] - a[0], b[1] - a[1])


def towards(v, ref):
    return v if dot(v, ref) >= 0 else (-v[0], -v[1])


def axes(poly):
    """(centre, long axis, length, width) of the bounding rectangle."""
    c = list(poly.minimum_rotated_rectangle.exterior.coords)[:4]
    e1, e2 = (c[1][0] - c[0][0], c[1][1] - c[0][1]), (c[2][0] - c[1][0], c[2][1] - c[1][1])
    a, b = math.hypot(*e1), math.hypot(*e2)
    if b > a:
        e1, a, b = e2, b, a
    ctr = (sum(p[0] for p in c) / 4, sum(p[1] for p in c) / 4)
    return ctr, unit(*e1), a, b


def underground(e):
    return bool(e.get("tunnel") or (e.get("layer") or 0) < 0 or str(e.get("level") or "").startswith("-"))


class Index:
    def __init__(self, items):
        self.items = items
        self.tree = STRtree([g for g, _ in items]) if items else None

    def near(self, P, r):
        if self.tree is None:
            return []
        out = [(self.items[int(i)][0].distance(P), *self.items[int(i)]) for i in self.tree.query(P.buffer(max(r, 0.1)))]
        return sorted((o for o in out if o[0] <= r), key=lambda o: o[0])


class ExitHeadings:
    def __init__(self, base):
        walks = base.get("walks") or {}
        self.adj = defaultdict(list)
        for e in walks.get("edges", []):
            self.adj[e["from"]].append((e, e["to"], e["points"]))
            self.adj[e["to"]].append((e, e["from"], e["points"][::-1]))
        self.nodes = Index([(Point(n["x"], n["z"]), n["id"]) for n in walks.get("nodes", []) if n["id"] in self.adj])
        self.walk = Index([(LineString(e["points"]), e) for e in walks.get("edges", []) if not e.get("bridge")])
        bld = [(unshape(b).buffer(0), b) for b in (base.get("buildings") or {}).get("items", []) if b.get("footprint")]
        pav = lambda b: b.get("type") in ("train_station", "transportation") and b.get("areaM2", 0) < 1500
        self.pavilions = Index([(g, b) for g, b in bld if pav(b) and not g.is_empty])
        # some entrance shelters are mapped only as a small unnamed building or roof
        self.roofs = Index([(g, b) for g, b in bld if b.get("type") in ("roof", "yes") and not b.get("name") and (b.get("height") or 0) <= 12
                             and 40 < b.get("areaM2", 0) < 500])
        self.blocks = Index([(g, b) for g, b in bld if not pav(b) and b.get("type") not in ("roof", "canopy", "construction")
                             and (b.get("minHeight") or 0) < 3 and b.get("areaM2", 0) > 150])

    def estimate(self, q, node, station, link):
        """station: {centre, platforms: [LineString], box: polygon or None}. Returns (heading, source)."""
        v, src = self._find(q, node, station, link)
        return heading(*v), src

    def _outward(self, q, st):
        """Rough way out of the nearest platform, which beats the station centre at long interchanges."""
        P = Point(q)
        g = min(st["platforms"], key=P.distance, default=None)
        if g is None:
            return to(st["centre"], q)
        a = g.interpolate(g.project(P))
        ref = to((a.x, a.y), q) if math.dist((a.x, a.y), q) > 8 else to(st["centre"], q)
        return ref if ref != (0.0, 0.0) else (0.0, -1.0)

    def _find(self, q, node, st, link):
        P, ref = Point(q), self._outward(q, st)
        n = node if node in self.adj else None
        if n is None:
            close = self.nodes.near(P, 4)
            if close and (len(self.adj[close[0][2]]) == 1 or any(underground(e) or e["class"] == "steps" for e, _, _ in self.adj[close[0][2]])):
                n = close[0][2]
        v = self._connected(n, ref, link) if n else None
        if v:
            return v, "walk-graph"
        if link:
            v = self._passage(P, ref, 10)
            if v:
                return v, "walk-graph"
            host = self.blocks.near(P, 25)
            if host:
                g = host[0][1]
                c = g.centroid
                ctr = (c.x, c.y) if g.contains(c) else g.representative_point().coords[0]
                return to(q, ctr) if math.dist(q, ctr) > 10 and dot(to(q, ctr), ref) > -0.2 else ref, "building-footprint"
            return self._box(q, st, ref)
        pav = (self.pavilions.near(P, 8) or self.roofs.near(P, 3) or [None])[0]
        if pav:
            v = self._pavilion(pav[1], ref)
            if v:
                return v
        v = self._stairs(P, ref, None) or self._climb(P, 8)
        if v:
            return v, "walk-graph"
        v = self._facade(q, ref)
        if v:
            return v, "building-footprint"
        return self._box(q, st, ref)

    # ---- connected walk graph
    def _connected(self, n, ref, link):
        es = self.adj[n]
        inner = [x for x in es if underground(x[0]) or x[0]["class"] == "steps"]
        outer = [x for x in es if x not in inner]

        def along(x):
            path = list(x[2])
            e0, cur, seen = x[0], x[1], {x[0]["id"]}
            while sum(math.dist(a, b) for a, b in zip(path, path[1:])) < 12:
                nxt = [y for y in self.adj[cur] if y[0]["id"] not in seen and (underground(y[0]) or y[0]["class"] == "steps") == (underground(e0) or e0["class"] == "steps")]
                if len(nxt) != 1:
                    break
                y = nxt[0]; seen.add(y[0]["id"]); path += y[2][1:]; cur = y[1]
            S = Path2(path)
            return to(S.at(0), S.at(min(12, S.length))) if S.length > 2 else None

        vecs = lambda xs: [v for v in map(along, xs) if v]
        if link:
            cand = vecs(es)
            best = max(cand, key=lambda v: dot(v, ref), default=None)
            return best if best and dot(best, ref) > 0.2 else None
        for e, _, pts in inner:
            if e["class"] == "steps" and not underground(e) and e.get("incline") in ("up", "down") and math.dist(pts[0], pts[-1]) > 4:
                fwd = (pts[0] == e["points"][0]) == (e["incline"] == "up")
                return to(pts[0], pts[-1]) if fwd else to(pts[-1], pts[0])
        iv = vecs(inner)
        if iv and outer:
            ov = sum_vec(vecs(outer))
            return (-iv[0][0], -iv[0][1]) if len(iv) == 1 or not ov else ov
        if iv and not outer:
            return (-iv[0][0], -iv[0][1]) if len(iv) == 1 else None
        ov = vecs(outer)
        return ov[0] if len(es) == 1 and ov else None

    def _stairs(self, P, ref, within):
        """Uphill direction of the longest nearby flight with a known incline."""
        best = None
        for d, g, e in self.walk.near(P, 30 if within is not None else 7):
            if e["class"] != "steps" or g.length < 5 or e.get("incline") not in ("up", "down") or underground(e) or (e.get("layer") or 0) > 1:
                continue
            if within is not None and g.intersection(within).length < 0.5 * g.length:
                continue
            v = to(g.coords[0], g.coords[-1]) if e["incline"] == "up" else to(g.coords[-1], g.coords[0])
            if best is None or g.length > best[0]:
                best = (g.length, v)
        return best and best[1]

    def _passage(self, P, ref, r):
        """Direction along a nearby underground passage, leading out."""
        for d, g, e in self.walk.near(P, r):
            if not underground(e) or g.length < 6:
                continue
            S, s = Path2(g.coords), g.project(P)
            return towards(S.dir(s, 8), ref)
        return None

    def _climb(self, P, r):
        """A nearby flight or passage attached to the street network at one end only climbs toward that end."""
        street = lambda nid, me: any(o["id"] != me and not underground(o) and o["class"] != "steps" and o["class"] != "corridor" for o, _, _ in self.adj[nid])
        for d, g, e in self.walk.near(P, r):
            if g.length < 6 or not (underground(e) or e["class"] == "steps"):
                continue
            a, b = street(e["from"], e["id"]), street(e["to"], e["id"])
            if a != b:
                return to(g.coords[0], g.coords[-1]) if b else to(g.coords[-1], g.coords[0])
        return None

    def _pavilion(self, g, ref):
        ctr, u, L, W = axes(g)
        zone = g.buffer(3)
        v = self._stairs(g.centroid, ref, zone)
        if v:
            return v, "walk-graph"
        # a flight or passage that leaves the shelter shows which end is inside
        v = self._climb(g.centroid, L / 2)
        if v and (L / max(W, 1) < 1.4 or abs(dot(v, u)) > 0.7):
            return v, "walk-graph"
        if L / max(W, 1) < 1.3:
            return None
        # stair runs usually climb away from the platforms
        return towards(u, ref), "building-footprint"

    def _facade(self, q, ref):
        """Exits set into a frontage open outwards through the nearest wall."""
        P = Point(q)
        for d, g, b in self.blocks.near(P, 5):
            ring = g.exterior if isinstance(g, Polygon) else max(g.geoms, key=lambda x: x.area).exterior
            s = ring.project(P)
            a, c = ring.interpolate(max(0, s - 4)), ring.interpolate(min(ring.length, s + 4))
            w = to((a.x, a.y), (c.x, c.y))
            m = ring.interpolate(s)
            nrm = (w[1], -w[0])
            if g.contains(Point(m.x + nrm[0] * 2, m.y + nrm[1] * 2)):
                nrm = (-nrm[0], -nrm[1])
            if ring.distance(P) > 8:
                continue
            return nrm
        return None

    def _box(self, q, st, ref):
        """Linkways in the LTA station box are narrow arms; leaving follows the arm."""
        box, P = st.get("box"), Point(q)
        if box is None or box.distance(P) > 25:
            return ref, "away-from-station"
        local = box.intersection(P.buffer(18))
        if local.is_empty or local.area < 60:
            return ref, "away-from-station"
        ctr, u, L, W = axes(local)
        if W < 24 and L > 1.5 * W:
            return towards(u, ref), "station-box"
        if not box.contains(P) and box.distance(P) > 3:
            a = nearest_points(box, P)[0]
            return to((a.x, a.y), q), "station-box"
        return ref, "away-from-station"


def sum_vec(vs):
    if not vs:
        return None
    v = (sum(a for a, _ in vs), sum(b for _, b in vs))
    return unit(*v) if math.hypot(*v) > 0.5 else None
