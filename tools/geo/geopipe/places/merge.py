"""Cross-source deduplication and field merging."""
import math
from functools import lru_cache
from collections import defaultdict

from rapidfuzz import fuzz
from shapely.geometry import Point

from . import text as tx
from .taxonomy import group

RANK = {"osm": 0, "gov": 1, "overture": 2}
HOSTS = {"mall", "hawker", "hotel"}
WIDE = {"attraction", "park", "museum", "hawker", "mall", "worship", "hotel", "culture"}
COMPAT = {frozenset(p) for p in [("food", "shop"), ("shop", "beauty"), ("food", "visit"), ("work", "money"), ("work", "education"),
                                 ("work", "visit"), ("work", "shop"), ("beauty", "clinic"), ("shop", "clinic"), ("visit", "worship"),
                                 ("visit", "mall"), ("visit", "hotel"), ("visit", "fitness"), ("beauty", "fitness"), ("work", "clinic"),
                                 ("work", "mall"), ("education", "visit"), ("mall", "shop")]}


@lru_cache(maxsize=200000)
def cjk(k):
    return bool(tx.CJK_RE.search(k))


@lru_cache(maxsize=500000)
def key_sim(a, b):
    if a == b:
        return 100
    ca, cb = cjk(a), cjk(b)
    if ca != cb:
        return 0
    lo, hi = (a, b) if len(a) <= len(b) else (b, a)
    if ca:
        return 90 if len(lo) >= 3 and lo in hi else (85 if len(lo) >= 4 and fuzz.ratio(a, b) >= 80 else 0)
    s = fuzz.ratio(a, b)
    la, lb = a.replace(" ", ""), b.replace(" ", "")
    if la == lb:
        return 100
    if len(lo) >= 4:
        s = max(s, fuzz.ratio(la, lb))
        s1, s2 = (la, lb) if len(la) <= len(lb) else (lb, la)
        if s2 == s1 + "sg" or len(s1) >= 6 and s2.startswith(s1) and (len(s1) >= 8 or " " not in lo):
            s = max(s, 90)
        if (" " + lo + " ") in (" " + hi + " "):
            first = hi.startswith(lo + " ")
            s = max(s, 90 if (first and (len(lo) >= 5 or " " in lo)) else 84 if len(lo) >= 6 else 78)
        if " " in lo:
            s = max(s, min(92, fuzz.token_sort_ratio(a, b)))
    return s


def split_latin(n):
    return tx.split_scripts(n).get("latin", n)


def name_sim(r, o):
    return max((key_sim(a, b) for a in r.keys for b in o.keys), default=0)


def dist(r, o):
    return min(math.hypot(r.bx - o.bx, r.bz - o.bz), math.hypot(r.x - o.x, r.z - o.z))


