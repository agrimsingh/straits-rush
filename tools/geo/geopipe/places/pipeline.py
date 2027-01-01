"""Assemble the places layer: load, associate, merge, assign levels and storefronts."""
import math, re
from collections import Counter, defaultdict
from dataclasses import dataclass, field

from rapidfuzz import fuzz
from shapely.geometry import Point
from shapely.strtree import STRtree

from ..common import h01, r2
from ..frame import tile_id
from . import fetch, hours as hrs, sources, text as tx
from .frontage import addr_frontage, layout
from .merge import key_sim, name_sim
from .taxonomy import ANCHOR, CATEGORIES, FOOD, UPSTAIRS

LANGS = ("en", "zh", "ms", "ta")
WHOLE = {"mall", "hawker", "hotel", "worship", "attraction", "park", "transit"}
GENERIC_SUB = {"place_of_worship", "restaurant", "shop", "shopping", "office", "food_and_drink", "asian", "attraction", "clinic", "eatery",
               "company", "professional_service", "corporate_or_business_office", "asian_restaurant", "commercial"}


@dataclass
class Place:
    id: str
    head: object
    members: list
    name: str
    names: dict
    cat: str
    sub: str
    x: float
    z: float
    bx: float
    bz: float
    building: int = None
    conf: float = 0.5
    brand: str = None
    hours: str = None
    unit: str = None
    order: int = None
    level: int = None
    level_est: bool = False
    street: str = None
    postcode: str = None
    wd: str = None
    sources: list = field(default_factory=list)
    fam: set = field(default_factory=set)
    prom: float = 0.0
    width: float = 6.0
    anchor: bool = False
    storefront: bool = False
    frontage: dict = None
    sign: str = ""
    inside: str = None
    size: float = None
    live_fam: set = field(default_factory=set)


def first(ms, attr):
    return next((getattr(m, attr) for m in ms if getattr(m, attr) not in (None, "")), None)


