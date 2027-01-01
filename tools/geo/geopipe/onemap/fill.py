"""Match OneMap address points to base buildings; fill gaps and flag conflicts."""
import difflib, math, re, zlib
from collections import Counter, defaultdict

import shapely
from shapely.geometry import LineString, Point
from shapely.strtree import STRtree

from ..common import polys, pt, r2, unshape
from . import addr
from .points import anchor, pick

SKIP_TYPES = {"roof", "train_station", "shelter", "shed", "kiosk", "hut", "toilets", "service", "pavilion", "bridge",
              "carport", "gazebo", "greenhouse", "container", "tent", "grandstand", "transformer_tower", "storage_tank"}
SKIP_USE = {"amenity:shelter", "amenity:toilets", "tourism:artwork", "leisure:outdoor_seating"}
FIELDS = ("houseNumber", "street", "postcode")
NEAR = 12.0
EDGE = 1.5


class Index:
    def __init__(self, buildings):
        self.b, self.g = [], []
        for b in buildings:
            g = unshape(b)
            if not g.is_valid:
                g = shapely.make_valid(g)
                parts = polys(g, 0)
                g = max(parts, key=lambda p: p.area) if parts else g
            if g.geom_type == "Polygon" and not g.is_empty:
                self.b.append(b)
                self.g.append(g)
        self.tree = STRtree(self.g)
        self.pos = {b["id"]: i for i, b in enumerate(self.b)}

    def containing(self, x, z):
        return [int(i) for i in self.tree.query(Point(x, z), predicate="intersects")]

    def locate(self, x, z, tol=15.0):
        """(building id, distance) for a point, preferring the smallest containing footprint."""
        hit = self.containing(x, z)
        if hit:
            return self.b[min(hit, key=lambda i: self.g[i].area)]["id"], 0.0
        p = Point(x, z)
        near = [(self.g[i].distance(p), self.b[i]["id"]) for i in self.tree.query(p, predicate="dwithin", distance=tol)]
        if not near:
            return None, None
        d, i = min(near)
        return i, r2(d)


def minor(b):
    return b.get("type") in SKIP_TYPES or b.get("use") in SKIP_USE or (b.get("type") == "construction" and not b.get("address"))


def missing(b):
    a = b.get("address") or {}
    return [f for f in FIELDS if not a.get(f)]


def street_outliers(index, edges, limit=150.0):
    """{building id: metres} where the OSM street lies implausibly far from the road of that name."""
    lines = defaultdict(list)
    for e in edges:
        if e.get("name") and len(e["points"]) > 1:
            lines[addr.street(e["name"])].append(LineString(e["points"]))
    geo, out = {}, {}
    for b, g in zip(index.b, index.g):
        k = addr.street((b.get("address") or {}).get("street"))
        if k in lines:
            if k not in geo:
                geo[k] = shapely.union_all(lines[k])
            d = g.distance(geo[k])
            if d > limit:
                out[b["id"]] = d
    return out


def plan(index, cov, outliers=(), name_min_area=150.0, check_sample=120):
    """Deterministic sampling order; a capped run drops the least valuable targets."""
    first, suspect, second, checks = [], [], [], []
    for i, b in enumerate(index.b):
        if not cov.contains(*b["centroid"]) or minor(b):
            continue
        area = index.g[i].area
        if b["id"] in outliers:
            suspect.append(i)
        elif missing(b) and area >= 25:
            first.append(i)
        elif not b.get("name") and area >= name_min_area:
            second.append(i)
        elif not missing(b) and area >= 60:
            checks.append(i)
    order = lambda i: (-index.g[i].area, index.b[i]["id"])
    checks.sort(key=lambda i: zlib.crc32(index.b[i]["id"].encode()))
    targets = [(index.g[i], 5.0) for grp in (suspect, sorted(first, key=order), checks[:check_sample]) for i in grp]
    return targets + [(index.g[i], 0.0) for i in sorted(second, key=order)]


