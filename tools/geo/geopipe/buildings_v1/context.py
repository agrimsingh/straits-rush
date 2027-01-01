"""Attach outside evidence to each base building."""
import collections, json, math, re
from pathlib import Path

import numpy as np
import shapely
from shapely.geometry import Point, box
from shapely.strtree import STRtree

from ..common import unshape
from ..frame import to_xz
from ..osm import lonlat_to_xz
from . import fetch, hdb, published
from .geo import Grid, Layer, gov_features, obb, valid

CURATED = json.loads((Path(__file__).parent / "curated.json").read_text())


def title(s):
    return s.title().replace("'S", "'s")


def base_id(i):
    return i.split(".")[0]


def parse_year(s):
    m = re.search(r"(1[6789]\d\d|20\d\d)", s or "")
    return int(m.group(1)) if m else None


class Rec:
    def __init__(self, b, tags):
        self.b, self.tags = b, tags
        self.g = valid(unshape(b))
        self.area = max(self.g.area, 1.0)
        self.rp = self.g.representative_point()
        self.multi = len(b["parts"]) > 1
        self.width, self.length = obb(self.g)
        self.cur = CURATED["buildings"].get(b["id"], {})
        self.site_id, self.site = None, {}
        self.pois = []
        self.hdb = None
        self.hdb_uc = False
        self.zone = self.gpr_code = self.gpr = self.parcel = None
        self.coverage_ratio = math.nan
        self.cons_name, self.cons_frac, self.cons_n, self.cons_unit = None, 0.0, 0, math.nan
        self.cons_area = None
        self.monument = None
        self.ctl_storeys = self.ctl_m = None
        self.landed = None
        self.hawker = None
        self.jtc = None
        self.subzone = None
        self.pub, self.uc_pub, self.wd, self.ov = [], None, None, None
        self.ndsm, self.ndsm95 = math.nan, math.nan
        self.shared = 0.0
        self.n_touch = 0
        self.inner = 0.0
        self.osm_year, self.year, self.year_src, self.year_bulk = None, None, None, False
        self.entrance = False
        # resolved
        self.h = self.src = self.ref = self.conf = None
        self.storeys = None
        self.typo = None
        self.construction = None
        self.keep_parts = False
        self.hdb_near = None
        self.hidden = self.kit = None
        self.v0, self.remnant, self.front_kept = b["height"], False, False

    @property
    def id(self):
        return self.b["id"]

    @property
    def name(self):
        return self.b.get("name") or ""


def osm_tags(d):
    T = {f"r{k}": t for k, (t, _) in d.relations.items()}
    T.update({a.id: a.tags for a in d.areas})
    for k, (t, members) in d.relations.items():
        if t.get("type") == "building":
            for kind, ref, role in members:
                if role == "outline" and f"{kind}{ref}" in T:
                    merged = dict(T[f"{kind}{ref}"])
                    for kk, v in t.items():
                        if kk != "type":
                            merged.setdefault(kk, v)
                    T[f"{kind}{ref}"] = merged
    return T


def attach_osm(recs, d, tree):
    lu = Layer([(a.geom, (a.id, a.tags)) for a in d.areas if a.tags.get("landuse") not in (None, "grass", "meadow", "forest", "flowerbed")])
    other = Layer([(a.geom, a.tags) for a in d.areas if "building" not in a.tags and "building:part" not in a.tags and
                   (a.tags.get("amenity") in ("place_of_worship", "food_court", "marketplace", "school", "hospital", "university", "college", "parking", "fuel")
                    or a.tags.get("power") == "substation" or a.tags.get("tourism") == "hotel")])
    for r in recs:
        i = lu.at(r.rp)
        if i is not None:
            r.site_id, r.site = lu.props[i]
        j = other.at(r.rp)
        r.enclosing = other.props[j] if j is not None else {}
    keys = ("amenity", "tourism", "shop", "office", "railway", "leisure", "power", "religion")
    nodes = [(x, z, t) for x, z, t in d.nodes.values() if any(k in t for k in keys)]
    if nodes:
        pts = shapely.points([(x, z) for x, z, _ in nodes])
        ni, bi = tree.query(pts, predicate="intersects")
        for n, i in zip(ni, bi):
            recs[i].pois.append(nodes[n][2])
        ent = [p for p, (_, _, t) in zip(pts, nodes) if t.get("railway") in ("subway_entrance", "train_station_entrance")]
        if ent:
            _, bi = tree.query(ent, predicate="dwithin", distance=4.0)
            for i in bi:
                recs[i].entrance = True