def score(r, o, city):
    """Match score >0 when the two records describe the same place."""
    if (r.cat == "transit") != (o.cat == "transit"):
        return 0
    wide = r.cat in WIDE or o.cat in WIDE
    d = dist(r, o)
    if wide and (r.geom is not None) != (o.geom is not None) and d > 30:
        g, q = (r.geom, o) if r.geom is not None else (o.geom, r)
        d = min(d, g.distance(Point(q.x, q.z)))
    same_b = r.building is not None and r.building == o.building
    same_post = bool(r.postcode) and r.postcode == o.postcode
    limit = 450 if wide else 150
    if o.src == "gov:attractions" or r.src == "gov:attractions":
        limit = 900
    if d > limit and not ((same_b or same_post) and d < 300):
        return 0
    ga, gb = group(r.cat), group(o.cat)
    compatible = ga == gb
    loose = compatible or frozenset((ga, gb)) in COMPAT
    if r.wd and r.wd == o.wd and loose and (r.cat == o.cat or name_sim(r, o) > 70):
        return 200 - d / 10
    # containment rules for official registers
    if same_b or d < 40:
        cats = {r.cat, o.cat}
        srcs = {r.src, o.src}
        if "gov:hawker" in srcs and r.src != o.src and cats == {"hawker"}:
            return 150 - d
        if "gov:hotels" in srcs and cats == {"hotel"} and r.src != o.src and d < 60 and r.family != o.family:
            other = o if r.src == "gov:hotels" else r
            if other.family == "osm" and (same_b and city.B[r.building].kind == "shop" or d < 12):
                return 110 - d
        if "gov:monuments" in srcs and r.src != o.src and same_b and ga in ("visit", "worship", "hotel", "food", "mall", "work") \
                and gb in ("visit", "worship", "hotel", "food", "mall", "work"):
            other = o if r.src == "gov:monuments" else r
            if other.cat in ("worship", "museum", "hotel", "hawker", "mall", "culture", "civic") and (other.osm_ref or other.wd) \
                    or other.cat in ("worship", "museum", "hawker") and other.family == "osm":
                return 105 - d
    s = name_sim(r, o)
    a_host, b_host = r.cat in HOSTS, o.cat in HOSTS
    other = o if a_host else r
    hostish = other.src in ("gov:attractions", "gov:monuments", "gov:historic") or other.sub == "historic_building"
    host = r if a_host else o
    exact = tx.norm(r.name) == tx.norm(o.name)
    if s >= 100 and not exact and host.cat == "hawker" and ga == gb:
        exact = fuzz.ratio(tx.norm(split_latin(r.name)), tx.norm(split_latin(o.name))) >= 88
    if (a_host != b_host) and exact and d < 150 and (host.cat == "hawker" and ga == gb or host.cat == "hotel") and other.family != host.family:
        return 95 - d / 8
    if exact and d < 50 and r.family != o.family and not (a_host or b_host) and len(tx.core(r.name)) >= (3 if compatible else 5) and \
            (r.level is None or o.level is None or r.level == o.level):
        return 90 - d / 5 + (5 if compatible else 0)
    if exact and r.family == o.family != "gov" and d < (80 if not (r.brand or o.brand) else 30) and r.geom is None and o.geom is None \
            and loose and (r.level is None or o.level is None or r.level == o.level):
        return 85 - d / 5
    if (a_host or b_host) and r.cat != o.cat and not hostish:
        return 0  # tenants named after their host ("Starbucks Suntec City")
    if a_host and r.cat == o.cat == "mall" and s < 100 and (r.level is not None and r.family == "overture" or o.level is not None and o.family == "overture"):
        return 0
    if r.brand_wd and r.brand_wd == o.brand_wd:
        s = max(s, 95)
    if r.bkey or o.bkey:
        rb, ob = r.bkey, o.bkey
        if rb and (rb == ob or rb in o.keys) or ob and ob in r.keys:
            s = max(s, 93)
    if s < 84 and s >= 70 and (same_b or same_post) and ga == gb and r.family != o.family:
        return s - 30
    if s < 84:
        # same unit, loosely similar
        if r.unit and r.unit == o.unit and (same_b or same_post) and loose and s >= 60:
            return 60
        return 0
    if not compatible and not (loose and s >= 90):
        return 0
    near = same_b or same_post
    if r.level is not None and o.level is not None and r.level != o.level and not wide and s < 100:
        return 0
    if r.unit and o.unit and r.unit != o.unit and r.level == o.level and not wide and abs((r.order or 0) - (o.order or 0)) > 3 and not (s >= 95 and r.family != o.family):
        return 0
    if r.family == o.family == "osm" and r.cat == o.cat and r.cat in ("mall", "hawker", "transit", "museum", "worship", "hotel") \
            and s >= 100 and d < 350 and (r.geom is not None or o.geom is not None):
        return 100
    if r.cat == o.cat == "hawker" and d < 250 and s >= 84 and (r.family != o.family or not (r.brand or o.brand)):
        return s - d / 10
    if r.cat == o.cat and r.cat in ("museum", "worship", "attraction") and r.family != o.family and d < 80:
        for ka in r.keys:
            for kb in o.keys:
                shared = set(ka.split()) & set(kb.split()) - {"museum", "temple", "church", "gallery", "house", "masjid", "mosque", "heritage", "park", "memorial", "bridge", "statue", "road", "street"}
                if len(shared) >= 2 or len(set(ka.split()) & set(kb.split())) >= 2 and same_b:
                    return 70 - d / 4
    if r.cat == o.cat == "hotel" and r.src != o.src:
        if s >= 95 and d < 200:
            return 80 - d / 5
    if r.family == o.family == "osm":
        if not (s >= 95 and (d < 25 or same_b and (r.osm_ref or o.osm_ref or r.geom is not None or o.geom is not None)
                             or wide and d < 120 and (r.geom is not None) != (o.geom is not None))):
            return 0
        if r.geom is not None and o.geom is not None and d > 5:
            return 0
    elif r.family == o.family == "gov" and r.src == o.src and s < 100:
        return 0
    elif not wide:
        reach = 150 if s >= 95 else 80
        if not near and d > reach:
            return 0
        if not near and r.building is not None and o.building is not None and r.family == o.family and d > 40:
            return 0
        if s < 90 and not near and d > 50:
            return 0
    else:
        if s < 90 and not near and d > 150:
            return 0
        if r.cat == o.cat == "hotel" and not near and d > 200 and s < 100:
            return 0
    return s - min(d, 400) / 8 + (10 if near else 0) + (5 if compatible else 0)