def coalesce(c, city):
    h = max((m for m in c.members if m.cat in ("hotel", "hawker") and m.mode == "add" and c.head.cat not in WHOLE
             and c.head.cat in FOOD | {"bar"}), key=lambda m: m.conf, default=c.head)
    ms = [h] + [m for m in c.members if m is not h]
    live = [m for m in ms if m.mode != "corroborate"]
    weak = [m for m in ms if m.mode == "corroborate"]
    fam = {m.family for m in ms}
    name, cat, sub = h.name, h.cat, h.sub
    if h.mode == "stale":
        fresh = next((m for m in live if m.mode != "stale"), None)
        if fresh:
            cat, sub = fresh.cat, fresh.sub
    if sub in GENERIC_SUB or sub is None:
        alt = next((m.sub for m in live[1:] + weak if (m.cat == cat or cat in FOOD and m.cat in FOOD) and m.sub not in GENERIC_SUB), None)
        if alt and not (cat == "fast_food" and h.cat == cat and h.family == "osm"):
            sub = alt
        elif sub == "shop":
            better = next((m for m in live[1:] + weak if m.cat in ("fashion", "convenience", "supermarket", "beauty", "pharmacy") and m.sub), None)
            if better:
                cat, sub = better.cat, better.sub
    gov = next((m for m in ms if m.src == "gov:hawker"), None)
    if cat == "hawker" and gov:
        sub = "hawker_centre"
        if gov is not h and len(name) < len(gov.name) and gov.name.lower().replace("'", "").startswith(name.lower().replace("'", "")):
            name = gov.name
    # the primary label carries the Latin counterpart when a source records one
    names = dict(h.names)
    head_parts = tx.split_scripts(name)
    if "latin" in head_parts:
        names.setdefault("en", head_parts["latin"])
    # inherit localized names only from members that clearly carry the same name
    donors = [h] + [m for m in live[1:] if m.cat == cat or cat not in WHOLE]
    if cat in WHOLE:
        donors = [h] + [m for m in donors[1:] if name_sim(h, m) >= 85]
    for m in donors:
        for k, v in m.names.items():
            names.setdefault(k, v)
    for m in donors:
        for k, v in tx.split_scripts(m.name).items():
            names.setdefault("en" if k == "latin" else k, v)
    if not tx.LATIN_RE.search(name) and "en" in names:
        name = f"{names['en']} {name}"
    placed = [m for m in live if m.building is not None]
    pos = next((m for m in placed if m is h or h.cat in WHOLE or math.hypot(m.x - h.x, m.z - h.z) < 60), h)
    if h.geom is not None and h.building is None and h.cat in ("park", "attraction", "education", "transit", "clinic", "mall"):
        pos = h
    site = pos
    if pos.family == "osm" and not pos.houses and not pos.osm_ref:
        # the official postcode is more precise than an unaddressed point
        site = next((m for m in live if m.src == "gov:hotels" and m.building is not None and city.post.get(m.postcode) == m.building), pos)
    p = Place(h.id, h, ms, name, names, cat, sub or cat, pos.x, pos.z, site.bx, site.bz, building=site.building)
    p.fam = fam
    p.sources = sorted({m.src for m in ms}, key=lambda s: (s != h.src, s))
    best = max(m.conf for m in live)
    bonus = 0.0
    live_f = {m.family for m in live}
    if len(live_f) > 1:
        bonus += 0.12
    elif len(fam) > 1:
        bonus += 0.08
    elif len({m.prov for m in live} - {None}) > 1 or any("+" in (m.prov or "") for m in live):
        bonus += 0.05
    p.conf = round(min(0.99, best + bonus), 2)
    p.live_fam = live_f
    p.brand = first(ms, "brand")
    p.hours = first(ms, "hours")
    p.wd = first(ms, "wd")
    p.street = first(ms, "street")
    p.postcode = first(ms, "postcode")
    p.size = first(ms, "size")
    um = next((m for m in ms if m.unit and m.family != "overture"), None) or next((m for m in ms if m.unit), None)
    lm = next((m for m in ms if m.level is not None), None)
    if um and (lm is None or lm is um or lm.level == um.level or lm.family == "overture"):
        p.unit, p.level, p.order = um.unit, um.level, um.order
        lm = um
    elif lm:
        p.level = lm.level
    if lm is not None and lm is not h and (lm.mode == "corroborate" and lm.family == "overture" and lm.conf < 0.35
                                           or cat in WHOLE or h.osm_ref and cat in ANCHOR or h.osm_ref and lm.mode == "corroborate"):
        p.unit, p.order, p.level = None, None, h.level
    if cat in ("attraction", "park") and h.prov != "curated":
        p.unit, p.order, p.level = None, None, None
    p.sign = tx.sign_text(name, p.brand, first(live, "short"))
    return p


def final_dedupe(places):
    """Host records repeated under the same name in one building."""
    best, drop = {}, set()
    for p in sorted(places, key=lambda p: (p.head.family != "osm", -len(p.members), p.id)):
        if p.building is not None and p.cat in ("hotel", "hawker", "museum"):
            k = (p.building, p.cat, tx.core(p.name))
            if k in best:
                drop.add(p.id)
            best[k] = p
    return [p for p in places if p.id not in drop]


def add_wikidata(places, cache):
    wd = fetch.wikidata(cache, [p.wd for p in places if p.wd])
    for p in places:
        e = wd.get(p.wd)
        if not e:
            continue
        L = e["labels"]
        # skip mis-tagged ids whose label is unrelated
        if L.get("en") and tx.LATIN_RE.search(p.name) and fuzz.partial_ratio(tx.fold(L["en"]), tx.fold(p.names.get("en", p.name))) < 60:
            continue
        for lang, ks in (("zh", ("zh-hans", "zh-sg", "zh", "zh-hant")), ("ms", ("ms",)), ("ta", ("ta",)), ("en", ("en",))):
            v = next((L[k] for k in ks if L.get(k)), None)
            if lang not in p.names and sources.valid_lang(lang, v):
                p.names[lang] = tx.clean_name(re.sub(r"\s*\([^)]*\)$|, Singapore$", "", v))
    return wd


