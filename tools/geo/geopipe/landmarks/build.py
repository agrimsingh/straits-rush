"""Resolve curated catalogue records into world-frame landmark sites."""
import numpy as np
import shapely
from shapely.geometry import Point, LineString, box as rect
from shapely import affinity
from shapely.ops import nearest_points

from ..common import r2, line, shape, unshape, num, polys
from ..frame import to_xz, tile_id
from .geom import heading_of, obb_frame, fit_box, snap_bearing, obb_json, merge, chain, bearing_between, principal_bearing, centreline

DEFAULT_GROUND = 4.0
# published vs measured tolerance before a discrepancy is reported
REPLACES = ("bridges", "water", "piers", "ground")
WATER_Y = 1.0
TOL = {"height": 0.12, "length": 0.15, "width": 0.2, "storeys": 0.1}


def walk(recs):
    for r in recs:
        yield r
        yield from walk(r.get("subsites", []))


def tree_ids(r, key):
    return list(dict.fromkeys([*r.get(key, []), *(i for s in r.get("subsites", []) for i in tree_ids(s, key))]))


def osm_ids(recs, base):
    need = set()
    for r in walk(recs):
        for i in sum((r.get(k, []) for k in ("osm", "anchorOsm", "frameOsm", "obbOsm")), []):
            if i not in base.items or i[0] == "n":
                need.add(i)
        need.update(r.get("axisOsm", []))
    return need


