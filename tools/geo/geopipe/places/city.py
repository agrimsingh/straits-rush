"""Base layers, address index and building association."""
import math, os, re
from collections import Counter, defaultdict

import shapely.ops
from shapely.geometry import LineString, Point
from shapely.strtree import STRtree

from ..common import read_json, unshape
from . import text as tx
from .sources import houses_of, pc

NO_HOME = {"roof", "toilets", "service", "shed", "carport", "garage", "train_station", "construction", "transportation", "bridge"}
RESIDENTIAL = {"residential", "apartments", "house", "detached", "semidetached_house", "terrace", "dormitory", "bungalow"}


def layer(base, name):
    p = os.path.join(base, f"{name}.json")
    return read_json(p) if os.path.exists(p) else {"items": [], "edges": []}


class Building:
    __slots__ = ("i", "d", "id", "g", "area", "height", "storeys", "kind", "street", "cx", "cz", "edges", "recs", "namesake", "ground")


class City:
    def __init__(self, base, osm, buildings=None):
        items = (read_json(buildings) if buildings else layer(base, "buildings"))["items"]
        hidden = [it for it in items if it.get("hidden")]
        items = [it for it in items if not it.get("hidden")]
        roads, walks = layer(base, "roads"), layer(base, "walks")
        self.roads, self.walks = roads.get("edges", []), walks.get("edges", [])
        self.B = []
        self.by_ref = defaultdict(list)
        for it in items:
            g = unshape(it)
            if not g.is_valid:
                g = g.buffer(0)
            if g.is_empty or len(it["footprint"]) < 3:
                continue
            b = Building()
            b.i, b.d, b.id, b.g = len(self.B), it, it["id"], g
            b.area, b.height = it["areaM2"], it["height"]
            b.storeys = int(it.get("levels") or max(1, round(b.height / 3.8)))
            b.cx, b.cz = it["centroid"]
            a = it.get("address") or {}
            b.street = tx.norm_street(a.get("street")) if a.get("street") else None
            b.kind, b.edges, b.recs, b.namesake = self.classify(it, b), None, [], None
            parts = it.get("parts") or []
            b.ground = None  # None: every wall reaches the ground
            if any(q.get("minHeight", 0) >= 2 for q in parts):
                low = [unshape(q).buffer(0.6) for q in parts if q.get("minHeight", 0) < 2 and len(q["footprint"]) >= 3]
                b.ground = shapely.union_all(low) if low else shapely.Polygon()
            self.B.append(b)
            for ref in {it["id"], it["id"].split(".")[0], *(p["id"] for p in it.get("parts", []))}:
                self.by_ref[ref].append(b.i)
        self.tree = STRtree([b.g for b in self.B])
        index = {b.id: b.i for b in self.B}
        for it in hidden:  # hand OSM refs of hidden duplicates to the visible footprint
            refs = [index[k] for k in re.findall(r"[wr]\d+", it.get("hiddenReason") or "") if k in index]
            if len(refs) != 1:
                g = unshape(it).buffer(0)
                over = [(self.B[int(i)].g.intersection(g).area, int(i)) for i in self.tree.query(g)]
                over = [o for o in over if o[0] > 0.3 * g.area]
                refs = [max(over)[1]] if over and len(refs) == 0 else []
            if refs:
                self.by_ref[it["id"]] = refs
        self._addresses(osm)
        segs, keys = [], []
        for e in self.roads + self.walks:
            if e.get("name") and len(e["points"]) > 1:
                segs.append(LineString(e["points"]))
                keys.append(tx.norm_street(e["name"]))
        self.street_names = set(keys)
        by_key = defaultdict(list)
        for k, g in zip(keys, segs):
            by_key[k].append(g)
        geo = {k: shapely.MultiLineString(v) for k, v in by_key.items()}
        far = lambda st, i: st in geo and self.B[i].area < 1000 and geo[st].distance(Point(self.B[i].cx, self.B[i].cz)) > 250
        for b in self.B:  # a few recorded addresses name a street far away
            if b.street and far(b.street, b.i):
                b.street = None
        self.addr = {k: i for k, i in self.addr.items() if not far(k[1], i)}

    @staticmethod
    def classify(it, b):
        t, use, lu, name = it["type"], (it.get("use") or "").lower(), it.get("landuse"), (it.get("name") or "").lower()
        typ = it.get("typology")
        if typ in ("construction", "canopy", "station"):
            return "none"
        if it.get("underConstruction") or t in NO_HOME or use in ("amenity:shelter", "amenity:toilets"):
            return "none"
        if t == "parking" or (use == "amenity:parking" and "car park" in name or "carpark" in name):
            return "parking"
        if use == "shop:mall" or (b.area > 2500 and re.search(r"\bmall\b|shopping (centre|center|mall)|\bshoppes\b", name) and t not in RESIDENTIAL):
            return "mall"
        if use == "amenity:food_court" or re.search(r"food cent(re|er)|hawker cent(re|er)|lau pa sat|chinatown complex", name):
            return "hawker"
        if use.startswith("amenity:place_of_worship") or t in ("church", "temple", "mosque", "cathedral", "chapel", "synagogue"):
            return "worship"
        if use in ("tourism:museum",):
            return "museum"
        if "hdb" in use or typ == "hdb":
            return "hdb"
        if b.area <= 450 and b.height <= 24 and lu in ("retail", "commercial", "mixed") and t in ("apartments", "residential", "terrace"):
            return "shop"
        if typ in ("condo", "landed") and (it.get("zoning") or "RESIDENTIAL") == "RESIDENTIAL" and t not in ("hotel", "commercial", "retail", "office") and not use.startswith(("tourism", "shop", "amenity")):
            return "resi"
        if t in RESIDENTIAL or use.startswith(("residential", "house:terraced")) or (lu == "residential" and t == "yes" and not use):
            return "resi"
        if t in ("school", "university", "hospital", "government", "college", "kindergarten") or use.startswith(("amenity:school", "amenity:hospital")):
            return "inst"
        shopish = b.area <= 450 and (b.height <= 24 or b.storeys <= 5 and it.get("levels"))
        if shopish:
            return "shop"
        if use == "tourism:hotel" or t == "hotel":
            return "hotel"
        if b.height > 28 or b.storeys >= 7:
            return "tower"
        return "block"

    def at(self, x, z, reach=12.0, allow_none=False):
        p = Point(x, z)
        hits = [int(i) for i in self.tree.query(p, predicate="intersects")]
        hits = [i for i in hits if allow_none or self.B[i].kind != "none"]
        if hits:  # prefer a footprint that stands on the ground here
            return min(hits, key=lambda i: (self.B[i].d.get("minHeight", 0) >= 2, self.B[i].area))
        if reach <= 0:
            return None
        near = [int(i) for i in self.tree.query(p, predicate="dwithin", distance=reach)]
        near = [i for i in near if self.B[i].kind not in ("none", "parking") and self.B[i].area > 20]
        return min(near, key=lambda i: self.B[i].g.distance(p)) if near else None

    def _addresses(self, osm):
        self.addr, self.post = {}, {}
        votes = defaultdict(Counter)

        def add(i, house, street, post, w=1):
            if house and street and not str(house).startswith("#"):
                st = tx.norm_street(street)
                for h in houses_of(str(house)):
                    self.addr.setdefault((h, st), i)
            if pc(post):
                votes[pc(post)][i] += w
        for b in self.B:
            a = b.d.get("address") or {}
            add(b.i, a.get("houseNumber"), a.get("street"), a.get("postcode"), 3)
        for i, (x, z, t) in osm.nodes.items():
            if "addr:housenumber" in t or "addr:postcode" in t:
                bi = self.at(x, z, 0)
                if bi is not None:
                    add(bi, t.get("addr:housenumber"), t.get("addr:street"), t.get("addr:postcode"))
                    if not self.B[bi].street and t.get("addr:street"):
                        self.B[bi].street = tx.norm_street(t["addr:street"])
        for ref, a in ((a.id, a) for a in osm.areas):
            if ref in self.by_ref and ("addr:housenumber" in a.tags or "addr:postcode" in a.tags):
                add(self.by_ref[ref][0], a.tags.get("addr:housenumber"), a.tags.get("addr:street"), a.tags.get("addr:postcode"))
        self.bposts = defaultdict(set)
        self.shared = {k for k, c in votes.items() if len(c) > 1 and
                       max(math.dist((self.B[i].cx, self.B[i].cz), (self.B[c.most_common(1)[0][0]].cx, self.B[c.most_common(1)[0][0]].cz)) for i in c) > 80}
        for post, c in votes.items():
            self.post[post] = c.most_common(1)[0][0]
            for i in c:
                self.bposts[i].add(post)

    def lookup(self, r):
        for h, streets in r.houses:
            for st in streets:
                if (h, st) in self.addr:
                    return self.addr[(h, st)], st, "house"
                bare = re.match(r"\d+", h)[0]
                if bare != h and (bare, st) in self.addr:
                    return self.addr[(bare, st)], st, "house-bare"
        if r.postcode in self.post:
            return self.post[r.postcode], None, "post"
        return None, None, None

    def learn_postcodes(self, recs):
        """Fill the postcode index from confidently placed Overture records."""
        votes = defaultdict(Counter)
        for r in recs:
            if r.postcode and r.postcode not in self.post and r.conf >= 0.6 and r.family == "overture":
                i, _, how = self.lookup(r)
                if how == "house" and self.B[i].g.distance(Point(r.x, r.z)) < 150:
                    votes[r.postcode][i] += 2
                    continue
                i = self.at(r.x, r.z, 0)
                if i is not None:
                    votes[r.postcode][i] += 1
        for post, c in votes.items():
            i, n = c.most_common(1)[0]
            if n >= 2 and n >= 0.6 * sum(c.values()) and not self.bposts.get(i):
                self.post[post] = i

    def assign(self, r, stats):
        for h, streets in r.houses:
            if r.street:
                break
            r.street = next((s for s in streets if s in self.street_names), None)
        if r.osm_ref and r.osm_ref in self.by_ref:
            r.building = max(self.by_ref[r.osm_ref], key=lambda i: self.B[i].area)
            return
        if r.cat in ("park", "transit"):
            return
        if r.geom is not None and r.geom.area > 3000 and not r.osm_ref:
            return
        outdoor = r.cat == "attraction" and r.family == "osm" or r.src == "gov:historic"
        p = Point(r.x, r.z)
        here = self.at(r.x, r.z, 0)
        if outdoor:
            r.building = here if r.sub == "historic_building" else None
            return
        target, st, how = self.lookup(r)
        bi = None
        if r.family == "osm":
            # surveyed points are trusted unless the address says a nearby neighbour
            if target is not None and here != target:
                d = self.B[target].g.distance(p)
                if d < (25 if how == "house" else 8):
                    bi = target
            bi = bi if bi is not None else here if here is not None else self.at(r.x, r.z, 6)
        else:
            if target is not None:
                d = self.B[target].g.distance(p)
                limit = 100 if how in ("house", "house-bare") else 60
                tb = self.B[target]
                if r.postcode in self.shared or len(self.bposts.get(r.postcode, ())) > 6 or \
                        re.match(r"PARK|OPEN SPACE|CIVIC|HEALTH|EDUCATIONAL", tb.d.get("zoning") or ""):
                    limit = 30  # campus-style address shared by several buildings
                if r.family == "gov":
                    limit = 80
                same_post = here is not None and r.postcode in self.bposts.get(here, ())
                if d <= limit and not (how == "post" and same_post):
                    bi = target
                    if d > 10:
                        stats[f"{r.family}:moved_by_address"] += 1
            if bi is None:
                bi = here if here is not None else self.at(r.x, r.z, 15)
                if bi is not None and r.street:  # prefer a neighbour addressed on the stated street
                    b = self.B[bi]
                    if b.street and b.street != r.street and b.kind == "shop":
                        cand = [int(i) for i in self.tree.query(p, predicate="dwithin", distance=20) if self.B[int(i)].street == r.street]
                        if cand:
                            bi = min(cand, key=lambda i: self.B[i].g.distance(p))
        r.building = bi
        r.pinned = bi is not None and bi == target and how in ("house", "house-bare")
        if bi is not None and r.level is None and self.B[bi].kind == "shop" and r.houses:
            # in conserved shophouses 71A, 71B, ... are the upper floors of no. 71
            own = ((self.B[bi].d.get("address") or {}).get("houseNumber") or "").upper()
            h = next((h for h, sts in r.houses if self.B[bi].street in sts), r.houses[0][0] if not self.B[bi].street else "")
            if re.fullmatch(r"\d+[A-C]", h) and (own == h[:-1] or not own):
                r.level_hint = max(r.level_hint or 0, "ABC".index(h[-1]) + 1)
        if bi is not None:
            g = self.B[bi].g
            if not g.intersects(p):
                if r.family == "osm" or g.distance(p) < 15:
                    q = shapely.ops.nearest_points(g, p)[0]
                else:
                    q = g.representative_point()
                r.bx, r.bz = q.x, q.y