def prominence(p, wd):
    base = CATEGORIES[p.cat][0]
    ms = p.members
    v = base + max(0, max(m.weight for m in ms)) + min(0, min(m.weight for m in ms))
    if p.sub in ("hostel", "guest_house", "apartment", "service_apartment"):
        v -= 0.1
    if p.cat == "education":
        v += 0.12 if p.sub in ("school", "university", "college") else -0.12
    if p.sub == "hospital":
        v += 0.3
    if p.sub in ("cinema", "movie_theater", "casino", "theatre", "concert_hall", "library", "courthouse"):
        v += 0.08
    if p.sub in ("stadium", "stadium_arena"):
        v += 0.2
    if p.cat in ("museum", "worship") and (p.head.geom is None and not p.wd):
        v -= 0.06
    if p.sub in ("gallery", "art_gallery", "music_venue", "event_venue", "viewpoint", "artwork"):
        v -= 0.12
    if p.cat == "hawker" and p.sub != "hawker_centre":
        g = p.head.geom
        v -= 0.05 if g is not None and g.area > 1000 else 0.22
    if p.wd or any(m.wiki for m in ms):
        links = (wd.get(p.wd) or {}).get("sitelinks", 2)
        damp = 0.5 if p.cat in ("bank", "transit", "civic", "hotel") or base < 0.35 else 1.0
        v += damp * (0.05 + min(0.3, 0.16 * math.log10(1 + links)))
    if p.brand:
        v += 0.07
    if any(m.web for m in ms):
        v += 0.03
    v += 0.03 * (len(p.fam) - 1) + (p.conf - 0.75) * 0.2
    g = p.head.geom
    if g is not None and p.cat in ("park", "mall", "museum", "attraction", "education", "worship", "culture", "fitness"):
        v += max(-0.12, min(0.2, 0.12 * math.log10(max(g.area, 10) / 4000)))
    if p.head.family == "overture" and base >= 0.35:
        v -= 0.08
    if v > 0.8:  # soft ceiling keeps the top of the range ordered
        v = 0.8 + 0.2 * (1 - math.exp(-(v - 0.8) / 0.3))
    return round(min(1.0, max(0.02, v)), 2)


def filter_places(places, city, stats):
    out = []
    for p in places:
        b = city.B[p.building] if p.building is not None else None
        only_ovt = all(m.family == "overture" for m in p.members if m.mode != "corroborate") and len(p.fam) == 1
        k = b.kind if b else None
        if only_ovt:
            small_res = k == "resi" and (b.area < 600 or b.d["type"] in ("house", "detached", "semidetached_house", "terrace", "bungalow"))
            if k == "hdb" and (p.level is not None and p.level > 0 or p.level is None and not p.brand and p.conf < 0.8):
                stats["overture:home_business"] += 1
                continue
            if k == "resi" and (small_res or (p.level or 0) > 1 or p.cat in ("office", "services", "beauty", "education", "hotel") and not p.brand):
                if not (p.brand and (p.level in (None, 0))) and not (p.cat in FOOD | {"convenience", "retail", "supermarket"} and not small_res):
                    stats["overture:home_business"] += 1
                    continue
            if b is None and p.cat not in ("attraction", "fitness", "park") and not (p.level is not None and p.level < 0) and p.conf < 0.85:
                stats["overture:outside_buildings"] += 1
                continue
            if p.cat == "office" and p.conf < 0.75 and p.brand is None:
                stats["overture:low_confidence"] += 1
                continue
            if b and p.level is not None and p.level > max(b.storeys + 3, 6) and b.storeys <= 5 and b.area < 600:
                stats["overture:implausible"] += 1
                continue
            if p.cat == "worship" and k in ("tower", "mall") and p.conf < 0.8:
                stats["overture:implausible"] += 1
                continue
            if p.cat in ("museum",) and k == "shop" and p.conf < 0.8:
                stats["overture:implausible"] += 1
                continue
        if b and p.level is not None and p.level > 0 and k == "shop" and b.storeys <= 1 and only_ovt and b.d.get("levels"):
            stats["overture:implausible"] += 1
            continue
        out.append(p)
    return out


def same_name(p, b):
    bn = b.d.get("name")
    if not bn:
        return False
    if p.wd and p.wd == b.d.get("wikidata"):
        return True
    bk = tx.match_keys([bn])
    return any(key_sim(a, c) >= 90 for m in p.members[:2] for a in m.keys for c in bk)