def attach_gov(recs, cache, cov, tree):
    L = lambda k: Layer(gov_features(cache, k, cov))
    H = hdb.load(cache, cov, Layer)
    HC = L("hdb_construction")
    U = L("ura_landuse")
    C = L("ura_conserved")
    CA = L("ura_conservation_area")
    M = monuments(gov_features(cache, "ura_monument", cov))
    HC_CTL = L("ura_height")
    LD = L("ura_landed")
    SZ = L("ura_subzone")
    J = L("jtc_buildings")
    parcel_area = collections.Counter()
    for r in recs:
        g = r.g
        o = H.overlaps(g)
        if o:
            i, a = o[0]
            # prefer the HDB block with the matching house number when several overlap
            hn = ((r.b.get("address") or {}).get("houseNumber") or "").upper()
            for k, aa in o:
                if H.props[k]["block"] == hn and aa > 0.3 * min(r.area, H.geoms[k].area):
                    i, a = k, aa
                    break
            if r.multi:  # take the tallest block inside a combined outline
                inside = [k for k, aa in o if aa > 0.6 * H.geoms[k].area and H.props[k]["row"]]
                if inside:
                    i = max(inside, key=lambda k: int(H.props[k]["row"]["max_floor_lvl"]))
                    a = dict(o)[i]
            if a > 0.4 * r.area or (a > 0.6 * H.geoms[i].area and (r.area < 2.2 * H.geoms[i].area or r.multi)):
                row = H.props[i]["row"]
                lv = r.b["levels"]
                # a tower on, or a low podium under, a different HDB block
                mismatch = row and lv and not r.multi and abs(lv - int(row["max_floor_lvl"])) > 10 and (lv >= 15 or int(row["max_floor_lvl"]) >= 15)
                if mismatch:
                    r.hdb_near = H.props[i]
                else:
                    r.hdb = H.props[i]
        r.hdb_uc = any(a > 0.5 * r.area for _, a in HC.overlaps(g))

        i = U.at(r.rp)
        o = U.overlaps(g) if (i is None or U.props[i]["LU_DESC"] in ("ROAD", "WATERBODY") or r.area > 1500) else []
        o = [(k, a) for k, a in o if U.props[k]["LU_DESC"] != "ROAD" or a > 0.8 * r.area]
        if o:
            i = o[0][0]
        if i is not None:
            p = U.props[i]
            r.zone, r.gpr_code, r.parcel = p["LU_DESC"], p["GPR"], i
            r.parcel_area = U.geoms[i].area
            parcel_area[i] += r.area
            try:
                r.gpr = float(p["GPR"])
            except (TypeError, ValueError):
                pass

        o = [(k, a) for k, a in C.overlaps(g) if a > 8]
        tot = min(r.area, sum(a for _, a in o))
        if o and (tot > 0.45 * r.area or (o[0][1] > 0.7 * C.geoms[o[0][0]].area and tot > 0.25 * r.area)):
            r.cons_frac = tot / r.area
            units = [k for k, a in o if a > 0.4 * C.geoms[k].area] or [o[0][0]]
            r.cons_n = len(units)
            r.cons_unit = float(np.median([C.geoms[k].area for k in units]))
            r.cons_name = (C.props[o[0][0]]["NAME"] or "").strip()
        i = CA.at(r.rp)
        if i is not None:
            r.cons_area = (CA.props[i]["NAME"] or "").strip()
        for k, a in M.overlaps(g):
            if a > 0.5 * r.area or a > 0.6 * M.geoms[k].area:
                r.monument = M.props[k]["NAME"].strip()
                break

        i = HC_CTL.at(r.rp)
        if i is not None:
            txt = HC_CTL.props[i].get("HT_CTL_TXT") or ""
            m = re.fullmatch(r"C?(\d+)(m SHD)?", txt.strip())
            if m:
                if m.group(2):
                    r.ctl_m = float(m.group(1)) - 4.0
                else:
                    r.ctl_storeys = int(m.group(1))
        i = LD.at(r.rp)
        if i is not None:
            r.landed = LD.props[i]
        i = SZ.at(r.rp)
        if i is not None:
            r.subzone = title(SZ.props[i]["SUBZONE_N"])
        for k, a in J.overlaps(g)[:1]:
            if a > 0.5 * r.area:
                m = re.search(r"JTC_BUILDING_TYPE</th>\s*<td>([^<]*)", J.props[k].get("Description") or "")
                r.jtc = m.group(1) if m else "JTC"
    for r in recs:
        if r.parcel is not None:
            r.coverage_ratio = min(1.5, parcel_area[r.parcel] / r.parcel_area)

    by_pc = collections.defaultdict(list)
    for r in recs:
        pc = (r.hdb or {}).get("postcode") or (r.b.get("address") or {}).get("postcode")
        if pc:
            by_pc[pc].append(r)
    for p, props in gov_features(cache, "nea_hawker", cov):
        if props.get("STATUS") == "Under Construction":
            continue
        cands = [r for r in by_pc.get(props.get("ADDRESSPOSTALCODE"), []) if r.area > 300]
        if not cands:
            cands = [recs[i] for i in tree.query(p, predicate="dwithin", distance=15.0) if recs[i].area > 400]
        if cands:
            best = max(cands, key=lambda r: (published.name_sim(props["NAME"], r.name) > 0.6, r.g.contains(p), -r.g.distance(p)))
            best.hawker = props