class Cluster:
    def __init__(self, r):
        self.members = [r]

    @property
    def head(self):
        return self.members[0]

    def families(self):
        return {m.family for m in self.members}


CELL = 150


def grams(r):
    g = set()
    for k in r.keys + ([r.bkey] if r.bkey else []):
        s = k.replace(" ", "")
        n = 2 if cjk(k) else 4
        g.update(s[i:i + n] for i in range(max(1, len(s) - n + 1)))
    for v in (r.wd, r.brand_wd, r.unit):
        if v:
            g.add("#" + v)
    return g


def dedupe(recs, city):
    for r in recs:
        r.keys = tx.match_keys([r.name, r.names.get("en"), r.names.get("zh"), r.short, *r.alt])
        if r.cat == "hawker" and r.names.get("en") and r.name.lower() not in r.names["en"].lower() and key_sim(tx.core(r.name), tx.core(r.names["en"])) < 60:
            r.keys = tx.match_keys([r.name])
        r.bkey = tx.core(r.brand) if r.brand else ""
    order = sorted(recs, key=lambda r: (r.mode == "corroborate", r.mode == "stale", RANK[r.family], r.geom is None, -r.conf, r.id))
    grid = defaultdict(set)
    by_b = defaultdict(set)
    by_g = defaultdict(list)
    by_cat = {"wide": [], "big": set()}
    clusters, nfam = [], []

    def register(r, k):
        for g in grams(r):
            by_g[g].append(k)
        if r.building is not None:
            by_b[r.building].add(k)

    for r in order:
        cells = {(int(r.bx // CELL), int(r.bz // CELL)), (int(r.x // CELL), int(r.z // CELL))}
        reach = 6 if r.src == "gov:attractions" else 3 if r.cat in WIDE else 1
        near = set()
        for cx, cz in cells:
            for i in range(cx - reach, cx + reach + 1):
                for j in range(cz - reach, cz + reach + 1):
                    near |= grid.get((i, j), set())
        near |= by_b.get(r.building, set()) | by_cat["big"]
        if r.cat in WIDE:
            cand = near & (set(by_cat["wide"]) | by_b.get(r.building, set()))
        else:
            cand = set()
        hits = defaultdict(int)
        gs = grams(r)
        if r.mode != "corroborate" and not near:
            gs = ()
        need = 1 if len(gs) <= 3 else 2
        for g in gs:
            for k in set(by_g.get(g, ())):
                hits[k] += 1
        cand |= {k for k, n in hits.items() if n >= need and k in near}
        best, bs = None, 0
        for k in sorted(cand):
            c = clusters[k]
            if r.family == "overture" and nfam[k]["overture"] >= 6:
                continue
            if r.family == "gov" and nfam[k][r.src] and r.src not in ("gov:attractions", "gov:eateries"):
                continue
            h = c.members[0]
            if h.cat not in WIDE and r.cat not in WIDE and dist(h, r) > (250 if r.family != h.family and h.building == r.building else 150):
                continue
            for m in c.members[:4]:
                if m.mode == "corroborate":
                    continue
                s = score(m, r, city)
                if s > bs:
                    best, bs = k, s
        if best is not None:
            clusters[best].members.append(r)
            nfam[best][r.src] += 1
            if r.mode != "corroborate":
                register(r, best)
            continue
        if r.mode == "corroborate":
            continue
        k = len(clusters)
        clusters.append(Cluster(r))
        nfam.append(defaultdict(int, {r.src: 1}))
        for cell in cells:
            grid[cell].add(k)
        register(r, k)
        if r.cat in WIDE:
            by_cat["wide"].append(k)
        if r.geom is not None and r.geom.area > 100000:
            by_cat["big"].add(k)
    return clusters