def mark_anchors(city):
    for b in city.B:
        anchors = []
        for p in b.recs:
            h = p.head
            own = h.osm_ref is not None and h.osm_ref in (b.id, b.id.split(".")[0])
            if p.cat == "hawker" and "gov:hawker" in p.sources:
                anchors.append(p)
            elif p.level not in (None, 0):
                continue
            elif own or p.cat in ANCHOR and same_name(p, b):
                anchors.append(p)
            elif p.cat == "hotel" and (b.kind in ("hotel", "shop", "block") or b.d.get("typology") == "condo" and b.kind == "resi" or (p.size or 0) >= 150):
                anchors.append(p)
            elif p.cat == "worship" and b.kind in ("worship", "shop") and h.family != "overture":
                anchors.append(p)
            elif p.cat in ("museum", "hawker") and b.kind in ("shop", "hawker") and h.family != "overture":
                anchors.append(p)
        if anchors:
            a = max(anchors, key=lambda p: (p.cat == "hawker" and (b.kind in ("hawker", "block") or "gov:hawker" in p.sources),
                                            p.cat == "mall", p.prom))
            a.anchor = True
            b.namesake = a
            if a.cat == "hawker" and (a.size or a.prom >= 0.5) and b.area > 500 and \
                    (b.kind in ("block", "hdb", "resi") or (a.size and b.kind in ("tower", "mall") and b.height < 40)):
                b.kind = "hawker"
            if a.cat == "mall" and b.kind in ("block", "tower") and b.area > 2000 and a.head.family == "osm":
                b.kind = "mall"


def find_zones(places):
    """Mall and hawker outlines that are not buildings (underground malls, open-air courts)."""
    zones = []
    for p in places:
        g = p.head.geom
        if g is not None and p.cat in ("mall", "hawker") and p.building is None and g.area > 600:
            zones.append((g.buffer(2), p))
    return zones


def settle(places, city, streets):
    zones = find_zones(places)
    ztree = STRtree([z[0] for z in zones]) if zones else None
    per_b = defaultdict(list)
    for p in places:
        if ztree is not None and p.cat not in ("mall", "hawker", "transit", "park", "attraction"):
            pt = Point(p.x, p.z)
            for i in ztree.query(pt, predicate="intersects"):
                z = zones[int(i)][1]
                if p.building is None or p.level or z.cat == "hawker" and city.B[p.building].area > 2000:
                    p.inside = z.id
                    if p.level is None:
                        zl = z.level if z.level is not None else z.head.level_hint
                        if zl:
                            p.level, p.level_est = zl, True
                    break
        if p.cat in ("hawker", "mall", "transit") and p.level is None and p.head.level_hint:
            p.level, p.level_est = p.head.level_hint, True
        p.width = CATEGORIES[p.cat][1] * (0.85 + 0.3 * h01(p.id))
        if p.unit and "/" in p.unit:
            p.width *= min(2.0, 1 + 0.5 * p.unit.count("/"))
        if p.building is not None:
            per_b[p.building].append(p)
        else:
            if p.level is None:
                p.level, p.level_est = p.head.level_hint or 0, True
    for bi, ps in per_b.items():
        settle_building(city, streets, city.B[bi], ps)


def upstairs_hint(p):
    return any((m.level_hint or 0) > 0 for m in p.members[:3])


def prio(p):
    c = CATEGORIES[p.cat][2]
    v = c + 0.6 * p.conf + 0.3 * p.prom + (0.15 if p.brand else 0)
    if p.anchor:
        v += 0.1 if p.cat == "hotel" and (p.size or 0) < 60 else 2
    if p.level == 0:
        v += 0.6
    if upstairs_hint(p) and p.level is None:
        v -= 0.5
    if all(m.prov == "Foursquare" for m in p.members if m.mode != "corroborate"):
        v -= 0.25
    if len(p.live_fam) > 1:
        v += 0.3
    v += 0.8 * (p.conf - 0.8)
    if p.head.mode == "stale" and len(p.fam) == 1:
        v -= 0.8
    if p.cat == "office":
        v -= 0.3
    return v


def stale(p):
    """Unchecked old OSM records with no other current source."""
    return p.head.family == "osm" and p.head.conf <= 0.6 and p.live_fam == {"osm"}


def capacity(b):
    per = {"mall": (1500, 3, 10), "tower": (900, 2, 6), "hotel": (1500, 2, 3), "block": (300, 2, 8), "hdb": (250, 2, 8)}
    if b.kind in per:
        a, lo, hi = per[b.kind]
        return int(min(hi, max(lo, b.area / a)))
    return {"resi": 2, "museum": 2}.get(b.kind, 1)