class Resolver:
    def __init__(self, base, extra, ground=None):
        self.base, self.extra, self.ground = base, extra, ground
        self.missing = []

    def geom(self, i):
        if i in self.base.items:
            return unshape(self.base.items[i]).buffer(0)
        if i in self.base.parts:
            return unshape(self.base.parts[i][1]).buffer(0)
        e = self.extra.get(i)
        if e:
            return e.get("geom") or e.get("line")
        self.missing.append(i)
        return None

    def geoms(self, ids):
        return [g for g in map(self.geom, ids) if g is not None]

    def union(self, ids):
        return shapely.union_all(self.geoms(ids))

    def bldg(self, i):
        if i in self.base.buildings:
            return i
        return self.base.parts[i][0]["id"] if i in self.base.parts else None

    def street_bearing(self, name, at):
        """Bearing from a point to the nearest point of a named street, or to a [lat, lon] target."""
        if isinstance(name, list):
            return bearing_between(at, to_xz(name[1], name[0]))
        c, gs = Point(at), self.base.streets.get(name)
        if not gs:
            return None
        p = nearest_points(min(gs, key=c.distance), c)[0]
        return bearing_between(at, (p.x, p.y))

    def slab(self, g, cut):
        """Slice of g between two distances (m) measured inward from its end that faces `bearing`."""
        b, lo, hi = cut["bearing"], cut.get("from", 0), cut.get("to", 1e4)
        cx, cz, L, W, _ = fit_box(g, b)
        end = L / 2
        lo, hi = (lo if lo > 0 else -1), min(hi, L + 1)
        # north-up local frame, then rotate clockwise in x/z
        s = affinity.rotate(rect(-W, end - hi, W, end - lo), -b, origin=(0, 0))
        return g.intersection(affinity.translate(affinity.scale(s, 1, -1, origin=(0, 0)), cx, cz))

    def replaced(self, r, ids, foot):
        out = {k: [] for k in REPLACES}
        for i in ids + tree_ids(r, "alsoReplace"):
            for k in REPLACES:
                if i in self.base.layers.get(k, ()) and i not in out[k]:
                    out[k].append(i)
        if r.get("kind") == "bridge" or any(s.get("kind") == "bridge" for s in r.get("subsites", [])):
            near = foot.buffer(6)
            ways = set(tree_ids(r, "axisOsm") + tree_ids(r, "alsoReplace"))
            whole = any(q.get("kind") == "bridge" and q.get("axisCentreline") for q in walk([r]))
            for w, es in self.base.bridge_lines.items():
                if w in ways:
                    out["bridges"] += [e["id"] for e in es]
                elif whole:
                    # centre-line bridges own the line items running inside their outline
                    out["bridges"] += [e["id"] for e in es
                                       if near.covers(Point(e["points"][len(e["points"]) // 2][:2]))
                                       and LineString([p[:2] for p in e["points"]]).within(near)]
        return out

    def shaft(self, ids):
        """Outline of the tall mass of a tower, ignoring podium and crown slivers."""
        ps = [p for i in ids if i in self.base.buildings for p in self.base.buildings[i]["parts"]]
        if not ps:
            return None
        top = max(p["height"] for p in ps)
        gs = [unshape(p).buffer(0) for p in ps if p["height"] >= 0.6 * top and (p["minHeight"] or 0) <= 0.6 * top]
        gs = [g for g in gs if g.area > 60]
        if not gs:
            return None
        u = max(polys(shapely.union_all(gs).buffer(1.0)), key=lambda g: g.area).buffer(-1.0)
        return u

    def measure(self, r, ids, box, axis):
        m, hs, lv = {}, [], []
        for i in r.get("measureOsm", ids):
            b = self.base.buildings.get(i) or (self.base.parts.get(i) or (None, None))[1]
            if b:
                hs.append((b["height"], "estimated" if b["heightSource"] == "estimated" else "osm"))
                if b.get("levels"):
                    lv.append(int(b["levels"]))
            elif i in self.extra and num(self.extra[i]["tags"].get("height")):
                hs.append((num(self.extra[i]["tags"]["height"]), "osm"))
        if hs:
            h, src = max(hs)
            m["height"] = (h, src)
        if lv:
            m["storeys"] = (max(lv), "osm")
        skip = set(r.get("skipMeasure", []))
        L, W = max(box[2], box[3]), min(box[2], box[3])
        if ids or r.get("obbOsm"):
            if "length" not in skip:
                m["length"] = (round(axis.length if axis is not None else L, 1), "osm")
            if "width" not in skip:
                m["width"] = (round(W, 1), "osm")
        elif axis is not None:
            m["length"] = (round(axis.length, 1), "osm")
        return {k: v for k, v in m.items() if k not in skip}

    def site(self, r, parent=None, root=None):
        root = root or r["id"]
        all_ids = tree_ids(r, "osm")
        ids = all_ids
        dims = dict(r.get("dimensions", {}))
        axis = None
        segs = []
        for i in r.get("axisOsm", []):
            e = self.extra.get(i)
            if not e or "line" not in e:
                self.missing.append(i)
                continue
            c = list(e["line"].coords)
            segs.append(c[slice(*r["axisSlice"])] if "axisSlice" in r else c)
        if segs:
            axis = chain(segs, r.get("facing"))
        rad = r.get("radius", 1.5)
        point_like = "radius" in r
        if axis is not None and not ids:
            pieces = [axis.buffer(r.get("bufferWidth", dims.get("width", 6)) / 2, cap_style="flat")]
        else:
            pieces = [g.centroid.buffer(rad, 6) if point_like or g.geom_type == "Point" else g for g in self.geoms(ids)]
            if "carve" in r:
                pieces = [self.slab(g, r["carve"]) for g in pieces]
            pieces = [g for g in pieces if g.area > 0]
        cl = {}
        if r.get("clusters"):
            for sb in r["subsites"]:
                if "cluster" in sb:
                    cl.setdefault(sb["cluster"], []).append(self.union(sb["osm"]).centroid.buffer(sb.get("radius", 1.5)))
            pieces = [shapely.union_all(v).convex_hull for v in cl.values()]
        if not pieces:
            pieces = [Point(to_xz(r["lon"], r["lat"])).buffer(rad, 6)]
        ps = merge(pieces, r.get("join", 2.0), r.get("hull", False))
        extent = self.union(r["obbOsm"]) if r.get("obbOsm") else shapely.union_all(ps)
        if r.get("obbCluster"):
            extent = shapely.union_all(cl[r["obbCluster"]]).convex_hull
        if r.get("obbOwn"):
            extent = shapely.union_all([self.geom(i).centroid.buffer(rad, 6) for i in r["osm"]])
        if r.get("shaft"):
            extent = self.shaft(r.get("shaftOsm", ids)) or extent
        if r.get("axisCentreline"):
            axis = centreline(extent, r.get("facing"))

        frame_g = self.union(r["frameOsm"]) if r.get("frameOsm") else extent
        frame = (lambda g: fit_box(g, principal_bearing(g))) if r.get("majorAxis") else obb_frame
        if "pin" in r:
            at = to_xz(r["pin"][1], r["pin"][0])
        elif r.get("anchorOsm") and self.geoms(r["anchorOsm"]):
            c = self.union(r["anchorOsm"]).centroid
            at = (c.x, c.y)
        elif axis is not None:
            c = axis.interpolate(0.5, normalized=True)
            at = (c.x, c.y)
        elif r.get("anchor") == "centroid":
            c = frame_g.centroid
            at = (c.x, c.y)
        else:
            at = frame(frame_g)[:2]

        target = r.get("facing", parent["bearingDeg"] if parent else 0.0)
        if r.get("faceStreet"):
            t = self.street_bearing(r["faceStreet"], at)
            target = target if t is None else t
        snap = r.get("snap", 0 if point_like else 90.0)
        if axis is not None and snap:
            front = bearing_between(axis.coords[0], axis.coords[-1])
        elif snap:
            front = snap_bearing(target, frame(frame_g)[4], snap)
        else:
            front = target % 360
        box = fit_box(extent, front) if r.get("obbAligned") else fit_box(extent, front) if point_like else frame(extent)

        up = parent or {}
        kind = r.get("kind", up.get("kind", "landmark"))
        ax = line(axis.coords) if axis is not None else None
        y, ysrc = None, "estimated"
        if parent:
            y, ysrc = parent["_y"], parent["anchorYSource"]
        elif self.ground:
            # same probes as geopipe.assemble.seat; bridges use the bank level at either end
            probes = [ax[0], ax[-1]] if ax and kind == "bridge" else [(r2(at[0]), r2(at[1]))]
            ys = [v for v in (self.ground(root, *p) for p in probes) if v is not None]
            if ys:
                y = float(np.mean(ys))
                ysrc = "terrain"
        if y is None:
            y = DEFAULT_GROUND
        if "deckAboveWater" in r:
            dims["deckHeight"] = round(r["deckAboveWater"] + WATER_Y - y, 1)
        meas = self.measure(r, ids, box, axis)
        over = r.get("dsrc", {})
        d, dsrc, disc = {}, {}, []
        for k in ("height", "length", "width", "storeys"):
            v, m = dims.pop(k, None), meas.get(k)
            if v is not None:
                d[k], dsrc[k] = v, over.get(k, "published")
                if m and abs(v - m[0]) > max(TOL[k] * m[0], 1.0 if k == "storeys" else 1.5):
                    disc.append(f"{k}: {dsrc[k]} {v:g} vs {m[1]} {m[0]:g}")
            elif m:
                d[k], dsrc[k] = m
            else:
                d[k] = None
        for k, v in dims.items():
            d[k] = v
            if v is not None:
                dsrc[k] = over.get(k, "published")

        out = {"id": r["id"], "name": r["name"], "kind": kind, "district": r.get("district", up.get("district")),
               "tier": r.get("tier", up.get("tier"))}
        if "group" in r or "group" in up:
            out["group"] = r.get("group", up.get("group"))
        out["status"] = r.get("status", up.get("status", "built"))
        out["buildings"] = list(dict.fromkeys(b for b in map(self.bldg, all_ids) if b))
        parts = list(dict.fromkeys(i for i in all_ids if i in self.base.parts and i not in self.base.buildings
                                   and self.base.parts[i][0]["id"] not in all_ids))
        if parts:
            out["parts"] = parts
        for k, v in self.replaced(r, all_ids, shapely.union_all(ps)).items():
            if v:
                out[k] = v
        out.update(shape(ps[0]))
        if len(ps) > 1:
            out["extraFootprints"] = [shape(p) for p in ps[1:]]
        out.update({
            "tile": tile_id(*at),
            "anchor": {"x": r2(at[0]), "z": r2(at[1]), "y": r2(y)}, "anchorYSource": ysrc,
            "heading": round(heading_of(front), 4), "bearingDeg": round(front, 1) % 360,
            "front": r.get("front", up.get("front", "")),
            "obb": obb_json(float(box[0]), float(box[1]), box[2], box[3], box[4], front),
            "dimensions": d, "dimensionSources": dsrc,
            "axis": ax, "_y": y,
        })
        out["subsites"] = [self.site(s, out, root) for s in r.get("subsites", [])]
        del out["_y"]
        out.update({
            "year": r.get("year", up.get("year")),
            "architect": r.get("architect", up.get("architect")),
            "interior": bool(r.get("interior", False)),
            "wikidata": r.get("wikidata"),
            "osm": all_ids + [i for i in r.get("axisOsm", []) if i not in all_ids],
            "refs": r.get("refs", []),
            "confidence": r.get("confidence", up.get("confidence", "medium")),
            "discrepancies": r.get("discrepancies", []) + disc,
            "notes": r.get("notes", ""),
        })
        return out