def monuments(feats):
    """Keep building outlines: drop the enclosing site polygon of each monument."""
    groups = collections.defaultdict(list)
    for g, p in feats:
        groups[p["MONU_NUM"]].append((g, p))
    out = []
    for fs in groups.values():
        fs.sort(key=lambda t: t[0].area)
        big = fs[-1][0]
        if len(fs) > 1 and big.area > 1.3 * fs[-2][0].area and big.buffer(2).contains(fs[0][0]):
            fs = fs[:-1]
        out += fs
    return Layer(out)


WD_SKIP = re.compile(r"station|bridge|park$|organi[sz]ation|business|company|sculpt|statue|district|neighbo|university|secondary|primary|"
                     r"island|river|road|street|interchange|destroyed|former|demolish|garden|agency|school$|club$|chain|event|festival", re.I)


def attach_published(recs, cache, cov):
    B = [r.b for r in recs]
    text = fetch.wikipedia_raw(cache, published.LIST_TITLE)
    try:
        wd = fetch.wikidata(cache, cov.grow(500).lonlat_bbox())
    except Exception as e:  # optional enrichment
        print("wikidata unavailable:", e)
        wd = []
    wide = cov.grow(200)
    towers = [t for t in published.towers(text) if t["lat"] is None or wide.contains(*to_xz(t["lon"], t["lat"]))]
    res, left = published.resolve(towers, B, [r.g for r in recs], CURATED["towerIds"], wd)
    for i, rs in res.items():
        recs[i].pub = sorted(rs, key=lambda t: -t["height"])
    uc = published.under_construction(text)
    for r in recs:
        if r.b["type"] == "construction" or r.site.get("landuse") == "construction" or r.hdb_uc:
            for lab in (r.name, r.b.get("site")):
                for u in uc:
                    if lab and (published.key(u["name"]) == published.key(lab) or
                                (len(published.key(u["name"])) > 8 and published.key(lab).startswith(published.key(u["name"])))):
                        r.uc_pub = u
    byq = {}
    for r in sorted(recs, key=lambda r: (r.b["heightEstimated"], -r.b["height"])):
        if r.b.get("wikidata"):
            byq.setdefault(r.b["wikidata"], r)
    for r in recs:
        for p in r.b["parts"]:
            q = r.ptags.get(p["id"], {}).get("wikidata")
            if q:
                byq.setdefault(q, r)
    tree = STRtree([r.g for r in recs])
    for w in wd:
        if any(WD_SKIP.search(t) for t in w.get("types", [])) and w["id"] not in byq:
            continue
        r = byq.get(w["id"])
        if r is None:
            p = Point(to_xz(w["lon"], w["lat"]))
            best = 0.8
            for i in tree.query(p, predicate="dwithin", distance=40.0):
                c = recs[i]
                s = max([published.name_sim(w.get("label"), x) for x in [c.name] if x] or [0])
                if s > best and not c.pub:
                    best, r = s, c
        if r is not None and r.wd is None:
            r.wd = w
    return left


def overture_rows(cache, cov):
    t = fetch.overture(cache, cov.lonlat_bbox())
    cols = ["id", "sources", "height", "num_floors", "class", "subtype", "is_underground", "geometry"]
    rows = t.select([c for c in cols if c in t.column_names]).to_pylist()
    geoms = lonlat_to_xz(shapely.from_wkb([r.pop("geometry") for r in rows]))
    region = box(*cov.bounds)
    keep = shapely.intersects(geoms, region)
    return [(valid(g), r) for g, r, k in zip(geoms, rows, keep) if k]