def estimate_up(b, p, known):
    u = h01(p.id + "L")
    if len(known) >= 3:
        return known[int(u * len(known)) % len(known)]
    top = max(1, min(b.storeys - 1, 4 if b.kind == "mall" else 2 if b.kind == "block" else 30))
    if b.kind in ("mall", "tower"):
        top = max(1, min(top, 8 if p.cat not in ("office", "clinic") else 30))
    return 1 + int(u * top) % top


FRONT_MIN_CONF = 0.7
NO_FRONT = {"office", "education", "civic", "park", "transit", "attraction"}
OK_FRONT = {"post_office", "telecommunication"}
NO_FRONT_SUB = {"food_stall", "food_truck", "event_venue", "events_venue", "studio", "conference_centre", "auditorium", "eatery",
                "cafeteria", "music_venue"}
CORPORATE = re.compile(r"\b(?:pte|ltd|llp|limited|berhad|holdings|capital|investments?|consult\w*|technolog\w+|solutions)\b", re.I)


def front_ok(b, p):
    """Evidence bar every storefront must clear."""
    if p.cat in NO_FRONT and p.sub not in OK_FRONT or p.sub in NO_FRONT_SUB:
        return False
    if b.namesake is p and b.height > 30 and b.kind not in ("shop", "mall", "hawker", "hotel", "worship", "museum") and \
            p.cat not in ("hotel", "mall", "hawker", "museum", "worship", "culture", "bank"):
        return False  # a tower named after an occupant is not a shop
    if p.conf < FRONT_MIN_CONF or stale(p):
        return False
    if CORPORATE.search(p.name) and len(p.live_fam) < 2 and p.cat != "hotel":
        return False
    if b.g.distance(Point(p.x, p.z)) > 100 and p.head.geom is None:
        return False
    if p.head.geom is None and math.hypot(p.head.x - p.x, p.head.z - p.z) > 100:
        return False
    if b.kind != "shop" and p.level is None and b.namesake is not p:
        # large mixed buildings: only trust an unstated floor for well-supported tenants
        if len(p.live_fam) < 2 and not (p.brand and p.conf >= 0.85):
            return False
        if b.kind in ("inst", "resi", "museum", "worship", "parking") and "osm" not in p.fam:
            return False
    if len(p.live_fam) < 2 and p.head.family == "overture" and p.level is None and \
            p.cat in ("beauty", "clinic", "services", "nightlife", "culture", "entertainment", "fitness") and p.conf < 0.8:
        return False
    return True


def may_front(b, p, n):
    """Whether a tenant of unknown or ground level plausibly faces the street."""
    if b.namesake is p:
        return p.cat not in ("park", "transit", "attraction")
    if CATEGORIES[p.cat][2] == 0 or p.cat == "hawker" and b.kind != "shop":
        return False
    k = b.kind
    if k == "shop":
        if p.level == 0:
            return True
        if upstairs_hint(p) and (p.cat in UPSTAIRS or p.cat in ("fashion", "retail") or
                                 any(q is not p and q.level in (None, 0) and not upstairs_hint(q) and not stale(q)
                                     and CATEGORIES[q.cat][2] >= 0.75 and q.cat != "hotel" for q in b.recs)):
            return False
        return not (p.cat == "fitness" and "osm" not in p.fam)  # studios in shophouses sit upstairs
    if stale(p):
        return False
    if k in ("worship", "museum", "inst"):
        return p.cat in FOOD
    if k in ("parking", "resi"):
        return p.cat in FOOD | {"convenience", "supermarket"} and (p.level == 0 or "osm" in p.fam or bool(p.brand))
    if k == "hotel":
        return p.cat in FOOD | {"bar"}
    if k == "mall":
        return p.cat not in ("office", "education", "services", "fitness", "clinic", "beauty", "nightlife", "civic", "worship")
    if p.cat == "office":
        return False
    if p.level == 0:
        return True
    if k == "tower":
        return p.cat not in UPSTAIRS and not (p.cat in ("retail", "fashion") and not p.brand)
    if k == "block":
        return p.cat not in ("education", "civic") and not (p.cat in UPSTAIRS and n > 4)
    if k == "hdb":
        return p.cat not in ("beauty", "office", "fitness", "nightlife", "culture", "entertainment")
    return True


