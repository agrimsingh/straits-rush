"""green.json: v0 areas enriched, plus NParks / URA / ecosystem-map areas."""
import json, re, zlib
from pathlib import Path

import numpy as np
import shapely
from rasterio.features import shapes
from scipy import ndimage as nd
from shapely.geometry import shape as gj_shape, Point

from ..common import line, polys, lines, r2
from ..frame import to_xz
from ..surfaces import poly_items
from .grid import blocks
from .site import Index, valid

PAL = json.loads((Path(__file__).parent / "palette.json").read_text())
ABBR = {"PK": "Park", "PG": "Playground", "RD": "Road", "AVE": "Avenue", "DR": "Drive", "OS": "Open Space", "LN": "Lane", "BLK": "Blk"}
ACCESS = {"yes": "public", "permissive": "public", "designated": "public", "private": "private", "no": "restricted",
          "customers": "restricted", "permit": "restricted", "military": "restricted", "unknown": None}


def pretty(n):
    if not n:
        return None
    n = n.strip()
    if n != n.upper():
        return n
    w = [ABBR.get(t) or (t.title() if t not in ("HDB", "JLG:") else t) for t in n.split()]
    return re.sub(r"(?<=\s)(And|Of|At|The|To)\b", lambda m: m.group(0).lower(), " ".join(w)).replace("Macritchie", "MacRitchie")


def anchored(rows, cov):
    for r in rows:
        x, z = to_xz(r["lon"], r["lat"])
        if cov.grow(r["radius"]).contains(x, z):
            yield {**r, "x": x, "z": z}


def gid(prefix, g):
    """Stable id from location."""
    p = g.representative_point()
    return f"{prefix}{int(round(p.x)) + 50000:05x}{int(round(p.y)) + 50000:05x}"


