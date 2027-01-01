"""Build the feature layers."""
import math, os, re
from collections import Counter, defaultdict

import numpy as np
import shapely
from shapely.ops import substring
from shapely.geometry import LineString, MultiLineString, Point, Polygon, box

from ..common import inum, line, lines, num, polys, r2, read_json, shape, unshape, yes
from . import codes as C
from .network import SegIndex, axis_diff, dir_diff, heading_from_bearing, heading_of, line_axis, mid, sign, wrap

SIMPLIFY = 0.1
UNKNOWN = {"", "0", "000", "UNK", "NIL", "NA", "N.A.", "N/A", "NULL", "-", "."}

# (osm key, value) -> (kind, subtype field)
OSM_FURNITURE = {
    ("amenity", "bench"): ("bench", None), ("amenity", "waste_basket"): ("bin", None),
    ("amenity", "waste_disposal"): ("bin", None), ("amenity", "recycling"): ("bin", "recycling_type"),
    ("amenity", "post_box"): ("post_box", "post_box:type"), ("emergency", "fire_hydrant"): ("hydrant", "fire_hydrant:type"),
    ("amenity", "bicycle_parking"): ("bicycle_parking", "bicycle_parking"),
    ("amenity", "bicycle_rental"): ("bicycle_parking", None), ("barrier", "bollard"): ("bollard", None),
    ("highway", "traffic_mirror"): ("mirror", None), ("man_made", "street_cabinet"): ("control_box", "street_cabinet"),
    ("highway", "street_lamp"): ("lamp_post", None), ("highway", "speed_camera"): ("speed_camera", None),
    ("amenity", "drinking_water"): ("drinking_water", None), ("emergency", "life_ring"): ("life_ring", None),
    ("barrier", "lift_gate"): ("barrier_gate", None), ("leisure", "picnic_table"): ("bench", None),
}
DEDUPE = {"bollard": 6, "mirror": 8, "control_box": 6, "lamp_post": 6, "bicycle_parking": 15, "hump": 12}
COMPASS = {d: i * 22.5 for i, d in enumerate("N NNE NE ENE E ESE SE SSE S SSW SW WSW W WNW NW NNW".split())}
CYCLING_REGIONS = read_json(os.path.join(os.path.dirname(__file__), "cycling_regions.json"))


def clean(v):
    if v is None:
        return None
    s = str(v).strip()
    return None if s.upper() in UNKNOWN else s


def yn(v):
    v = (v or "").strip().upper()
    return True if v in ("Y", "YES") else False if v in ("N", "NO") else None


def bearing(v):
    try:
        b = float(v)
    except (TypeError, ValueError):
        return None
    return b % 360 if -360 <= b <= 720 else None


def clearance(v):
    """MIN_HT_NUM has unit slips (mm, cm) and placeholders."""
    if not v:
        return None
    if 1500 <= v <= 9000:
        v = v / 1000
    return r2(v) if 1.5 <= v <= 12 else None


def opt(d):
    return {k: v for k, v in d.items() if v is not None}


def T(geoms):
    return shapely.STRtree(list(geoms))


NO_ENTRY = "1003"
CROSS_MIN = 0.75   # radians; below this a crossing runs along its edge


def valid_shape(sh):
    """Repair outlines that rounding to 1 cm made self-intersecting."""
    g = unshape(sh)
    if g.is_valid:
        return sh
    fixed = shapely.set_precision(shapely.make_valid(g), 0.01)
    parts = polys(shapely.make_valid(fixed), 0.0)
    for _ in range(3):
        if not parts:
            break
        out = shape(max(parts, key=lambda p: p.area))
        g = unshape(out)
        if g.is_valid:
            return out
        parts = polys(shapely.make_valid(g.buffer(0)), 0.0)
    return shape(g.convex_hull)


def oriented(poly):
    """(centre, long-axis unit vector, length, width) of the minimum rotated rectangle."""
    r = shapely.minimum_rotated_rectangle(poly)
    c = shapely.get_coordinates(r)[:4]
    if len(c) < 4:
        p = poly.centroid
        return (p.x, p.y), np.array([0.0, -1.0]), 0.0, 0.0
    a, b = c[1] - c[0], c[2] - c[1]
    la, lb = math.hypot(*a), math.hypot(*b)
    if lb > la:
        a, b, la, lb = b, a, lb, la
    m = c.mean(0)
    return (float(m[0]), float(m[1])), a / max(la, 1e-9), la, lb