def osm_blocks(hn):
    if not hn:
        return set()
    t = re.sub(r"#[\w-]+(/[\w-]+)?", " ", str(hn).upper())
    t = re.sub(r"LEVEL\s*\d+", " ", t)
    out = set()
    for m in re.finditer(r"(\d+)([A-Z]?)\s*(?:-|TO)\s*(\d+)", t):
        a, c = int(m.group(1)), int(m.group(3))
        if 0 < c - a <= 60:
            out |= {str(n) for n in range(a, c + 1)}
    out |= {m.group(1) + m.group(2) for m in re.finditer(r"(?<![\w])(\d+)([A-Z]?)(?![A-Z\d])", t)}
    return out


def osm_pcs(pc):
    return set(re.findall(r"(?<!\d)\d{6}(?!\d)", pc or ""))


def same_block(blocks, r):
    return r.block in blocks or addr.base_block(r.block) in blocks or (r.block.isdigit() and r.block in {addr.base_block(b) for b in blocks})


def agree(a, r):
    """(hard agreement, list of differing fields) between an OSM address and a OneMap record."""
    diff, hard = [], False
    pcs, blks, st = osm_pcs(a.get("postcode")), osm_blocks(a.get("houseNumber")), addr.street(a.get("street"))
    if pcs and r.pc:
        if r.pc in pcs:
            hard = True
        else:
            diff.append("postcode")
    if st and r.road and st != r.road and difflib.SequenceMatcher(None, st, r.road).ratio() < 0.85:
        diff.append("street")
    if blks and r.block:
        if same_block(blks, r):
            hard = hard or ("street" not in diff and bool(st))
        else:
            diff.append("houseNumber")
    return hard, diff


STOPW = {"the", "singapore", "building", "centre", "center", "of", "at", "and", "tower", "towers", "block", "blk"}


def norm_name(n):
    n = n.lower().replace("&", " and ")
    n = re.sub(r"\([^)]*\)", " ", n)
    return " ".join(w for w in re.findall(r"[a-z0-9]+", n.replace("'", "")) if w not in STOPW)


def similar_name(a, b):
    a, b = norm_name(a), norm_name(b)
    if not a or not b:
        return True
    wa, wb = set(a.split()), set(b.split())
    if a in b or b in a or len(wa & wb) / min(len(wa), len(wb)) >= 0.5:
        return True
    return difflib.SequenceMatcher(None, a, b).ratio() >= 0.6


def candidates(index, i, pool):
    g = index.g[i]
    inside, outside = [], []
    for r in pool.near(g.bounds, NEAR):
        p = Point(r.x, r.z)
        d = g.distance(p)
        if d == 0:
            inside.append((d, r))
        elif d <= NEAR and not [j for j in index.containing(r.x, r.z) if j != i and not minor(index.b[j])]:
            outside.append((d, r))
    outside.sort(key=lambda t: (t[0], t[1].pc or "", t[1].block))
    return inside, outside


def spatial(index, i, inside, outside):
    """Best geometric match: (rec, distance, method, confidence) or None."""
    g = index.g[i]
    if inside:
        recs = [r for _, r in inside]
        locs = {(round(r.x), round(r.z)) for r in recs}
        # Choose the location nearest the building's anchor when several fall inside.
        a = anchor(g)
        best = min(locs, key=lambda l: (math.hypot(l[0] - a.x, l[1] - a.y), l))
        here = [r for r in recs if (round(r.x), round(r.z)) == best]
        r = pick(here)
        if len({q.pc for q in recs}) == 1 or len(locs) == 1:
            conf = 0.92 if len({q.pc for q in recs}) == 1 else 0.88
            if g.exterior.distance(Point(r.x, r.z)) < EDGE:
                conf -= 0.1
            return r, 0.0, "inside", conf
        return r, 0.0, "inside-multi", 0.75 if g.area > 2000 else 0.7
    if outside:
        d, r0 = outside[0]
        here = [r for _, r in outside if r.xz == r0.xz]
        others = [o for o, r in outside if r.xz != r0.xz]
        gap = (others[0] - d) if others else 99
        # A nearer competing footprint weakens the claim.
        p = Point(r0.x, r0.z)
        rival = min((index.g[j].distance(p) for j in index.tree.query(p, predicate="dwithin", distance=d + 3)
                     if j != i and not minor(index.b[j])), default=99)
        if rival < d:
            return None
        conf = max(0.4, 0.8 - 0.025 * d) - (0.1 if gap < 4 else 0) - (0.1 if rival <= d + 3 else 0)
        return pick(here), d, "near", conf
    return None