def settle_building(city, streets, b, ps):
    known = sorted(p.level for p in ps if p.level not in (None, 0))
    host = b.namesake
    cands = []
    for p in ps:
        if host is not None and p is not host and b.kind in ("hawker", "mall"):
            p.inside = host.id
        if b.kind == "none" or b.kind == "hawker" and p is not host:
            continue
        if p.level not in (None, 0):
            continue
        if may_front(b, p, len(ps)) and front_ok(b, p):
            cands.append(p)
    cands.sort(key=lambda p: (-prio(p), p.id))
    if b.kind != "shop":
        units, uniq = set(), []
        for p in cands:  # two tenants of one unit: the better-supported one is current
            if p.order and (p.unit, p.street) in units and not p.unit.startswith("#01-01"):
                continue
            units.add((p.unit, p.street))
            uniq.append(p)
        cands = uniq
        cap = capacity(b)
        extra = sum(1 for p in cands[cap:] if p.level == 0) if b.kind in ("block", "hdb", "tower") else 0
        cands = cands[:cap + min(extra, 4)]
    if cands:
        layout(city, streets, b, cands)
        for p in cands:
            if p.frontage and p.head.geom is None and math.hypot(p.frontage["x"] - p.x, p.frontage["z"] - p.z) > 100 or \
                    p.frontage and p.head.geom is not None and p.head.geom.distance(Point(p.frontage["x"], p.frontage["z"])) > 100:
                p.frontage = None
            p.storefront = p.frontage is not None
    shown = (b.d.get("address") or {}).get("street") if b.street else None
    for p in cands:
        if p.frontage and not p.frontage["street"]:
            p.frontage["street"] = shown or streets.nearest_name(p.frontage["x"], p.frontage["z"])
    for p in ps:
        if p.level is None:
            p.level_est = True
            hint = next((m.level_hint for m in p.members[:3] if m.level_hint), None)
            if p.storefront or p.anchor or p.cat in WHOLE - {"hawker"} and (p.fam != {"overture"} or p.cat != "worship") \
                    or p.sub in ("hospital", "school", "university", "theatre", "stadium"):
                p.level = 0
            elif hint:
                p.level = hint
            elif b.kind == "hawker":
                lv = sorted(q.level for q in ps if q.level is not None and q.level >= 0 and not q.level_est)
                p.level = Counter(lv).most_common(1)[0][0] if lv else 0
            elif b.storeys <= 1 or b.kind in ("inst", "worship", "museum", "parking", "none") \
                    or b.kind in ("block", "hdb", "hotel") and prio_ground(p):
                p.level = 0
            else:
                p.level = estimate_up(b, p, known)
    # landmark buildings keep an entrance point without counting as a storefront
    if host is not None and not host.frontage and host.level == 0 and b.kind != "none" and host.cat in ANCHOR \
            and not any(q.storefront for q in ps):
        host.frontage = addr_frontage(city, streets, b, host)


def prio_ground(p):
    return p.cat in FOOD | {"convenience", "supermarket", "retail", "fashion", "pharmacy", "bank", "bar"}


def emit(p, city):
    scripts = tx.scripts(p.name)
    for v in p.names.values():
        scripts += [s for s in tx.scripts(v) if s not in scripts]
    week = hrs.parse(p.hours)
    o = {"id": p.id, "name": p.name, "nameSource": {"gov": "official"}.get(p.head.family, p.head.family), "names": {k: p.names[k] for k in LANGS if p.names.get(k)}, "sign": p.sign, "scripts": scripts,
         "category": p.cat, "subcategory": p.sub, "brand": p.brand, "x": r2(p.x), "z": r2(p.z), "tile": tile_id(p.x, p.z),
         "building": city.B[p.building].id if p.building is not None else None, "frontage": p.frontage,
         "level": int(p.level), "levelEstimated": bool(p.level_est), "storefront": p.storefront, "unit": p.unit, "hours": p.hours,
         "confidence": p.conf, "prominence": p.prom, "sources": p.sources}
    if week:
        o["week"] = week
    if p.inside:
        o["inside"] = p.inside
    if p.wd:
        o["wikidata"] = p.wd
    return o