class Builder:
    def __init__(self, cov, net, walks, lta, osm):
        self.cov, self.net, self.walks, self.lta, self.osm = cov, net, walks, lta, osm
        self.region = box(*cov.bounds)
        shapely.prepare(self.region)
        self.codes = None
        self.widths = {}
        self.decoded = defaultdict(Counter)
        self.unknown = defaultdict(Counter)
        self.walk_geoms = np.array([LineString(w["points"]) for w in walks], dtype=object)
        self.walk_tree = shapely.STRtree(self.walk_geoms)

    # ---- shared ---------------------------------------------------------------------------
    def decode(self, layer, table, code, label=None):
        v = table.get(code)
        self.decoded[layer]["known" if v is not None else "unknown"] += 1
        if v is None:
            self.unknown[layer][str(label or code)] += 1
        return v

    def level(self, layer, a):
        v = a.get("LVL_NUM")
        if v is None:
            return 0, None
        try:
            v = int(v)
        except ValueError:
            v = -999
        if v == C.TEMPORARY_LEVEL:
            self.decoded[f"{layer}.level"]["known"] += 1
            return 0, {"temporary": True}
        lv = self.decode(f"{layer}.level", C.LEVELS, v)
        return (lv or 0), None

    def match(self, x, z, level=0, code=None, **kw):
        return self.net.match(x, z, level, codes=self.codes, code=code, **kw)

    def face_road(self, i, x, z):
        """Estimated facing: perpendicular toward the carriageway."""
        if i is None:
            j = self.net.tree.nearest(Point(x, z)) if len(self.net.edges) else None
            if j is None:
                return 0.0
            i = int(j)
        s, left, _ = self.net.project(i, x, z)
        t = self.net.tangent(i, s)
        n = np.array([-t[1], t[0]]) if left > 0 else np.array([t[1], -t[0]])
        return heading_of(*n)

    def face_walk(self, i, x, z, r=12):
        """Seats and bins face the nearest path when one is close."""
        p = Point(x, z)
        js = self.walk_tree.query(p, predicate="dwithin", distance=r)
        best = None
        for j in js:
            w, g = self.walks[j], self.walk_geoms[j]
            d = g.distance(p)
            if w.get("tunnel") or w.get("layer", 0) != 0 or d < 0.6:
                continue
            if best is None or d < best[0]:
                best = (d, g)
        if best:
            g = best[1]
            s = g.project(p)
            a, b, q = g.interpolate(max(0, s - 2)), g.interpolate(min(g.length, s + 2)), g.interpolate(s)
            t = np.array([b.x - a.x, b.y - a.y])
            n = np.array([-t[1], t[0]])
            if n @ np.array([q.x - x, q.y - z]) < 0:
                n = -n
            return heading_of(*n)
        return self.face_road(i, x, z)

    def loc(self, i, x, z):
        if i is None:
            return {"edge": None, "side": None}
        return {"edge": self.net.id(i), "side": "left" if self.net.project(i, x, z)[1] >= 0 else "right"}

    def point(self, id, kind, sub, x, z, level, i, h=None, est=False, source="lta", **extra):
        if h is None:
            h, est = self.face_road(i, x, z), True
        return {"id": id, "form": "point", "kind": kind, "subtype": sub, "x": r2(x), "z": r2(z), "level": level,
                **self.loc(i, x, z), "heading": wrap(h), "headingEstimated": est, "source": source, **opt(extra)}

    def polyline(self, id, kind, sub, g, level, i, source="lta", tol=SIMPLIFY, **extra):
        pts = line(shapely.get_coordinates(g.simplify(tol) if tol else g).tolist())
        if len(pts) < 2:
            return None
        return {"id": id, "form": "line", "kind": kind, "subtype": sub, "points": pts, "length": r2(g.length),
                "level": level, **self.loc(i, *mid(g)), "source": source, **opt(extra)}

    def area(self, id, kind, sub, g, level, i, source="lta", tol=SIMPLIFY, **extra):
        s = g.simplify(tol) if tol else g
        if s.is_empty or s.geom_type != "Polygon":
            s = g
        sh = shape(s)
        if len(sh["footprint"]) < 3:
            return None
        sh = valid_shape(sh)
        return {"id": id, "form": "area", "kind": kind, "subtype": sub, **sh, "areaM2": round(g.area, 1),
                "level": level, **self.loc(i, g.centroid.x, g.centroid.y), "source": source, **opt(extra)}

    def clip_lines(self, prefix, tag):
        for k, g, a in self.lta.get(prefix, []):
            if not self.region.intersects(g):
                continue
            parts = lines(g if self.region.contains(g) else g.intersection(self.region))
            parts = [p for p in parts if p.length >= 0.2]
            for n, p in enumerate(parts):
                yield (f"{tag}-{k}" if n == 0 else f"{tag}-{k}.{n}"), p, a, g

    def clip_polys(self, prefix, tag, min_area=0.5):
        for k, g, a in self.lta.get(prefix, []):
            if not self.region.intersects(g):
                continue
            if not g.is_valid:
                g = shapely.make_valid(g)
            parts = polys(g if self.region.contains(g) else g.intersection(self.region), min_area)
            for n, p in enumerate(parts):
                yield (f"{tag}-{k}" if n == 0 else f"{tag}-{k}.{n}"), p, a

    def pts(self, prefix, tag):
        for k, g, a in self.lta.get(prefix, []):
            if self.cov.contains(g.x, g.y):
                yield f"{tag}-{k}", g.x, g.y, a

    def along(self, g, level, code=None, r=40.0, **kw):
        """Edge most of a parallel line runs beside."""
        L = g.length
        votes = Counter()
        for f in ((0.5,) if L < 25 else (0.2, 0.5, 0.8)):
            p = g.interpolate(f, normalized=True)
            a, b = g.interpolate(max(0, f * L - 4)), g.interpolate(min(L, f * L + 4))
            ax = heading_of(b.x - a.x, b.y - a.y)
            i = self.match(p.x, p.y, level, code, r=r, axis=ax, **kw)
            if i is not None:
                votes[i] += 1
        return votes.most_common(1)[0][0] if votes else None

    def across(self, g, level=0, code=None):
        """Edge a transverse line crosses."""
        x, z = mid(g)
        hits = []
        ax = line_axis(g)
        for i in self.net.tree.query(g, predicate="intersects").tolist():
            s = self.net.project(i, x, z)[0]
            d = axis_diff(ax, heading_of(*self.net.tangent(i, s))) if ax is not None else 1.5
            pen = (0 if sign(self.net.level[i]) == sign(level) else 1) + (0.3 if self.net.edges[i]["class"] == "service" else 0)
            hits.append((pen - d, i))
        if hits:
            return min(hits)[1]
        return self.match(x, z, level, code, cross=ax, r=40)

    def crossed(self, g, i):
        """Keep `i` when the crossing really crosses it; otherwise look along its extension, or give up."""
        ax = line_axis(g)
        if ax is None:
            return i
        x, z = mid(g)

        def angle(j):
            q = self.net.geoms[j].intersection(ext)
            px, pz = (q.centroid.x, q.centroid.y) if not q.is_empty else (x, z)
            return axis_diff(ax, heading_of(*self.net.tangent(j, self.net.project(j, px, pz)[0]))), axis_diff(
                ax, heading_of(*self.net.tangent(j, self.net.project(j, x, z)[0])))

        c = shapely.get_coordinates(g)
        u = (c[-1] - c[0]) / math.dist(c[0], c[-1])
        ext = LineString([c[0] - u * 15, c[-1] + u * 15])
        if i is not None and min(angle(i)) >= CROSS_MIN:
            return i
        best = None
        for j in self.net.tree.query(ext, predicate="intersects").tolist():
            e = self.net.edges[j]
            if e["tunnel"] or min(angle(j)) < 0.9:
                continue
            score = self.net.geoms[j].distance(g) + (4 if e["class"] == "service" else 0) + (10 if self.net.level[j] > 0 else 0)
            if score <= 15 and (best is None or score < best[0]):
                best = (score, j)
        return best[1] if best else None

    # ---- levels of lines without a level attribute ---------------------------------------
    def infer_levels(self):
        """Kerbs and rails have no LVL_NUM; take it from the nearest parallel marking."""
        src = [(g, C.LEVELS.get(int(a.get("LVL_NUM") or 2), 0)) for _, g, a in self.lta.get("LaneMarking", []) for g in lines(g)]
        self._lv = np.array([l for _, l in src] or [0])
        self._lvs = SegIndex([g for g, _ in src])

    def guess_level(self, g):
        if self._lvs.tree is None:
            return 0
        L = g.length
        n = int(min(7, max(1, L // 15)))
        votes = Counter()
        for f in (np.arange(n) + 0.5) / n:
            p = g.interpolate(f * L)
            a, b = g.interpolate(max(0, f * L - 3)), g.interpolate(min(L, f * L + 3))
            t = np.array([b.x - a.x, b.y - a.y]); t = t / max(np.hypot(*t), 1e-9)
            js = self._lvs.tree.query(p, predicate="dwithin", distance=10)
            js = [j for j in js if abs(self._lvs.U[j] @ t) > 0.9 and self._lv[self._lvs.O[j]] >= 0]
            if not js:
                votes[0] += 1
                continue
            q = np.array([p.x, p.y])
            dist = []
            for j in js:
                A, D = self._lvs.A[j], self._lvs.D[j]
                u = np.clip((q - A) @ D / max(D @ D, 1e-9), 0, 1)
                dist.append(math.dist(q, A + u * D))
            order = np.argsort(dist)[:3]
            votes[Counter(int(self._lv[self._lvs.O[js[o]]]) for o in order).most_common(1)[0][0]] += 1
        return votes.most_common(1)[0][0]

    # ---- kerbs ----------------------------------------------------------------------------
    def kerbs(self):
        out = []
        for id, g, a, full in self.clip_lines("KerbLine", "kb"):
            lev = self.guess_level(g)
            c = shapely.get_coordinates(full)
            closed = len(c) > 3 and math.dist(c[0], c[-1]) < 0.5
            sub = "island" if closed else "edge"
            i = self.along(g, lev, r=40)
            out.append(self.polyline(id, "kerb", sub, g, lev, i, levelEstimated=True if lev else None))
        return [o for o in out if o]

    # ---- markings -------------------------------------------------------------------------
    def painted_heading(self, a, x, z, lev):
        b = bearing(a.get("BEARG_NUM"))
        if b is None:
            i = self.match(x, z, lev, a.get("RD_CD"), r=30)
            return i, (heading_of(*self.net.flow(i, x, z)) if i is not None else 0.0), True
        h = heading_from_bearing(b)
        return self.match(x, z, lev, a.get("RD_CD"), r=30, flow=h, keep_left=True), h, False

    def wrong_way(self, i, x, z, h, est):
        """True when paint on a two-way edge runs against the traffic on its side."""
        if i is None or est or self.net.edges[i]["oneway"]:
            return None
        s, left, _ = self.net.project(i, x, z)
        return True if self.net.margin(i, left, h, heading_of(*self.net.tangent(i, s))) < 0 else None

    def boxes(self, group, tol=0.4):
        """Group touching strokes of one painted box and recover its outline."""
        geoms = [g for _, g, _, _ in group]
        parent = list(range(len(geoms)))

        def find(a):
            while parent[a] != a:
                parent[a] = parent[parent[a]]
                a = parent[a]
            return a

        if not geoms:
            return []
        ia, ib = T(geoms).query(geoms, predicate="dwithin", distance=tol)
        for a, b in zip(ia.tolist(), ib.tolist()):
            if group[a][3] == group[b][3]:
                parent[find(a)] = find(b)
        clusters = defaultdict(list)
        for k in range(len(geoms)):
            clusters[find(k)].append(group[k])
        res = []
        for members in clusters.values():
            gs = [m[1] for m in members]
            noded = shapely.union_all(gs, grid_size=0.05)
            faces = polys(shapely.GeometryCollection(list(shapely.get_parts(shapely.polygonize(shapely.get_parts(noded))))), 0.01)
            outline = shapely.union_all(faces) if faces else None
            total = shapely.MultiLineString(gs)
            hull = total.convex_hull
            if outline is None or outline.is_empty or outline.buffer(1.0).intersection(total).length < 0.85 * total.length:
                outline = None
                if len(gs) >= 2 and hull.area > 4:
                    ch = shapely.concave_hull(shapely.segmentize(total, 2.0), 0.5)
                    outline = ch if ch.geom_type == "Polygon" and ch.area > 0.6 * hull.area else hull
            res.append((sorted(m[0] for m in members)[0], gs, outline, members[0][2], members[0][3]))
        return res

    def markings(self):
        out, grouped = [], defaultdict(list)
        styles = {}
        for id, g, a, _ in self.clip_lines("LaneMarking", "ln"):
            code = a.get("TYP_CD")
            st = self.decode("LaneMarking", C.LANES, code)
            lev, flag = self.level("LaneMarking", a)
            if st is None:
                st = {"subtype": "unknown", "colour": "white", "pattern": "solid", "width": 0.15, "styleEstimated": True}
                code = f"?{code}"
            styles[code] = st
            if code == "N":
                grouped["N"].append((id, g, a, lev))
                continue
            i = self.along(g, lev, a.get("RD_CD"), r=30)
            sub = st["subtype"]
            if code in ("J", "M") and i is not None and g.length < 40:
                ax = line_axis(g)
                if ax is not None:
                    d = axis_diff(ax, heading_of(*self.net.tangent(i, self.net.project(i, *mid(g))[0])))
                    if d > 1.0:
                        sub = "stop_line"
                        i = self.across(g, lev, a.get("RD_CD"))
                    elif code == "J" and d < 0.4:
                        sub = "shoulder_edge"
            elif code == "J":
                sub = "shoulder_edge"
            elif code in ("A4", "A8"):
                i = self.across(g, lev, a.get("RD_CD"))
            out.append(self.polyline(id, "lane_line", sub, g, lev, i, colour=st["colour"], code=code, **(flag or {})))
        for id, gs, outline, a, lev in self.boxes(grouped["N"]):
            strokes = [s for s in (line(shapely.get_coordinates(g.simplify(SIMPLIFY)).tolist()) for g in gs) if len(s) >= 2]
            part = max(polys(outline, 1.0), key=lambda p: p.area, default=None) if outline is not None else None
            if part is not None:
                part = Polygon(part.exterior)
                c = part.centroid
                i = self.match(c.x, c.y, lev, a.get("RD_CD"), r=40)
                out.append(self.area(id.replace("ln-", "yb-"), "yellow_box", "yellow_box", part, lev, i, colour="yellow", code="N", strokes=strokes))
            else:
                for n, s in enumerate(strokes):
                    g = LineString(s)
                    out.append(self.polyline(f"{id.replace('ln-', 'yb-')}.{n}", "lane_line", "yellow_box", g, lev,
                                             self.along(g, lev, r=30), colour="yellow", code="N", tol=0))
        for id, x, z, a in self.pts("ArrowMarking", "ar"):
            v = self.decode("ArrowMarking", C.ARROWS, a.get("TYP_CD"))
            sub, col, part = v or ("unknown", "white", False)
            lev, flag = self.level("ArrowMarking", a)
            i, h, est = self.painted_heading(a, x, z, lev)
            out.append(self.point(id, "arrow", sub, x, z, lev, i, h, est, colour=col, code=a.get("TYP_CD"),
                                  partTime=part or None, sideMismatch=self.wrong_way(i, x, z, h, est), **(flag or {})))
        for id, x, z, a in self.pts("WordMarking", "wm"):
            text = (a.get("DESC_TXT") or "").strip()
            lev, flag = self.level("WordMarking", a)
            self.decode("WordMarking", {True: 1}, bool(text))
            if not text:
                continue
            sub, col = C.word_kind(text)
            i, h, est = self.painted_heading(a, x, z, lev)
            out.append(self.point(id, "word", sub, x, z, lev, i, h, est, text=text, colour=col, colourEstimated=True, sideMismatch=self.wrong_way(i, x, z, h, est), **(flag or {})))
        for id, g, a in self.clip_polys("StreetPaint", "sp"):
            c = g.centroid
            out.append(self.area(id, "street_paint", "school_zone_surface", g, 0, self.match(c.x, c.y, 0), colour="red"))
        for id, g, a in self.clip_polys("DetectorLoop", "dl", 0.2):
            c = g.centroid
            out.append(self.area(id, "detector_loop", "loop", g, 0, self.match(c.x, c.y, 0, r=30), tol=0.05, colour="black"))
        return [o for o in out if o], dict(sorted(styles.items()))

    # ---- crossings ------------------------------------------------------------------------
    def osm_crossing_type(self, t):
        c, m, ref = t.get("crossing"), t.get("crossing:markings") or "", t.get("crossing_ref")
        if c == "traffic_signals" or t.get("crossing:signals") == "yes":
            return "signalised"
        if c in ("zebra",) or ref == "zebra" or m.startswith("zebra"):
            return "zebra"
        if c in ("unmarked", "informal") or m == "no":
            return "informal" if c == "informal" else "unmarked"
        if c == "marked" or m:
            return "marked"
        return None

    def crossings(self, caster, widths):
        sig = self.lta.get("TrafficLight", [])
        ped = T([g for _, g, a in sig if a.get("TYP_CD") in ("P", "PC", "T")])
        veh = T([g for _, g, a in sig if a.get("TYP_CD") in C.VEH_SIGNALS])
        bea = T([g for _, g, a in sig if a.get("TYP_CD") == "N"])
        cyc_s = T([g for _, g, a in sig if a.get("TYP_CD") == "BCS"])
        zsign = T([g for _, g, a in self.lta.get("TrafficSign", []) if a.get("TYP_CD") in ("3005", "3439")])
        edges_a4 = [g for _, gl, a in self.lta.get("LaneMarking", []) if a.get("TYP_CD") == "A4" for g in lines(gl)]
        edges_a4 = [g for g in edges_a4 if line_axis(g) is not None]
        a4, a4x = T(edges_a4), [line_axis(g) for g in edges_a4]
        zig = T([g for _, g, a in self.lta.get("LaneMarking", []) if a.get("TYP_CD") == "K"])
        cyc = T([g for _, g, _ in self.lta.get("CyclingPath", [])])
        a8 = T([g for _, g, a in self.lta.get("LaneMarking", []) if a.get("TYP_CD") == "A8"])
        humps = T([g for _, g, _ in self.lta.get("RoadHump", [])])
        osm_c = [(x, z, self.osm_crossing_type(t)) for x, z, t in self.osm.nodes.values() if t.get("highway") == "crossing"]
        ot = T([Point(x, z) for x, z, _ in osm_c])
        near = lambda t, g, r: len(t.query(g, predicate="dwithin", distance=r)) > 0

        out, lta_g = [], []
        for id, g, a, full in self.clip_lines("RoadCrossing", "cr"):
            ax = line_axis(g)
            x, z = mid(g)
            p = Point(x, z)
            offs = []
            for j in a4.query(p, predicate="dwithin", distance=5):
                if ax is not None and axis_diff(ax, a4x[j]) < 0.35 and edges_a4[j].distance(g) < 4.5:
                    q = edges_a4[j].interpolate(edges_a4[j].project(p))
                    c = np.asarray(g.coords)[[0, -1]]
                    u = (c[1] - c[0]) / max(math.dist(*c), 1e-9)
                    offs.append(float(np.array([q.x - x, q.y - z]) @ np.array([-u[1], u[0]])))
            pos, neg = [o for o in offs if o > 0.5], [-o for o in offs if o < -0.5]
            width = r2(min(pos) + min(neg)) if pos and neg else None
            src = "lta-context"
            if near(a8, g, 3) or (near(cyc, g, 4) and near(cyc_s, g, 6) and not width):
                sub = "bicycle"
            elif near(bea, g, 4) or (near(zig, g, 12) and not near(ped, g, 3) and not width):
                sub = "zebra"
            elif width or near(ped, g, 4):
                sub = "signalised"
            elif near(zsign, g, 5):
                sub = "zebra"
            elif near(veh, g, 10):
                sub = "signalised"
            else:
                seen = [osm_c[j][2] for j in ot.query(g, predicate="dwithin", distance=6) if osm_c[j][2]]
                sub, src = (Counter(seen).most_common(1)[0][0], "osm") if seen else ("marked", "default")
                if sub in ("unmarked", "informal"):
                    sub, src = "marked", "default"
            i = self.crossed(g, self.across(g, 0))
            lta_g.append(g)
            out.append(self.polyline(id, "crossing", sub, g, 0, i, subtypeSource=src, width=width or (4.0 if sub == "signalised" else 3.5),
                                     widthSource="measured" if width else "estimated", raised=True if near(humps, g, 1.5) else None,
                                     beacons=True if near(bea, g, 4) else None))
        # gap fill from OSM
        lt = T(lta_g)
        taken = []
        cover = lambda g: near(lt, g, 8)
        for w, g in zip(self.walks, self.walk_geoms):
            if w.get("subtype") != "crossing" and w.get("crossing") is None:
                continue
            if w.get("tunnel") or w.get("bridge") or g.length < 2.5 or not self.region.contains(g) or cover(g):
                continue
            wid = int(w["way"][1:]) if w["way"][1:].isdigit() else None
            t = self.osm.ways[wid].tags if wid in self.osm.ways else {"crossing": w.get("crossing") or ""}
            sub = self.osm_crossing_type(t)
            hits = [osm_c[j][2] for j in ot.query(g, predicate="dwithin", distance=1) if osm_c[j][2]]
            sub = sub or (hits[0] if hits else None)
            if sub is None:
                continue
            i = self.across(g, 0)
            if i is None or self.net.geoms[i].distance(g) > 2:
                continue
            # trim to the carriageway
            ip = self.net.geoms[i].intersection(g)
            ip = ip if ip.geom_type == "Point" else Point(mid(g))
            l, r = widths.get(i, (self.net.edges[i]["width"] / 2,) * 2)[:2]
            ext = (l + r) / 2 + 3
            sp = g.project(ip)
            piece = substring(g, max(0, sp - ext), min(g.length, sp + ext))
            if piece.geom_type != "LineString" or piece.length < 2:
                continue
            taken.append(piece)
            j = self.crossed(piece, i)
            i = i if j is None else j
            if sub == "unmarked":
                sub = "informal"
            out.append(self.polyline(w["id"], "crossing", sub, piece, 0, i, source="osm", width=3.5 if sub != "signalised" else 4.0, widthSource="estimated"))
        tt_ = T(taken)
        for nid, (x, z, t) in sorted(self.osm.nodes.items()):
            if t.get("highway") != "crossing" or not self.cov.contains(x, z):
                continue
            sub = self.osm_crossing_type(t)
            p = Point(x, z)
            if sub is None or cover(p) or near(tt_, p, 4):
                continue
            hits = [i for d, i in self.net.near(p, 0.5) if not self.net.edges[i]["tunnel"]]
            if not hits:
                continue
            i = hits[0]
            nxt = next((j for j in hits[1:]), i)
            d1, d2 = self.net.tangent(i, self.net.project(i, x, z)[0]), self.net.tangent(nxt, self.net.project(nxt, x, z)[0])
            u = d1 + (d2 if d1 @ d2 > 0 else -d2)
            u = u / max(np.hypot(*u), 1e-9)
            P, Tg, E = np.array([[x, z]]), np.array([u]), np.array([i])
            L, R = caster.measure(P, Tg, E)
            l, r = float(L[0]), float(R[0])
            half = self.net.edges[i]["width"] / 2
            if not (np.isfinite(l) and np.isfinite(r) and half <= l + r <= 4 * half + 4):
                l, r = half, half
            n = np.array([u[1], -u[0]])
            g = LineString([P[0] + n * l, P[0] - n * r])
            raised = t.get("traffic_calming") in ("hump", "bump", "table", "cushion") or None
            out.append(self.polyline(f"n{nid}", "crossing", "informal" if sub == "unmarked" else sub, g, 0, i, source="osm", width=3.5, widthSource="estimated", raised=raised, estimated=True))
        return [o for o in out if o]

    # ---- furniture ------------------------------------------------------------------------
    def strips(self, g):
        """LTA draws a run of strips as first strip, diagonal, last strip. Return the strips."""
        c = shapely.get_coordinates(g.simplify(0.5))
        if len(c) == 4:
            a, d, b = c[1] - c[0], c[2] - c[1], c[3] - c[2]
            ua, ub = a / max(np.hypot(*a), 1e-9), b / max(np.hypot(*b), 1e-9)
            if abs(ua @ ub) > 0.7 and abs(d @ np.array([-ua[1], ua[0]])) > 4:
                return [LineString(c[:2]), LineString(c[2:])], round(float(abs(d @ np.array([-ua[1], ua[0]]))), 1)
        return [g], None

    def bus_stops(self, add, extra_stops):
        """Poles from LTA; service numbers from OSM route_ref, names from the LTA API cache when present."""
        osm = {}
        for n, (x, z, t) in sorted(self.osm.nodes.items()):
            if t.get("highway") == "bus_stop" or (t.get("public_transport") == "platform" and t.get("bus") == "yes"):
                osm.setdefault(t.get("ref") or f"n{n}", (f"n{n}", x, z, t))
        done = set()
        poles = [(id, x, z, a, "lta") for id, x, z, a in self.pts("BusStopLocation", "bs")]
        for code, (id, x, z, t) in osm.items():
            if t.get("ref") and self.cov.contains(x, z):
                poles.append((id, x, z, {"BUS_STOP_N": t["ref"], "LOC_DESC": t.get("name")}, "osm"))
        for id, x, z, a, src in poles:
            ref = a.get("BUS_STOP_N")
            if not ref or ref in done:
                continue
            done.add(ref)
            t = osm.get(ref, (0, 0, 0, {}))[3]
            api = extra_stops.get(ref, {})
            lev, _ = self.level("BusStopLocation", a)
            i, x, z, moved, mismatch = self.stop_edge(x, z, lev, osm[ref][1:3] if ref in osm and src == "lta" else None)
            services = api.get("services") or [s.upper() for s in (t.get("route_ref") or "").split(";") if s]
            add(self.point(id, "bus_stop", "bus_stop", x, z, lev, i, source=src, ref=ref, name=api.get("name") or a.get("LOC_DESC"),
                           shelterRef=clean(a.get("BUS_ROOF_N")), services=services or None,
                           servicesSource=(("lta-api" if api.get("services") else "osm") if services else None),
                           shelter=yes(t["shelter"]) if "shelter" in t else None,
                           estimated=moved or None, sideMismatch=mismatch or None))

    def stop_edge(self, x, z, lev, osm_at):
        """(edge, x, z, moved, mismatch) for a bus stop. Buses board on the left of a one-way carriageway."""
        i = self.match(x, z, lev, r=40, service_penalty=10)
        net = self.net
        wrong = lambda j, px, pz: j is not None and net.edges[j]["oneway"] and net.project(j, px, pz)[1] < 0
        if not wrong(i, x, z):
            return i, x, z, False, False
        s, left, d = net.project(i, x, z)
        # LTA often records the point inside the carriageway. OSM with the same ref usually sits on the kerb.
        confirmed = osm_at is not None and math.dist(osm_at, (x, z)) < 70 and not wrong(i, *osm_at)
        w = self.widths.get(i)
        inside = d < (w[1] if w else net.edges[i]["width"] / 2)
        best = None
        for d2, j in net.near(Point(x, z), 15):
            e = net.edges[j]
            if j == i or e["tunnel"] or sign(net.level[j]) != sign(lev) or wrong(j, x, z):
                continue
            s2, l2, _ = net.project(j, x, z)
            if d2 - abs(l2) > 3 or (not e["oneway"] and (e["class"] == "service" or confirmed)):
                continue
            wid = e["way"][1:]
            t = self.osm.ways[int(wid)].tags if wid.isdigit() and int(wid) in self.osm.ways else {}
            bus_only = (t.get("bus") in ("yes", "designated") or t.get("psv") in ("yes", "designated")) and e["restricted"]
            if bus_only or (not confirmed and not inside and e["class"] != "service"):
                if best is None or d2 < best[0]:
                    best = (d2, j)
        if best:
            return best[1], x, z, False, False
        near_mid = osm_at is None or net.project(i, *osm_at)[1] > -2.0
        if not (confirmed or (inside and near_mid)):
            return i, x, z, False, True
        half = net.edges[i]["width"] / 2
        p, t = net.point(i, s), net.tangent(i, s)
        L_, R_ = self.caster.measure(p[None], t[None], np.array([i]))
        kerb = float(L_[0]) if 1.5 <= L_[0] <= half * 2 + 3 else (w[0] if w and w[0] > 1.5 else half)
        q = p + np.array([t[1], -t[0]]) * (kerb + 1.0)
        return i, float(q[0]), float(q[1]), True, False

    def no_entry_edge(self, x, z, lev, flow):
        """(edge, doubtful) for a No Entry sign, which bars traffic from entering against a one-way flow."""
        i = self.match(x, z, lev, r=40, flow=flow + math.pi, service_penalty=1, against=True)
        if i is None:
            return i, False
        net = self.net
        s, _, d = net.project(i, x, z)
        h = heading_of(*net.tangent(i, s))
        if net.edges[i]["oneway"]:
            return i, dir_diff(flow, h + math.pi) > 0.9
        return i, axis_diff(flow, h) > 0.8

    def furniture(self, racks, signs, extra_stops):
        out, index = [], defaultdict(list)

        def add(o, g=None):
            if o:
                out.append(o)
                index[o["kind"]].append(g if g is not None else Point(o["x"], o["z"]))

        for id, x, z, a in self.pts("TrafficLight", "ts"):
            code = a.get("TYP_CD")
            sub, off, unsure = self.decode("TrafficLight", C.SIGNALS, code) or ("unknown", 0, True)
            lev, flag = self.level("TrafficLight", a)
            b = bearing(a.get("BEARG_NUM"))
            if b is None:
                i = self.match(x, z, lev, r=40)
                add(self.point(id, "signal", sub, x, z, lev, i, code=code)); continue
            h = heading_from_bearing(b + off)
            if code in C.PED_SIGNALS or code == "BCS":
                i = self.match(x, z, lev, a.get("RD_CD"), r=40, cross=h)
            else:
                i = self.match(x, z, lev, a.get("RD_CD"), r=40, flow=h + math.pi, service_penalty=6)
            extra = {"armHeading": wrap(heading_from_bearing(b))} if code in ("H", "C") else {}
            add(self.point(id, "signal", sub, x, z, lev, i, h, unsure, code=code, bearingDeg=round(b, 1), **extra, **(flag or {})))

        poles = {(round(g.x, 1), round(g.y, 1), bearing(a.get("BEARG_NUM"))) for _, g, a in self.lta.get("TrafficSign", [])
                 if a.get("TYP_CD") == NO_ENTRY}
        for id, x, z, a in self.pts("TrafficSign", "sg"):
            code = a.get("TYP_CD") or "?"
            text = C.sign_text(a.get("TYP_CD_DES"))
            cat = C.sign_category(code)
            self.decode("TrafficSign", {True: 1}, bool(text and cat), code)
            cat = cat or "unknown"
            if text and code not in signs:
                signs[code] = {"meaning": text, "category": cat}
                v = C.sign_value(text)
                if v:
                    signs[code][v[0]] = v[1]
            lev, flag = self.level("TrafficSign", a)
            mount = C.SIGN_MOUNTS.get(a.get("MOUNT_MTD_"), "other")
            b = bearing(a.get("BEARG_NUM"))
            if b is None:
                add(self.point(id, "sign", cat, x, z, lev, self.match(x, z, lev, r=40), code=code, mount=mount)); continue
            flow = heading_from_bearing(b)
            h, est = flow + math.pi, False  # LTA records the direction of travel; the face looks back at traffic
            if code == "1014":
                i = self.match(x, z, lev, r=40, axis=flow)
                # board lies along the kerb; face it toward the footpath side
                toward = self.face_road(i, x, z)
                h = min((flow + math.pi / 2, flow - math.pi / 2), key=lambda q: math.cos(q - toward))
                est = True
            elif code == NO_ENTRY or (cat == "supplementary" and (round(x, 1), round(z, 1), b) in poles):
                i, est = self.no_entry_edge(x, z, lev, flow)
            elif code in ("4006", "4028") or cat == "street_name":
                i = self.match(x, z, lev, r=40, cross=flow, service_penalty=4)
                est = cat == "street_name"
            else:
                i = self.match(x, z, lev, r=40, flow=flow, service_penalty=4)
            add(self.point(id, "sign", cat, x, z, lev, i, h, est, code=code, mount=mount, **(flag or {})))

        for id, x, z, a in self.pts("LampPost", "lp"):
            lev, flag = self.level("LampPost", a)
            ref = clean(a.get("LAMPPOST_N"))
            sub = "footpath" if ref and (re.search(r"\dF\b|FOOTPATH|^F\d", ref.upper())) else "street"
            add(self.point(id, "lamp_post", sub, x, z, lev, self.match(x, z, lev, r=50, service_penalty=3), ref=ref, **(flag or {})))
        for prefix, tag, kind in (("Bollard", "bo", "bollard"), ("ControlBox", "cb", "control_box")):
            for id, x, z, a in self.pts(prefix, tag):
                add(self.point(id, kind, kind, x, z, 0, self.match(x, z, 0, r=50)))
        for id, x, z, a in self.pts("ConvexMirror", "cm"):
            lev, _ = self.level("ConvexMirror", a)
            b = bearing(a.get("BEARG_NUM"))
            i = self.match(x, z, lev, a.get("RD_CD"), r=40)
            add(self.point(id, "mirror", "convex", x, z, lev, i, None if b is None else heading_from_bearing(b + 180), b is None))
        for id, x, z, a in self.pts("TaxiStand", "tx"):
            sub = self.decode("TaxiStand", C.TAXI, a.get("TYPE_CD") or a.get("TYP_CD")) or "unknown"
            lev, _ = self.level("TaxiStand", a)
            add(self.point(id, "taxi_stand", sub, x, z, lev, self.match(x, z, lev, a.get("RD_CD"), r=50, service_penalty=0),
                           ref=clean(a.get("LOC_NUM")), name=clean(a.get("LOC_DESC")), lots=(a.get("NO_LOTS") or None)))
        for prefix, tag, kind in (("GuardRail", "gr", "guard_rail"), ("Railing", "rl", "railing"),
                                  ("RetainingWall", "rw", "retaining_wall"), ("PassengerPickupBay", "pb", "pickup_bay")):
            for id, g, a, _ in self.clip_lines(prefix, tag):
                lev = self.guess_level(g) if kind == "guard_rail" else 0
                add(self.polyline(id, kind, kind, g, lev, self.along(g, lev), levelEstimated=True if lev else None), g)
        for id, g, a, _ in self.clip_lines("RoadHump", "rh"):
            add(self.polyline(id, "hump", "road_hump", g, 0, self.across(g)), g)
        for id, g, a, full in self.clip_lines("SpeedRegulatingStrip", "ss"):
            parts, span = self.strips(full)
            o = self.across(parts[0])
            if span:
                add(self.polyline(id, "strips", "strip_series", parts[0], 0, o, end=[round(v, 2) for c in parts[1].coords for v in c], span=span), full)
            else:
                add(self.polyline(id, "strips", "strip", g, 0, o), g)
        for k, x, z, p in racks:
            if not self.cov.contains(x, z):
                continue
            add(self.point(f"br-{k}", "bicycle_parking", p["type"], x, z, 0, self.match(x, z, 0, r=80), source=p["source"],
                           capacity=p.get("capacity"), covered=p.get("covered")))
        self.bus_stops(add, extra_stops)
        self.osm_furniture(add, index)
        return out

    def osm_furniture(self, add, index):
        trees = {k: T(index[k]) for k in DEDUPE if index.get(k)}
        dup = lambda k, g: k in trees and len(trees[k].query(g, predicate="dwithin", distance=DEDUPE[k])) > 0
        feats = [(f"n{n}", x, z, t) for n, (x, z, t) in sorted(self.osm.nodes.items())]
        for ar in self.osm.areas:
            if ar.tags.get("amenity") in ("bicycle_parking", "bicycle_rental"):
                c = ar.geom.centroid
                feats.append((ar.id, c.x, c.y, ar.tags))
        osm_bikes = []
        for id, x, z, t in feats:
            if not self.cov.contains(x, z) or t.get("indoor") == "yes" or t.get("location") in ("indoor", "underground"):
                continue
            lvl = num(t.get("level"))
            if lvl is not None and lvl != 0:
                continue
            lay = inum(t.get("layer"))
            tc = t.get("traffic_calming")
            if tc in ("hump", "bump", "table", "cushion"):
                p = Point(x, z)
                hits = self.net.near(p, 0.5)
                if not hits or dup("hump", p):
                    continue
                i = hits[0][1]
                i = self.match(x, z, 0, r=1) if self.net.edges[i]["tunnel"] else i
                if i is None or self.net.edges[i]["tunnel"]:
                    continue
                tg = self.net.tangent(i, self.net.project(i, x, z)[0])
                n = np.array([tg[1], -tg[0]]) * self.net.edges[i]["width"] / 2
                g = LineString([(x + n[0], z + n[1]), (x - n[0], z - n[1])])
                add(self.polyline(id, "hump", "raised_table" if tc == "table" else "road_hump", g, 0, i, source="osm", estimated=True), g)
                continue
            hit = next(((k, v, OSM_FURNITURE[(k, t[k])]) for k, v in OSM_FURNITURE if t.get(k) == v), None)
            if not hit:
                continue
            k, v, (kind, subf) = hit
            if dup(kind, Point(x, z)):
                continue
            if kind == "bicycle_parking":
                if any(math.dist((x, z), q) < 8 for q in osm_bikes):
                    continue
                osm_bikes.append((x, z))
            sub = {"waste_disposal": "disposal", "waste_basket": "litter", "recycling": "recycling", "bicycle_rental": "sharing"}.get(v)
            sub = sub or (t.get(subf) if subf else None) or kind
            i = self.match(x, z, sign(lay), r=60)
            d = t.get("direction")
            b = COMPASS.get(d.upper()) if d else None
            b = b if b is not None else (num(d) if d else None)
            h, est = (heading_from_bearing(b), False) if b is not None else (self.face_walk(i, x, z) if kind in ("bench", "bin", "mirror") else None, True)
            cap = inum(t.get("capacity"), None) if kind == "bicycle_parking" else None
            add(self.point(id, kind, sub, x, z, lay, i, h, est, source="osm", capacity=cap, material=t.get("material"),
                           covered=yes(t["covered"]) if "covered" in t else None, backrest=yes(t["backrest"]) if "backrest" in t else None))
        mapw = {"guard_rail": "guard_rail", "retaining_wall": "retaining_wall", "fence": "fence"}
        rt = T(index["retaining_wall"]); gt = T(index["guard_rail"] + index["railing"])
        for wid, w in sorted(self.osm.ways.items()):
            b = w.tags.get("barrier")
            kind = mapw.get(b)
            if b == "fence" and w.tags.get("fence_type") == "railing":
                kind = "railing"
            if not kind or len(w.pts) < 2 or (kind == "fence" and w.tags.get("fence_type") not in ("railing", "metal", "bars", "chain_link")):
                continue
            for n, g in enumerate(lines(LineString(w.pts).intersection(self.region))):
                t = rt if kind == "retaining_wall" else gt
                nb = [t.geometries[j] for j in t.query(g, predicate="dwithin", distance=3)]
                if nb and g.intersection(shapely.union_all(nb).buffer(3)).length > 0.4 * g.length:
                    continue
                add(self.polyline(f"w{wid}" + (f".{n}" if n else ""), kind, w.tags.get("fence_type") or kind, g, inum(w.tags.get("layer")), self.along(g, 0), source="osm"), g)

    # ---- structures -----------------------------------------------------------------------
    def lift_evidence(self, g):
        """Lifts and ramps mapped in OSM on or beside a footbridge outline."""
        if not hasattr(self, "_lifts"):
            L = [Point(x, z) for x, z, t in self.osm.nodes.values() if t.get("highway") == "elevator" and t.get("access") not in ("private", "no")]
            L += [Point(w.pts[0]) for w in self.osm.ways.values() if w.tags.get("highway") == "elevator"]
            self._lifts = (L, T(L))
            self._tags = {f"w{k}": w.tags for k, w in self.osm.ways.items() if "highway" in w.tags}
        L, tr = self._lifts
        lifts = [[r2(L[j].x), r2(L[j].y)] for j in sorted(tr.query(g, predicate="dwithin", distance=8).tolist())]
        ev = {"lifts": lifts, "ramp": False, "wc": set(), "names": Counter(), "covered": False, "steps": 0}
        buf = g.buffer(5)
        for j in self.walk_tree.query(buf, predicate="intersects").tolist():
            w, wg = self.walks[j], self.walk_geoms[j]
            t = self._tags.get(w["way"], {})
            inside = wg.intersection(buf).length
            if w.get("bridge") or w.get("tunnel"):
                if inside > 5:
                    if t.get("wheelchair"): ev["wc"].add(t["wheelchair"])
                    nm = t.get("bridge:name") or w.get("name")
                    if nm and len(nm) > 2: ev["names"][nm] += inside
                    ev["covered"] |= bool(w.get("covered"))
            elif t.get("ramp") == "yes" or (w["class"] == "footway" and w.get("incline") and inside > 8 and not w.get("subtype")) or t.get("ramp:wheelchair") == "yes":
                ev["ramp"] = True
            if w["class"] == "steps":
                ev["steps"] += 1
        return ev

    def overhead_level(self, g, default):
        ls = []
        for i in self.net.tree.query(g, predicate="intersects").tolist():
            e = self.net.edges[i]
            ok = e["bridge"] if default >= 0 else (e["tunnel"] or e["layer"] < 0)
            if ok:
                ov = self.net.geoms[i].intersection(g).length
                if ov > 8:
                    ls.append((i, ov))
        return sorted(ls, key=lambda q: -q[1])

    def structures(self):
        out = []
        for id, g, a in self.clip_polys("CoveredLinkWay", "cl"):
            c, u, L, W = oriented(g)
            p = g.representative_point()
            out.append(self.area(id, "linkway", "covered_linkway", g, 0, self.match(p.x, p.y, 0, r=80),
                                 length=round(L, 1), width=round(min(W, 2 * g.area / max(g.length, 1e-9) * 1.05), 1)))
        pob = []
        for id, g, a in self.clip_polys("PedestrainOverheadbridge_UnderPass", "ob", 2):
            pob.append(g)
            kind, sub, lev = self.decode("PedestrainOverheadbridge_UnderPass", C.PED_BRIDGE, a.get("TYP_CD")) or ("overhead_bridge", "unknown", 1)
            ev = self.lift_evidence(g)
            lift, lsrc = yn(a.get("LIFT_IND")), "lta"
            if lift is None:
                if ev["lifts"]:
                    lift, lsrc = True, "osm"
                elif ev["wc"] == {"no"}:
                    lift, lsrc = False, "osm"
                else:
                    lsrc = None
            c = g.centroid
            i = self.match(c.x, c.y, 0, a.get("RD_CD"), r=80, service_penalty=8)
            cov = yn(a.get("SHLTR_IND"))
            out.append(self.area(id, kind, sub, g, lev, i, ref=clean(a.get("BRDG_NUM")),
                                 name=ev["names"].most_common(1)[0][0] if ev["names"] else None,
                                 covered=cov, clearance=clearance(a.get("MIN_HT_NUM")), lift=lift, liftSource=lsrc,
                                 lifts=ev["lifts"] or None, ramp=True if ev["ramp"] else None,
                                 wheelchair=sorted(ev["wc"])[0] if ev["wc"] else None,
                                 cycleRamp=True if yn(a.get("BCYL_WHL_R")) else None))
        # OSM footbridges over roads that LTA does not list
        pt_ = T(pob)
        groups = defaultdict(list)
        for w, g in zip(self.walks, self.walk_geoms):
            if w.get("bridge") and w["class"] != "steps":
                groups[(w["way"])].append((w, g))
        for way, items in sorted(groups.items()):
            w = items[0][0]
            g = shapely.line_merge(MultiLineString([x for _, x in items])) if len(items) > 1 else items[0][1]
            if g.geom_type != "LineString" or not 12 <= g.length <= 150 or not self.region.contains(g):
                continue
            if any(pob[j].buffer(6).intersection(g).length > 0.3 * g.length for j in pt_.query(g, predicate="dwithin", distance=6)):
                continue
            if (w["layer"] or 0) < 1:
                continue
            crossed = [i for i in self.net.tree.query(g, predicate="intersects").tolist()
                       if self.net.edges[i]["class"] != "service" and not self.net.edges[i]["tunnel"]
                       and (not self.net.edges[i]["bridge"] or self.net.edges[i]["layer"] < w["layer"])]
            if not crossed:
                continue
            ev = self.lift_evidence(g.buffer(8))
            lift = True if ev["lifts"] else (False if ev["wc"] == {"no"} else None)
            i = max(crossed, key=lambda i: self.net.edges[i]["width"])
            out.append(self.polyline(way, "overhead_bridge", "overhead_bridge", g, 1, i, source="osm", width=max(w["width"], 2.5), name=w.get("name"),
                                     covered=True if w.get("covered") else None, lift=lift, liftSource="osm" if lift is not None else None,
                                     lifts=ev["lifts"] or None, ramp=True if ev["ramp"] else None))
        for id, g, a in self.clip_polys("VehicleBridge_FlyOver_Underpass", "vb", 1.0):
            kind, lev = self.decode("VehicleBridge_FlyOver_Underpass", C.VEH_BRIDGE, a.get("TYP_CD")) or ("vehicle_bridge", 0)
            name = clean(a.get("STRUC_NAM"))
            if kind == "culvert":
                c = g.centroid
                out.append(self.area(id, kind, kind, g, 0, self.match(c.x, c.y, 0, a.get("RD_CD"), r=40, service_penalty=0)))
                continue
            members = self.overhead_level(g, 1 if kind in ("flyover", "vehicle_bridge") else -1)
            if members:
                i = members[0][0]
                ids = [self.net.id(m) for m, _ in members]
                if kind == "vehicle_bridge":
                    up = Counter()
                    for m, ov in members:
                        up[max(0, self.net.level[m])] += ov
                    high = sum(v for k, v in up.items() if k > 0)
                    if high > up[0]:
                        lev = max((k for k in up if k > 0), key=up.get)
                if not name:
                    nm = Counter()
                    for m, ov in members:
                        e = self.net.edges[m]
                        if e.get("name"): nm[e["name"]] += ov
                        wid = e["way"][1:]
                        w = self.osm.ways.get(int(wid)) if wid.isdigit() else None
                        bn = w and (w.tags.get("bridge:name") or w.tags.get("tunnel:name"))
                        if bn: nm[bn] += ov * 10
                    name = nm.most_common(1)[0][0] if nm else None
            else:
                c = g.representative_point()
                i, ids = self.match(c.x, c.y, lev, r=80), None
            out.append(self.area(id, kind, kind, g, lev, i, tol=0.25, name=name.title() if name and name.isupper() else name,
                                 clearance=clearance(a.get("MIN_HT_NUM")), edges=ids))
        gan = []
        for id, g, a, _ in self.clip_lines("ERPGantry", "gt"):
            code = a.get("TYP_CD")
            sub = self.decode("ERPGantry", C.GANTRY, code) or "unknown"
            lev, _ = self.level("ERPGantry", a)
            gan.append(g)
            crossed = [i for i in self.net.tree.query(g, predicate="intersects").tolist()
                       if sign(self.net.level[i]) == sign(lev) and self.net.edges[i]["class"] != "service"]
            i = self.across(g, lev, a.get("RD_CD"))
            out.append(self.polyline(id, "gantry", sub, g, lev, i, code=code, ref=clean(a.get("GNTRY_NUM")),
                                     clearance=clearance(a.get("MIN_HT_NUM")), heading=self.span_heading(g, i),
                                     edges=[self.net.id(k) for k in sorted(crossed)] if len(crossed) > 1 else None))
        gt = T(gan)
        for nid, (x, z, t) in sorted(self.osm.nodes.items()):
            if t.get("highway") != "toll_gantry" or not self.cov.contains(x, z) or len(gt.query(Point(x, z), predicate="dwithin", distance=30)):
                continue
            hits = self.net.near(Point(x, z), 1)
            if not hits:
                continue
            i = hits[0][1]
            tg = self.net.tangent(i, self.net.project(i, x, z)[0]); n = np.array([tg[1], -tg[0]]) * (self.net.edges[i]["width"] / 2 + 1)
            g = LineString([(x + n[0], z + n[1]), (x - n[0], z - n[1])])
            out.append(self.polyline(f"n{nid}", "gantry", "erp", g, self.net.level[i], i, source="osm", heading=self.span_heading(g, i), estimated=True))
        return [o for o in out if o]

    def span_heading(self, g, i):
        """Direction the gantry's sign face looks: against traffic, square to the span."""
        if i is None:
            return None
        x, z = mid(g)
        f = self.net.flow(i, x, z)
        c = shapely.get_coordinates(g)
        u = c[-1] - c[0]
        n = np.array([-u[1], u[0]])
        if n @ f > 0:
            n = -n
        return wrap(heading_of(*n))

    # ---- paths ----------------------------------------------------------------------------
    def paths(self):
        out = []
        link = T([g for _, g, _ in self.lta.get("CoveredLinkWay", [])])
        for id, g, a, _ in self.clip_lines("CyclingPath", "cp"):
            lev, _ = self.level("CyclingPath", a)
            shared = yn(a.get("IS_SHARING"))
            ow = a.get("ONEWAY")
            if ow == "TF":
                g = shapely.reverse(g)
            w = a.get("WIDTH") or None
            mat = a.get("TYP_MATERI")
            surf = self.decode("CyclingPath.material", C.CYCLE_SURFACE, mat) if mat else None
            out.append(self.polyline(id, "cycling_path", "shared" if shared else "dedicated", g, lev, self.along(g, lev),
                                     width=r2(w or 2.0), widthSource="measured" if w else "estimated",
                                     oneway=1 if ow in ("FT", "TF") else 0, surface=surf, surfaceCode=mat,
                                     speedLimit=(a.get("SPEED") or None), name=a.get("Name") or CYCLING_REGIONS.get(a.get("CYL_PATH_C"))))
        for id, g, a, _ in self.clip_lines("Footpath", "fp"):
            i = self.along(g, 0, r=40, service_penalty=4)
            nb = [link.geometries[j] for j in link.query(g, predicate="intersects")]
            cov = g.intersection(shapely.union_all(nb).buffer(0.5)).length / g.length if nb else 0
            out.append(self.polyline(id, "footpath", "covered" if cov > 0.5 else "footpath", g, 0, i, width=1.8, widthSource="estimated"))
        return [o for o in out if o]