class Green:
    def __init__(self, site, can, dgs):
        self.site, self.can, self.dgs = site, can, dgs
        self.items, self.geoms, self.zones, self.routes = [], [], [], []
        self.used = set()
        osm = {a.id: a.tags for a in site.osm.areas}
        self.tags = osm
        self.acc_over = list(anchored(PAL["access"], site.cov))
        mil = [a.geom for a in site.osm.areas if a.tags.get("landuse") == "military"]
        res = [a.geom for a in site.osm.areas if a.tags.get("landuse") == "residential" or (a.tags.get("amenity") in ("school",))]
        com = [a.geom for a in site.osm.areas if a.tags.get("landuse") in ("commercial", "retail", "industrial")]
        hb = shapely.points([b["centroid"] for b in site.buildings if b.get("use") == "residential:HDB" and b.get("centroid")] or [(-1e9, -1e9)])
        ridx = Index(res)
        hit = set(ridx.tree.query(hb, predicate="intersects")[1].tolist()) if res else set()
        self.hdb = Index([res[i] for i in hit])
        self.zones_idx = [(Index(mil), "restricted"), (Index(res), "residents"), (Index(com), "private")]
        self.idx0 = Index([valid(shapely.Polygon(i["footprint"], i["holes"])) for i in site.green0])
        self.parks0 = [g for i, g in zip(site.green0, self.idx0.geoms) if i["kind"] not in ("pitch", "playground")]
        self.taken = list(self.parks0)
        self.taken_idx = Index(self.taken)
        self.build()

    # ---------- helpers
    def access(self, it, g):
        t = self.tags.get(it["id"].split(".")[0], {})
        for r in self.acc_over:
            if r["area"] == it.get("name") and g.distance(Point(r["x"], r["z"])) < r["radius"]:
                return r["access"], "curated"
        a = ACCESS.get(t.get("access"))
        if a:
            return a, "osm"
        if t.get("fee") == "yes":
            return "paid", "osm"
        if it.get("source", "osm") in ("nparks", "ura"):
            return "public", "estimated"
        if t.get("garden:type") == "residential" or t.get("garden:type") == "roof_garden":
            return "residents" if t["garden:type"] == "residential" else "private", "estimated"
        p = shapely.points([tuple(g.representative_point().coords[0])])
        for idx, a in self.zones_idx:
            if idx.hit(p)[0]:
                if a == "residents" and self.hdb.hit(p)[0]:
                    return "public", "estimated"
                return a, "estimated"
        if it["kind"] == "golf":
            return "paid", "estimated"
        if it["kind"] == "pitch":
            return ("public" if it.get("name") == "Padang" else "restricted"), "estimated"
        return "public", "estimated"

    def add(self, it, g, source, cls=None, estimated=False, **extra):
        if it["id"] in self.used:
            k = 1
            while f"{it['id']}~{k}" in self.used:
                k += 1
            it["id"] = f"{it['id']}~{k}"
        self.used.add(it["id"])
        c, hm, low = self.can.cover_in(g)
        it.update(canopyCover=round(c, 3), source=source)
        it["access"], it["accessSource"] = self.access(it, g)
        it.update(designation=cls, canopyHeight=round(hm, 1), lowVegCover=round(low, 3), estimated=estimated)
        it.update(extra)
        self.items.append(it)
        self.geoms.append(g)
        return it

    def new(self, fid, g, kind, name, source, cls=None, min_area=20, estimated=False, simp=0.3, **extra):
        g = g.intersection(self.site.region)
        out = []
        for it in poly_items(fid, g.simplify(simp), None, min_area, kind=kind, name=name, names={}, layer=0, sport=None, surface=None):
            if len(it["footprint"]) < 3:
                continue
            out.append(self.add(it, valid(shapely.Polygon(it["footprint"], it["holes"])), source, cls, estimated, **extra))
        return out

    def take(self, g):
        self.taken.append(g)
        self.taken_idx = Index(self.taken)

    def clean(self, g, open_m=1.0):
        """Remove roads, buildings, water and land already covered."""
        idx = self.site.idx
        g = g.intersection(self.site.region)
        if g.is_empty:
            return g
        g = g.intersection(idx["land"].union_in(g))
        for k in ("building", "road", "water", "hard"):
            if g.is_empty:
                return g
            g = g.difference(idx[k].union_in(g))
        if g.is_empty:
            return g
        g = g.difference(self.taken_idx.union_in(g))
        return g.buffer(-open_m, quad_segs=2).buffer(open_m, quad_segs=2) if open_m else g

    def overlap(self, g, kinds=("park", "garden", "grass", "wood", "meadow")):
        hits = []
        for i in self.idx0.tree.query(g, predicate="intersects") if len(self.idx0.geoms) else []:
            if self.site.green0[i]["kind"] in kinds:
                hits.append((g.intersection(self.idx0.geoms[i]).area, int(i)))
        return sorted(hits, reverse=True)

    # ---------- build
    def prune(self, threshold=0.25):
        """Drop inferred areas that recent NDVI shows to be bare. Runs after placement so ids stay put."""
        keep = [k for k, (it, g) in enumerate(zip(self.items, self.geoms))
                if it["source"] == "osm" or self.can.ndvi is None or self.can.mean_ndvi(g) >= threshold]
        n = len(self.items) - len(keep)
        self.items, self.geoms = [self.items[k] for k in keep], [self.geoms[k] for k in keep]
        return n

    def build(self):
        s = self.site
        for it, g in zip(s.green0, self.idx0.geoms):
            t = self.tags.get(it["id"].split(".")[0], {})
            cls = "mangrove" if t.get("wetland") == "mangrove" else "nature-reserve" if t.get("leisure") == "nature_reserve" else \
                "scrub" if it["kind"] == "scrub" else None
            self.add(dict(it), g, "osm", cls)
            if cls == "mangrove":
                self.can.mangrove |= s.g.mask([g])

        for p, g in self.dgs.get("parks", []):
            raw = (p.get("NAME") or "").strip()
            if re.search(r"WORKSITE|NURSERY", raw):
                continue
            name = pretty(raw)
            reserve = str(p.get("N_RESERVE")) in ("1", "Y", "Yes") or "RESERVE" in raw
            nature = "NATURE" in raw or "RESERVE" in raw
            cls = "nature-reserve" if reserve else "nature-park" if nature else "park"
            gc = g.intersection(s.region)
            if gc.area < 50:
                continue
            hits = self.overlap(gc)
            named = [i for a, i in hits if s.green0[i]["kind"] == "park" and a > 0.5 * min(gc.area, self.idx0.geoms[i].area)]
            if hits and sum(a for a, _ in hits) > 0.6 * gc.area and named:
                for i in named:
                    self.items[i].update(designation=cls, manager="NParks")
                    if not self.items[i]["name"]:
                        self.items[i]["altName"] = name
                continue
            rest = self.clean(gc)
            if rest.area < 150:
                continue
            kind = "wood" if nature and self.can.cover_in(rest)[0] > 0.5 else "park"
            if re.search(r"\bPG$", raw):
                kind = "playground"
            self.new(f"np{p.get('OBJECTID_1', p.get('OBJECTID'))}", rest, kind, name, "nparks", cls, 100, manager="NParks")
            self.take(rest)

        for p, g in self.dgs.get("nature", []):
            c = (p.get("CLASSIFCTN") or "NATURE AREA").upper()
            cls = "nature-reserve" if "RESERVE" in c else "national-park" if "NATIONAL" in c else "nature-area"
            gc = g.intersection(s.region)
            if gc.area < 200 or "MARINE" in c and gc.intersection(s.idx["land"].union_in(gc)).area < 500:
                continue
            label = {"nature-reserve": "Nature Reserve", "national-park": "National Park", "nature-area": "Nature Area"}[cls]
            hits = self.overlap(gc)
            nm = next((s.green0[i]["name"] for a, i in hits if s.green0[i]["name"] and a > 0.4 * gc.area), None)
            for a, i in hits:
                if a > 0.5 * self.idx0.geoms[i].area:
                    self.items[i]["designation"] = cls
            self.zone(f"nat{p.get('OBJECTID')}", gc, cls, nm or label, "ura")
            rest = self.clean(gc, 2)
            keep = shapely.union_all([q for q in polys(rest, 300) if sum(self.can.cover_in(q)[::2]) > 0.4])
            if not keep.is_empty:
                est = "wood" if self.can.cover_in(keep)[0] > 0.5 else "park"
                self.new(f"ura-na{p.get('OBJECTID')}", keep, est, nm, "ura", cls, 300, simp=0.8)
                self.take(keep)

        for p, g in self.dgs.get("heritageroads", []):
            rest = self.clean(g, 0.7)
            if rest.area > 50:
                self.new(f"hr{p.get('OBJECTID')}", rest, "wood", f"{pretty(p.get('ROAD_NM'))} Heritage Road Green Buffer", "nparks", "heritage-road", 50)
                self.take(rest)

        for p, g in self.dgs.get("tca", []):
            gc = g.intersection(s.region)
            if gc.area > 100:
                self.zone(f"tca{p.get('OBJECTID')}", gc, "tree-conservation-area", p.get("NAME"), "nparks")

        self.corridor("pcn", "park-connector", "nparks", 8.0, lambda p: (p.get("PARK") or "").strip(), lambda p: p.get("PCN_LOOP"))
        self.corridor("natureways", "nature-way", "nparks", 0.0, lambda p: (p.get("NAME") or "").strip(), lambda p: None)

        # URA planned parks: keep only what is vegetated today
        for p, g in self.dgs.get("uraparks", []):
            if p.get("PRP_STATUS") == "INTERIM":
                continue
            gc = g.intersection(s.region)
            if gc.area < 250 or sum(a for a, _ in self.overlap(gc)) > 0.5 * gc.area:
                continue
            rest = self.clean(gc, 1.5)
            for q in polys(rest, 250):
                c, _, low = self.can.cover_in(q)
                if c + low < 0.35 and c < 0.2:
                    continue
                self.new(f"ura{p.get('OBJECTID')}", q, "park" if c > 0.15 else "grass", None, "ura", "open-space", 200, simp=0.6)
                self.take(q)
        self.derived()
        for z in self.zones:
            zg = shapely.Polygon(z["footprint"], z["holes"]).buffer(0)
            for it, g in zip(self.items, self.geoms):
                if zg.contains(g.representative_point()):
                    it.setdefault("zones", []).append(z["id"])

    def zone(self, fid, g, kind, name, source):
        for it in poly_items(fid, g.simplify(1.0), None, 100, kind=kind, name=name):
            gg = valid(shapely.Polygon(it["footprint"], it["holes"]))
            self.zones.append({**it, "canopyCover": round(self.can.cover_in(gg)[0], 3), "source": source, "access": "mixed" if kind == "tree-conservation-area" else "public"})

    def corridor(self, key, kind, source, reach, namef, groupf):
        groups = {}
        for p, g in self.dgs.get(key, []):
            groups.setdefault((namef(p), groupf(p)), []).extend(lines(g))
        s = self.site
        for (name, grp), ls in sorted(groups.items(), key=lambda kv: kv[0][0]):
            merged = shapely.line_merge(shapely.MultiLineString(ls))
            inner = lines(merged.intersection(s.region))
            if not inner:
                continue
            slug = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-") or str(zlib.crc32(str(ls[0].coords[0]).encode()))
            for i, l in enumerate(inner):
                if l.length < 5:
                    continue
                c = self.can.cover_in(l.buffer(8, quad_segs=2))[0]
                self.routes.append({"id": f"{key}-{slug}" + (f".{i}" if i else ""), "kind": kind, "name": name or None,
                                    "group": grp, "points": line(l.simplify(0.5).coords), "length": r2(l.length),
                                    "canopyCover": round(c, 3), "source": source, "access": "public"})
            if reach:
                strip = self.clean(shapely.union_all([l.buffer(reach, quad_segs=2) for l in inner]), 1.2)
                strip = strip.difference(self.plaza().union_in(strip)) if not strip.is_empty else strip
                keep = [q for q in polys(strip, 80) if sum(self.can.cover_in(q)[::2]) > 0.35]
                if keep:
                    u = shapely.union_all(keep)
                    self.new(f"{key}-{slug}", u, "grass", name or "Park connector", source, kind, 80, True, 0.6)
                    self.take(u)

    def plaza(self):
        if not hasattr(self, "_plaza"):
            self._plaza = Index(self.site.hard["plaza"])
        return self._plaza

    def derived(self):
        """Unmapped vegetation patches from the fused canopy and ecosystem map."""
        s, can = self.site, self.can
        k = 2
        g2 = s.g2
        frac = lambda m: blocks(m, k).mean((1, 3))
        covered = g2.mask(self.taken)
        ok = (frac(s.free & ~s.m_plaza) > 0.99) & ~covered
        tree = frac(can.mask) >= 0.5
        veg = tree | (frac(can.low) >= 0.5)
        veg = nd.binary_closing(veg, iterations=2) & ok
        veg = nd.binary_opening(veg, iterations=3) & ok
        mang = (frac(can.mangrove) >= 0.5) & ~g2.mask([g for it, g in zip(self.items, self.geoms) if it["designation"] == "mangrove"])
        mang = nd.binary_opening(mang, iterations=1)
        cls = can.ncs[::2, ::2]
        for kind, m, mn in (("wetland", mang, 400), (None, veg & ~mang, 600)):
            lab, n = nd.label(m)
            if not n:
                continue
            rr = np.arange(1, n + 1)
            area = np.bincount(lab.ravel(), minlength=n + 1)[1:] * 4
            cc = np.asarray(nd.mean(tree.astype(np.float32), lab, rr))
            unm = np.asarray(nd.mean(np.isin(cls, (4, 5)).astype(np.float32), lab, rr))
            lab[np.concatenate([[True], area < mn])[lab]] = 0
            for geom, v in shapes(lab.astype(np.int32), mask=lab > 0, transform=g2.transform):
                i = int(v) - 1
                if area[i] < mn:
                    continue
                q = gj_shape(geom).simplify(2.2)
                q = shapely.intersection(valid(q), self.can_window(q, not kind))
                for part in polys(q, mn * 0.8):
                    part = shapely.Polygon(part.exterior, [h for h in part.interiors if shapely.Polygon(h).area > 150])
                    if kind:
                        self.new(gid("eco", part), part, "wetland", None, "ncs", "mangrove", mn * 0.7, True, 0.5)
                        continue
                    kd = "wood" if cc[i] > (0.5 if unm[i] > 0.5 else 0.7) else "scrub" if unm[i] > 0.3 else "grass"
                    dsg = ("secondary-forest" if unm[i] > 0.5 else "managed-grove") if kd == "wood" else "scrub" if kd == "scrub" else None
                    src = "ncs" if (cls[g2.rc(*part.representative_point().coords[0])] in range(4, 11)) else "canopy"
                    self.new(gid("veg", part), part, kd, None, src, dsg, mn * 0.7, True, 0.5)

        # scrub pockets hidden inside larger mapped areas
        sc = nd.binary_opening((cls == 5) & (frac(s.free) > 0.99) & ~tree, iterations=1)
        sc &= ~g2.mask([g for it, g in zip(self.items, self.geoms) if it["kind"] == "scrub"])
        for geom, v in shapes(sc.astype(np.uint8), mask=sc, transform=g2.transform):
            q = gj_shape(geom)
            if q.area >= 400:
                for part in polys(valid(q.simplify(1.5)).difference(self.site.idx["road"].union_in(q)), 300):
                    self.new(gid("scr", part), part, "scrub", None, "ncs", "scrub", 300, True, 0.5)

    def can_window(self, q, cut=True):
        """Trim simplified patches off buildings and roads."""
        q = q.intersection(self.site.region)
        for k in ("building", "road"):
            q = q.difference(self.site.idx[k].union_in(q))
        return q.difference(self.taken_idx.union_in(q)) if cut else q