def building_name(recs, r):
    for q in [r] + sorted(recs, key=lambda q: (q.name or "")):
        if q.name and not addr.generic_name(q.name):
            return q.name
    return None


def to_v0(r, known):
    return addr.v0_address(r.block or None, addr.street_title(r.road, known), r.pc)


def known_streets(index, roads=()):
    c = defaultdict(Counter)
    for s in [(b.get("address") or {}).get("street") for b in index.b] + [e.get("name") for e in roads]:
        if s:
            c[addr.street(s)][s] += 1
    return {k: v.most_common(1)[0][0] for k, v in c.items()}


def match_all(index, pool, cov, known, outliers=None, min_conf=0.55):
    fills, conflicts = [], []
    ev = defaultdict(Counter)
    outliers = outliers or {}
    streets_bad = Counter(addr.street(index.b[index.pos[k]]["address"]["street"]) for k in outliers)
    names_ok = names_n = 0
    # Postcodes already claimed by a fully-addressed neighbour shouldn't leak to the next building by proximity.
    claimed = defaultdict(set)
    for b in index.b:
        for pc in osm_pcs((b.get("address") or {}).get("postcode")):
            claimed[pc].add(b["id"])
    stats = Counter()
    for i, b in enumerate(index.b):
        if not cov.contains(*b["centroid"]):
            continue
        stats["buildings"] += 1
        a, name = b.get("address"), b.get("name")
        miss = missing(b)
        stats["noAddress"] += not a
        stats["partialAddress"] += bool(a and miss)
        stats["noName"] += not name
        g = index.g[i]
        inside, outside = candidates(index, i, pool)
        if b["id"] in outliers and streets_bad[addr.street(a["street"])] >= 5:
            # Systematic mislabel: always report it, borrowing the nearest point if none is on the footprint.
            sp0 = spatial(index, i, inside, outside)
            if not sp0:
                around = sorted(((g.distance(Point(r.x, r.z)), r.pc or "", k, r)
                                 for k, r in enumerate(pool.near(g.bounds, 30))), key=lambda t: t[:3])
                around = [t for t in around if t[0] <= 25]
                if around and all(t[3].road != addr.street(a["street"]) for t in around):
                    exact = [t for t in around if t[0] <= 8 and t[3].block in osm_blocks(a.get("houseNumber"))]
                    d, _, _, r = (exact or around)[0]
                    c = _conflict(b, r, d, agree(a, r)[1] or ["street"], known, "mismatch")
                    c["severity"] = "error"
                    c["osmStreetDistance"] = r2(outliers[b["id"]])
                    c["match"] = {"distance": r2(d), "method": "nearest-fallback", "confidence": 0.7 if exact else 0.4}
                    conflicts.append(c)
                    continue
        if not inside and not outside:
            if not a and not minor(b):
                stats["unmatched"] += 1
            continue
        an = anchor(g)
        x0, z0, x1, z1 = g.bounds
        done = pool.covered(an.x, an.y, min(0.35 * math.hypot(x1 - x0, z1 - z0), 28))
        sp = spatial(index, i, inside, outside)
        allin = [r for _, r in inside]

        # Evaluation: hide the OSM address and see whether geometry alone recovers it.
        if sp and a and (osm_pcs(a.get("postcode")) or osm_blocks(a.get("houseNumber"))) and done and b["id"] not in outliers:
            ok = any(agree(a, r)[0] for r in allin if r.xz == sp[0].xz) or agree(a, sp[0])[0]
            ev[sp[2]]["n"] += 1
            ev[sp[2]]["correct"] += ok
            ev[sp[2]]["streetCorrect"] += ok or "street" not in agree(a, sp[0])[1]

        m = None
        if a and (osm_pcs(a.get("postcode")) or osm_blocks(a.get("houseNumber"))):
            # A street attributed far from its road is suspect even when the copied postcode agrees.
            far_street = b["id"] in outliers and streets_bad[addr.street(a.get("street"))] >= 5 and not any("street" not in agree(a, r)[1] for _, r in inside + outside)
            hits = [] if far_street else [(d, r) for d, r in inside + outside if agree(a, r)[0]]
            if not hits and not far_street:
                far = []
                for pc in osm_pcs(a.get("postcode")):
                    far += pool.by_pc.get(pc, [])
                for blk in osm_blocks(a.get("houseNumber")):
                    far += pool.by_addr.get((blk, addr.street(a.get("street"))), [])
                hits = sorted(((g.distance(Point(r.x, r.z)), r) for r in far), key=lambda t: t[0])[:6]
                hits = [h for h in hits if h[0] <= 80 and not (sp and sp[1] == 0 and h[0] > 25)]
            if hits:
                hits.sort(key=lambda h: (len(agree(a, h[1])[1]), h[0] > 0, h[0]))
                d0, key0 = hits[0][0], (len(agree(a, hits[0][1])[1]), hits[0][1].xz)
                grp = [r for _, r in hits if (len(agree(a, r)[1]), r.xz) == key0]
                r = pick(grp)
                diff = agree(a, r)[1]
                m = (r, d0, "address-key", 0.97 if not diff else 0.85)
                group = grp
                if diff and d0 == 0 and not any(not agree(a, q)[1] and agree(a, q)[0] for q in allin):
                    conflicts.append(_conflict(b, r, d0, diff, known, "partial"))
            elif sp and (sp[1] == 0 or sp[3] >= 0.6) and (done or far_street):
                if far_street:  # the house number is often right even though the street is wrong
                    blks = osm_blocks(a.get("houseNumber"))
                    same = [(d, r) for d, r in inside + outside if r.block in blks and d <= 6]
                    if same:
                        d, r = same[0]
                        sp = (r, d, sp[2], max(sp[3], 0.85))
                diff = agree(a, sp[0])[1]
                bad_pc = bool(a.get("postcode")) and not osm_pcs(a.get("postcode"))
                if bad_pc:
                    diff = ["postcode", *diff]
                if diff:
                    taken = bool(claimed.get(sp[0].pc, set()) - {b["id"]})
                    clear = far_street or (bad_pc and sp[1] == 0) or (sp[1] == 0 and not taken and sp[2] == "inside" and len(diff) >= 1
                                           and "street" in diff and sp[3] >= 0.88)
                    c = _conflict(b, sp[0], sp[1], diff, known, "mismatch", 0.1 if taken else 0)
                    c["severity"] = "error" if clear else "warn"
                    if far_street:
                        c["osmStreetDistance"] = r2(outliers[b["id"]])
                        c["match"]["confidence"] = max(c["match"]["confidence"], 0.9)
                    conflicts.append(c)
        elif sp and not minor(b):
            r, d, method, conf = sp
            if a and a.get("street") and addr.street(a["street"]) != r.road:
                alt = [(dd, q) for dd, q in inside + outside if q.road == addr.street(a["street"])]
                if not alt and sp[1] == 0 and "street" in agree(a, r)[1]:
                    c = _conflict(b, r, d, ["street"], known, "mismatch")
                    c["severity"] = "warn"
                    conflicts.append(c)
                r, d, method, conf = (alt[0][1], alt[0][0], "street+" + method, min(conf, 0.75)) if alt else (r, d, method, 0)
            if d > 0 and claimed.get(r.pc, set()) - {b["id"]}:
                conf -= 0.15
            if g.area < 60 and d > 0:
                conf -= 0.1
            if not done:
                conf -= 0.1
            if conf >= min_conf:
                # Narrow shophouse rows are often off by one unit, so report lower confidence there.
                m = (r, d, method, conf - 0.15 if g.area < 300 else conf)
                group = [q for _, q in inside + outside if q.xz == r.xz]
            elif not a:
                stats["lowConfidence"] += 1
        if m is None:
            continue
        r, d, method, conf = m
        nm = building_name(group, r)
        if nm and method == "inside-multi":
            names = Counter(q.name for q in allin if q.name and not addr.generic_name(q.name))
            nm = names.most_common(1)[0][0]

        out_a, filled = None, []
        # Completing a partial address that disagrees elsewhere would mix two addresses.
        if miss and not (a and agree(a, r)[1]):
            src = to_v0(r, known)
            base = dict(a or {})
            filled = [f for f in miss if src.get(f)]
            if filled:
                vals = {f: base.get(f) or src.get(f) for f in FIELDS}
                out_a = addr.v0_address(vals["houseNumber"], vals["street"], vals["postcode"], base.get("houseName"))
                filled = ["address." + f for f in filled]
        out_n = None
        if nm:
            if name:
                names_n += 1
                cands = [q.name for q in (group + allin) if q.name]
                if any(similar_name(name, c) for c in cands):
                    names_ok += 1
            elif not minor(b) and (b.get("type") not in ("house", "detached", "terrace", "semidetached_house") or g.area > 600):
                out_n = addr.title(nm)
                filled.append("name")
        if not filled:
            continue
        item = {"id": b["id"], "address": out_a, "name": out_n, "filled": filled,
                "match": {"distance": r2(d), "method": method, "confidence": r2(conf)},
                "point": pt(r.xz), "source": "onemap"}
        alt = sorted({q.pc for q in (allin or group) if q.pc and q.pc != r.pc})
        if alt:
            item["altPostcodes"] = alt[:12]
        fills.append(item)
    stats["filled"] = len(fills)
    stats["addressFilledNew"] = sum(1 for f in fills if f["address"] and not index.b[index.pos[f["id"]]].get("address"))
    stats["addressCompleted"] = sum(1 for f in fills if f["address"]) - stats["addressFilledNew"]
    stats["nameFilled"] = sum(1 for f in fills if f["name"])
    for kind, n in Counter(c["kind"] for c in conflicts).items():
        stats["conflicts_" + kind] += n
    total_n = sum(c["n"] for c in ev.values())
    evaluation = {"address": {k: {"n": c["n"], "correct": c["correct"], "rate": round(c["correct"] / c["n"], 3),
                                              "streetRate": round(c["streetCorrect"] / c["n"], 3)}
                              for k, c in sorted(ev.items())},
                  "addressOverall": {"n": total_n, "rate": round(sum(c["correct"] for c in ev.values()) / max(total_n, 1), 3)},
                  "name": {"n": names_n, "rate": round(names_ok / max(names_n, 1), 3)}}
    return fills, conflicts, dict(stats), evaluation


def _conflict(b, r, d, diff, known, kind, pen=0.0):
    return {"id": b["id"], "kind": kind, "severity": "info", "fields": diff,
            "osm": {"name": b.get("name"), "address": b.get("address")},
            "onemap": {"name": None if addr.generic_name(r.name) else addr.title(r.name), "address": to_v0(r, known)},
            "match": {"distance": r2(d), "method": "inside" if d == 0 else "near", "confidence": r2((0.9 if d == 0 else 0.65) - pen)},
            "point": pt(r.xz), "source": "onemap"}