def attach_overture(recs, rows):
    L = Layer([(g, r) for g, r in rows if (r.get("height") or r.get("num_floors")) and
               any(s["dataset"] != "OpenStreetMap" for s in r["sources"])])
    for r in recs:
        if r.b["heightSource"] != "estimated":
            continue
        for k, a in L.overlaps(r.g)[:1]:
            o = L.props[k]
            src = o["sources"][0]
            rid = (src.get("record_id") or "").split("@")[0]
            if a > 0.6 * max(r.area, L.geoms[k].area) and (rid != r.id or any(s.get("property") for s in o["sources"])):
                r.ov = o


def attach_neighbours(recs, tree):
    for i, r in enumerate(recs):
        ring = r.g.exterior if r.g.geom_type == "Polygon" else r.g.boundary
        for j in tree.query(r.g, predicate="dwithin", distance=0.8):
            if j == i:
                continue
            o = recs[j]
            inter = r.g.intersection(o.g).area
            if inter > 0.3 * min(r.area, o.area):
                if o.area < r.area and not o.b["heightEstimated"]:
                    r.inner += inter / r.area
                continue
            s = ring.intersection(o.g.buffer(0.8)).length
            r.shared += s
            r.n_touch += s > 3


def attach_years(recs):
    def raw(r):
        y = parse_year(r.tags.get("start_date"))
        if y is None:
            ys = [parse_year(t.get("start_date")) for t in r.ptags.values()]
            ys = [v for v in ys if v]
            y = min(ys) if ys else None
        return y
    for r in recs:
        r.osm_year = raw(r)
    cnt = collections.Counter((r.subzone, r.tags.get("start_date")) for r in recs if r.osm_year)
    for r in recs:
        row = (r.hdb or {}).get("row")
        y, src = None, None
        if r.cur.get("year"):
            y, src = r.cur["year"], "curated"
        elif row and row.get("year_completed"):
            y, src = int(row["year_completed"]), "hdb"
        elif r.pub and r.pub[0].get("year"):
            y, src = r.pub[0]["year"], "published"
        elif r.wd and r.wd.get("year") and r.b.get("wikidata") == r.wd["id"] and (r.wd.get("floors") or r.wd.get("styles")) and r.wd["year"] > 1800:
            y, src = r.wd["year"], "wikidata"
        elif r.hawker and parse_year(r.hawker.get("EST_ORIGINAL_COMPLETION_DATE")):
            y, src = parse_year(r.hawker["EST_ORIGINAL_COMPLETION_DATE"]), "nea"
        elif r.osm_year:
            y, src = r.osm_year, "osm"
            r.year_bulk = cnt[(r.subzone, r.tags.get("start_date"))] >= 25
            if r.year_bulk and (y >= 1950 or y < 1880) and r.cons_name is not None and not r.monument:
                y, src = None, None  # a district founding or restoration year stamped on every conserved house
        elif r.wd and r.wd.get("year") and r.wd["year"] > 1800 and r.wd.get("floors"):
            y, src = r.wd["year"], "wikidata"
        if y and y < 1985 and src == "osm" and r.b["type"] == "train_station" and not (r.monument or r.cons_name is not None):
            y, src = None, None  # an inherited street date on a modern station entrance
        r.year, r.year_src = y, src


def gather(buildings, d, cache, cov):
    T = osm_tags(d)
    recs = []
    for b in buildings:
        r = Rec(b, T.get(base_id(b["id"]), {}))
        r.ptags = {p["id"]: T.get(base_id(p["id"]), {}) if ".base" not in p["id"] else r.tags for p in b["parts"]}
        r.enclosing = {}
        recs.append(r)
    if not recs:
        return recs, []
    tree = STRtree([r.g for r in recs])
    attach_osm(recs, d, tree)
    attach_gov(recs, cache, cov, tree)
    left = attach_published(recs, cache, cov)
    try:
        grid = Grid(*fetch.ndsm(cache, cov))
        for r in recs:
            r.ndsm, r.ndsm95 = grid.sample(r.g)
    except Exception as e:  # optional signal
        print("nDSM unavailable:", e)
    attach_neighbours(recs, tree)
    attach_years(recs)
    return recs, left
