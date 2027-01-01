"""Turn each source into Rec objects."""
import json, math, re
from collections import Counter

import shapely

from ..frame import to_xz
from . import fetch, hours as hrs, text as tx
from .rec import Rec
from .taxonomy import fix_category, osm_category, overture_category, FOOD

LANG_TAGS = {"en": ("name:en",), "zh": ("name:zh", "name:zh-Hans", "name:zh-Hant"), "ms": ("name:ms",), "ta": ("name:ta", "name:tam")}


def osm_names(t, prefix="name"):
    out = {}
    for lang, keys in LANG_TAGS.items():
        for k in keys:
            v = t.get(k.replace("name", prefix, 1))
            if v:
                v = tx.clean_name(v.split(";")[0])
                if valid_lang(lang, v):
                    out[lang] = v
                    break
    return out


def valid_lang(lang, v):
    if not v:
        return False
    if lang == "zh":
        return tx.is_zh(v)
    if lang == "ta":
        return tx.is_ta(v)
    return tx.latin_only(v)


def set_unit(r, u):
    if u:
        r.unit, r.level, r.order = u


def set_addr(r, free, postcode=None):
    r.postcode = pc(postcode) or tx.find_postcode(free)
    bare = re.sub(r"#\s?[\w/-]+", " ", free or "")
    r.houses = tx.parse_houses(bare)
    r.span = tx.extra_houses(bare)
    u = tx.parse_unit(free)
    if u:
        set_unit(r, u)
    else:
        r.level = tx.parse_level(free)


def pc(v):
    v = re.sub(r"\D", "", str(v or ""))
    return v.zfill(6) if 5 <= len(v) <= 6 else None


def houses_of(h):
    """'31-37' or '30;28' -> individual house numbers."""
    h = (h or "").strip()
    m = re.fullmatch(r"(\d+)\s*-\s*(\d+)", h)
    if m:
        a, b = sorted((int(m[1]), int(m[2])))
        if b - a <= 30:
            step = 2 if (b - a) % 2 == 0 else 1
            return [str(i) for i in range(a, b + 1, step)]
    return [n for n in (tx.norm_house(p) for p in re.split(r"[;,/&-]", h)) if n] if not h.startswith("#") else []


def osm_level(t):
    v = (t.get("level") or "").strip()
    if not v:
        return None
    if v.startswith("#") or re.fullmatch(r"\d{2}-\d+", v) and int(v.split("-")[1]) > 12:
        return tx.parse_unit(v, strict=False)
    if re.fullmatch(r"B\d", v):
        return float(-int(v[1]))
    vals = [float(x) for x in re.findall(r"(?:(?<=^)|(?<=[;,_ ]))-?\d+(?:\.\d+)?", v.replace(",_", ";"))]
    if not vals:
        return None
    m = re.fullmatch(r"(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)", v)
    if m:
        vals = [float(m[1]), float(m[2])]
    if (m and min(vals) <= 0 <= max(vals)) or 0 in vals:
        return 0.0
    return min(vals, key=abs)


def year(v):
    m = re.match(r"(\d{4})", v or "")
    return int(m[1]) if m else None


def from_osm(d, buildings, cov, now_year, stats, curated):
    box = cov.grow(150)
    part_owner = {}
    for b in buildings:
        part_owner[b["id"]] = b
        for p in b["parts"]:
            part_owner.setdefault(p["id"], (b, p))
    feats = [(f"n{i}", x, z, t, None) for i, (x, z, t) in d.nodes.items() if "name" in t or "brand" in t]
    seen = set()
    for a in d.areas:
        if "name" in a.tags and "boundary" not in a.tags:
            p = a.geom.representative_point()
            c = a.geom.centroid
            p = c if a.geom.contains(c) else p
            feats.append((a.id, p.x, p.y, a.tags, a.geom))
            seen.add(a.id)
    areas = {a.id: a for a in d.areas}
    for i, (t, members) in d.relations.items():  # building / site relations
        rid = f"r{i}"
        if rid in seen or "name" not in t or t.get("type") not in ("building", "site"):
            continue
        gs = [areas[f"{k}{ref}"].geom for k, ref, _ in members if f"{k}{ref}" in areas]
        if gs:
            g = shapely.union_all(gs[:200]).convex_hull
            if g.geom_type == "Polygon":
                p = g.centroid
                tt = {**t, "building": "yes"} if t["type"] == "building" else t
                tt.pop("type", None)
                feats.append((rid, p.x, p.y, tt, g))
    by_osm = {c["osm"]: c for c in curated if c.get("osm")}
    out = []
    for fid, x, z, t, g in feats:
        if not (box.contains(x, z) or (g is not None and g.area > 50000)):
            continue
        name = tx.clean_name(t.get("name") or t.get("brand"))
        if g is not None and g.area > 800 and t.get("amenity") == "food_court":
            t = {**t, "_big": "1"}
        cur = by_osm.get(fid)
        if cur and cur.get("skip"):
            continue
        cat = (cur["category"], cur["subcategory"]) if cur else osm_category(t)
        if not cat:
            if re.search(r"food cent(re|er)|hawker cent(re|er)", name, re.I) and "building" in t:
                cat = ("hawker", "hawker_centre")
            else:
                continue
        cat, sub = cat if cur else fix_category(*cat, name)
        name = tx.trim_name(name, 100)
        if not cur:
            if tx.junk_reason(name, strict=False):
                stats["osm:junk"] += 1
                continue
            if cat == "transit" and g is None and t.get("railway") != "station":
                continue
            if re.match(r"former\b", name, re.I) and cat not in ("attraction", "museum"):
                continue
            if sub == "atm":
                stats["osm:atm"] += 1
                continue
            if t.get("access") in ("private", "no"):
                continue
            if cat == "park" and g is not None and g.area < 1500:
                continue
            if cat == "attraction" and re.search(r"view ?point|vantage|entry point|back lane|shops$|skyline view|bay view", name, re.I):
                continue
            if cat == "attraction" and sub == "attraction" and fid[0] == "n" and not t.get("wikidata") \
                    and re.search(r"\b(street|lane|road)$", name, re.I):
                continue
            if t.get("landuse") == "construction" or t.get("building") == "construction" or t.get("construction"):
                continue
        name_final = cur.get("name", name) if cur else name
        r = Rec(f"osm-{fid}", "osm", name_final, x, z, cat, sub, 0.9, geom=g)
        r.names = osm_names(t)
        if cur:
            r.alt.append(name)
        r.alt += [tx.clean_name(v) for k in ("alt_name", "official_name", "loc_name") for v in t.get(k, "").split(";") if v][:4]
        r.short = t.get("short_name")
        r.brand = t.get("brand") or t.get("brand:en")
        r.brand_wd = t.get("brand:wikidata")
        if r.brand and cat not in ("transit",):
            for k, v in osm_names(t, "brand").items():
                if k != "en":
                    r.names.setdefault(k, v)
        r.wd = t.get("wikidata")
        r.wiki = bool(t.get("wikipedia"))
        r.web = any(k in t for k in ("website", "contact:website"))
        r.hours = hrs.clean_hours(t.get("opening_hours"))
        r.postcode = pc(t.get("addr:postcode"))
        if t.get("addr:street"):
            r.street = tx.norm_street(t["addr:street"])
            hs = houses_of(t.get("addr:housenumber"))
            r.houses = [(h, [r.street]) for h in hs[:1]]
            r.span = hs[1:]
        u = tx.parse_unit(t.get("addr:unit"), strict=False)
        lv = osm_level(t)
        if isinstance(lv, tuple):
            u, lv = u or lv, None
        set_unit(r, u)
        fl = t.get("addr:floor") or t.get("addr:level")
        if r.level is None and fl:
            m = re.search(r"(B\d|\d+)", fl.upper())
            if m:
                r.level = tx.floor_to_level(m[1]) if m[1] not in ("0",) else 0
        if lv is not None and r.level is None and not ("building" in t and g is not None):
            r.level = int(math.floor(lv + 0.5)) if lv >= 0 else int(math.ceil(lv - 0.5))
        if t.get("location") == "underground" or (t.get("layer", "0").startswith("-") and "building" in t or
                                                   t.get("layer", "0").startswith("-") and sub == "mall"):
            r.level_hint = -1
        if cat == "transit" and sub == "subway":
            r.level_hint = -1
        if cat == "mall" and g is not None and "building" not in t and r.level is None and r.level_hint is None and \
                (t.get("indoor") or "underground" in name.lower()):
            r.level_hint = -1
        if g is not None and (t.get("building") or t.get("building:part") or fid in part_owner or "building:part" in t):
            r.osm_ref = fid
            owner = part_owner.get(fid)
            if owner and not isinstance(owner, dict):
                ml = owner[1].get("minLevel")
                if ml and ml > 0 and r.level is None:
                    r.level = int(ml)
        chk = max(filter(None, (year(v) for k, v in t.items() if k.startswith(("check_date", "survey:date")))), default=None)
        business = cat in FOOD or cat in ("bar", "nightlife", "retail", "fashion", "convenience", "beauty", "office", "services",
                                          "fitness", "finance", "supermarket", "pharmacy", "entertainment")
        if business:
            if chk and now_year - chk <= 3:
                r.conf = 0.93
            elif chk:
                r.conf = 0.75
            elif "Kaart" in t.get("source", "") or "2017" in t.get("source", ""):
                r.conf = 0.5
                r.mode = "stale"
            elif fid[0] == "n" and int(fid[1:]) < 6_000_000_000:
                r.conf = 0.6  # node created before about 2019 and never rechecked
            else:
                r.conf = 0.8
        else:
            r.conf = 0.93
        if cur:
            r.weight = cur.get("weight", 0.2)
            r.conf = 0.98
            r.prov = "curated"
            r.level = cur.get("level", r.level)
            if t.get("building") == "roof":
                r.osm_ref = None
        out.append(r)
    return out


# ---------------- Overture
def okey(oid):
    return "ovt-" + oid.replace("-", "")[:16]


def brand_ok(brand, name):
    if not brand:
        return False
    b, n = tx.core(brand).replace(" ", ""), tx.core(name).replace(" ", "")
    if len(b) < 2:
        return False
    return b in n or n in b or tx.fold(brand).split(" ")[0] in tx.fold(name) and len(brand.split(" ")[0]) > 3


MIN_CONF = {"add": 0.5, "strict": 0.7}
BANK_NAME = re.compile(r"bank|banque|banca|\b(?:dbs|posb|ocbc|uob|hsbc|citi\w*|boc|rhb|cimb|icbc|bni|bri|abn|bnp|ing|mufg|smbc|mizuho|"
                       r"standard chartered|ubs|barclays|maybank|anz|nab|westpac|scb|jp ?morgan|state street|commerz\w*|societe|cr[eé]dit agricole|"
                       r"intesa|unicredit|rabobank|bancorp|gxs)\b|银行|銀行", re.I)
OVT_MIN_KEEP = 0.2   # below the bar but usable for corroboration


def from_overture(rows, stats):
    clusters = Counter((round(r["lon"], 5), round(r["lat"], 5)) for r in rows)
    out = []
    for o in rows:
        name = tx.clean_name(o["name"], recase=len(o["name"] or "") > 12)
        stats["overture:raw"] += 1
        if o["status"] in ("permanently_closed", "temporarily_closed"):
            stats["overture:closed"] += 1
            continue
        if o["country"] not in (None, "SG"):
            continue
        why = tx.junk_reason(name)
        if why:
            stats[f"overture:{why}"] += 1
            continue
        rules = json.loads(o["rules"]) if o["rules"] else []
        short = next((r["value"] for r in rules if r.get("variant") == "short"), None)
        if short and re.search(r"\bbranch\b", name, re.I) and short.lower() not in name.lower():
            name = f"{short} {name}"
        cat = overture_category(o["tax"], o["hier"], name)
        if not cat:
            stats["overture:category"] += 1
            continue
        cat, sub, mode = cat
        cat, sub = fix_category(cat, sub, name)
        if cat == "bank" and not BANK_NAME.search(name):
            mode = "corroborate"
        if sub == "food_truck_stand" or re.search(r"food ?truck", name, re.I):
            sub = "food_stall" if not re.search(r"food ?truck", name, re.I) else "food_truck"
        conf = o["confidence"] or 0.0
        ds = o["datasets"] or []
        only_fsq = ds == ["Foursquare"]
        if only_fsq:
            conf = 0.62
        bar = MIN_CONF.get(mode, 1.1)
        if conf < OVT_MIN_KEEP:
            stats["overture:low_confidence"] += 1
            continue
        cl = clusters[(round(o["lon"], 5), round(o["lat"], 5))]
        if cl >= 40 and not o["addr"] or cl >= 100 and conf < 0.7:
            stats["overture:geocode_dump"] += 1
            continue
        if mode != "corroborate" and conf < bar:
            stats["overture:low_confidence"] += 1
            mode = "corroborate" if mode == "add" else "x"
            if mode == "x":
                continue
        if only_fsq and cat in ("office", "worship", "museum", "civic", "attraction", "hotel", "mall", "education", "entertainment"):
            mode = "corroborate"
        x, z = to_xz(o["lon"], o["lat"])
        r = Rec(okey(o["id"]), "overture", tx.trim_name(name), x, z, cat, sub, round(min(conf, 0.95) * (0.95 if conf > 0.6 else 1), 3), mode=mode)
        r.prov = "+".join(sorted(ds))
        r.short = short
        if o["common"]:
            for k, v in json.loads(o["common"]).items():
                lang = {"zh-Hans": "zh", "zh-Hant": "zh"}.get(k, k)
                if lang in LANG_TAGS and valid_lang(lang, v):
                    r.names.setdefault(lang, tx.clean_name(v))
        if brand_ok(o["brand"], name):
            r.brand, r.brand_wd = tx.clean_name(o["brand"]), o["brand_wd"]
        r.web = o["has_web"]
        set_addr(r, o["addr"], o["postcode"])
        if r.level is None and re.search(r"\broof ?top\b|\bsky ?bar\b", name, re.I):
            r.level_hint = 2
        if r.level is None:
            r.level = tx.parse_level(name) if re.search(r"\b(level|floor)\b", name, re.I) else None
        out.append(r)
    return out


# ---------------- data.gov.sg
ADDR = ["ADDRESSBLOCKHOUSENUMBER", "ADDRESSSTREETNAME", "ADDRESSPOSTALCODE", "ADDRESSFLOORNUMBER", "ADDRESSUNITNUMBER", "ADDRESSBUILDINGNAME"]
GOV = {
    "hawker": ("d_4a086da0a5553be1d89383cd90d07ecd", ["NAME", "STATUS", "NUMBER_OF_COOKED_FOOD_STALLS", *ADDR]),
    "monuments": ("d_b29c230ec6b609e29ed42f71ca9a8767", ["NAME", *ADDR]),
    "hotels": ("d_654e22f14e5bb817423f0e0c9ac4f632", ["NAME", "POSTALCODE", "TOTALROOMS"]),
    "libraries": ("d_27b8dae65d9ca1539e14d09578b17cbf", ["NAME", *ADDR]),
    "community": ("d_9de02d3fb33d96da1855f4fbef549a0f", ["NAME", "DESCRIPTION", *ADDR]),
    "theatre": ("d_39620e0a12a31733842dcb6759b51a85", ["VENUE_NAME", "BLK_NO", "STREETNAME", "POSTALCODE"]),
    "attractions": ("d_0f2f47515425404e6c9d2a040dd87354", ["PAGETITLE", "URL_PATH"]),
    "historic": ("d_31e16b12809e66673e90d8b04fdee1b2", ["NAME", *ADDR]),
    "eateries": ("d_2925c2ccf75d1c135c2d469e0de3cee6", ["NAME", *ADDR]),
    "pharmacies": ("d_bb92615f43de22933e4479558b1f6c36", ["PHARMACY_NAME", "HOUSE_BLK_NO", "ROAD_NAME", "POSTAL_CODE", "LEVEL_NO", "UNIT_NO"]),
    "clinics": ("d_548c33ea2d99e29ec63a7cc9edcccedc", ["HCI_NAME", "LICENCE_TYPE", "BLK_HSE_NO", "STREET_NAME", "POSTAL_CD", "FLOOR_NO", "UNIT_NO"]),
}
LEGACY = {"licences": "d_227473e811b09731e64725f140b77697", "supermarkets": "d_11edd0117280c5776651d7891114c88c"}
EXITS = "d_b39d3a0871985372d7e1637193335da5"
CORP = re.compile(r"\b(pte|ltd|limited|llp|co-operative|cooperative|corporation)\b", re.I)


def legacy_rows(kind):
    def reduce(rows):
        out = []
        for r in rows:
            n = r.get("licensee_name") or ""
            if not CORP.search(n):  # individuals' names are never kept
                continue
            post = pc(r.get("postal_code")) if kind == "supermarkets" else tx.find_postcode(r.get("premises_address"))
            if post:
                out.append([n, post])
        return out
    return reduce


def gov_unit(r, fl, un):
    fl = str(fl or "").strip("# ").upper()
    un = str(un or "").strip()
    if not re.fullmatch(r"(B\d?|\d{1,2})", fl) or fl in ("0", "00"):
        return
    fl = fl.zfill(2) if fl.isdigit() else fl
    un = re.sub(r"\s*(,|to|&)\s*", "/", un, flags=re.I)
    m = re.match(r"([A-Z]?)(\d+)(.*)", un.upper())
    if m:
        un = f"{m[1]}{m[2].zfill(2)}{m[3]}"
        set_unit(r, tx.parse_unit(f"#{fl}-{un}"))
    if r.level is None:
        r.level = tx.floor_to_level(fl)


def fix_mojibake(s):
    return s.replace("â€™", "'").replace("â€“", "–").replace("Â®", "").replace("®", "")


def hawker_name(n):
    m = re.fullmatch(r"(.*?)(?:\s+Blk\s+[\w&/ ]+?)?\s*\((.+)\)", n.strip())
    if not m:
        return n.strip(), []
    a, b = m[1].strip(), re.sub(r"^Blk\s+\w+\s+", "", m[2].strip())
    main, alt = (a, b) if re.search(r"hawker|food|market|cent", a, re.I) else (b, a)
    return main, [alt] + (main.split("/") if "/" in main else [])


SIMPLE = {"hawker": ("hawker", "hawker_centre", "add"), "monuments": ("attraction", "national_monument", "add"),
          "hotels": ("hotel", "hotel", "add"), "libraries": ("culture", "library", "add"),
          "community": ("civic", "community_centre", "add"), "theatre": ("culture", "theatre", "add"),
          "attractions": ("attraction", "attraction", "corroborate"), "historic": ("attraction", "historic_site", "corroborate"),
          "eateries": ("restaurant", "restaurant", "corroborate"), "pharmacies": ("pharmacy", "pharmacy", "corroborate"),
          "clinics": ("clinic", "clinic", "corroborate")}
PHARM = [(r"watson", "Watsons"), (r"^guardian", "Guardian"), (r"^unity", "Unity")]


def from_gov(cache, cov, stats):
    box = cov.grow(150)
    out = []
    get = lambda p, *ks: next((str(p[k]).strip() for k in ks if p.get(k) not in (None, "")), None)
    for kind, (ds, keep) in GOV.items():
        try:
            feats = fetch.dgs(cache, ds, keep)
        except Exception as e:
            print(f"warning: {kind} unavailable ({e})")
            stats[f"gov:{kind}:unavailable"] += 1
            continue
        cat0, sub0, mode = SIMPLE[kind]
        for p, (lon, lat) in feats:
            x, z = to_xz(lon, lat)
            if not box.contains(x, z):
                continue
            raw = get(p, "NAME", "VENUE_NAME", "PAGETITLE", "PHARMACY_NAME", "HCI_NAME")
            if not raw:
                continue
            name, alt, cat, sub = tx.clean_name(fix_mojibake(raw), recase=True), [], cat0, sub0
            weight, size = 0.0, None
            if kind == "hawker":
                if not (p.get("STATUS", "Existing").startswith(("Existing", "Interim"))):
                    continue
                name, alt = hawker_name(name)
                size = float(p.get("NUMBER_OF_COOKED_FOOD_STALLS") or 0) or None
                weight = 0.02 + min(0.15, (size or 30) / 800)
                if not size:
                    cat, sub = "supermarket", "wet_market"
                    weight = 0.2
            elif kind == "monuments":
                m = re.match(r"(.*?)\s*\(now (?:known as )?(.+)\)", name)
                if m:
                    name, alt = m[2], [m[1]]
                name = re.sub(r"\s*:.*$", "", name) if len(name) > 45 else name
                if re.match(r"\d+ \w+ (road|street)", raw, re.I):  # private residence
                    continue
                weight = 0.1
            elif kind == "hotels":
                size = float(re.sub(r"\D", "", p.get("TOTALROOMS", "")) or 0) or None
                weight = max(-0.1, min(0.2, 0.15 * math.log10(1 + (size or 20)) - 0.27))
                if re.search(r"hostel|backpack", name, re.I):
                    sub = "hostel"
            elif kind == "community":
                if "(U/C)" in name or "(Temp" in name:
                    continue
                name = re.sub(r"\bCC\b", "Community Club", name)
            elif kind == "attractions":
                name = re.sub(r"\s*[:–-]\s.*$|:$|:\s.*$", "", name)
                name = re.sub(r",? (?:in )?Singapore(?: &.*)?$", "", name) or name
                slug = (p.get("URL_PATH") or "").rsplit("/", 1)[-1].replace(".html", "").replace("-", " ")
                alt = [slug] if slug else []
                weight = 0.06
            elif kind == "historic":
                weight = 0.02
            elif kind == "eateries":
                if re.search(r"catering|canteen|staff", name, re.I):
                    continue
                name = re.sub(r"\s*\?+|\ufffd", "", name).replace("- ", " - ")
                name = re.split(r"\s*-\s|\s*@|\s*\(", name)[0].strip() if not re.match(r"A-ONE", name) else name
                alt = [raw]
            elif kind == "pharmacies":
                name = next((b for pat, b in PHARM if re.search(pat, name, re.I)), tx.strip_legal(name))
            elif kind == "clinics" and p.get("LICENCE_TYPE") == "MD":
                sub = "dentist"
            elif kind == "theatre" and re.search(r"pte|limited|\bltd\b", name, re.I):
                continue
            post = get(p, "ADDRESSPOSTALCODE", "POSTALCODE", "POSTAL_CODE", "POSTAL_CD") or ""
            rid = f"gov-{kind}-{fetch.short_hash(raw + '|' + post)}"
            r = Rec(rid, f"gov:{kind}", name, x, z, cat, sub, 0.95 if mode == "add" else 0.7, alt=[a for a in alt if a], mode=mode,
                    weight=weight, size=size)
            r.postcode = pc(post)
            st = get(p, "ADDRESSSTREETNAME", "STREETNAME", "ROAD_NAME", "STREET_NAME")
            if st:
                r.street = tx.norm_street(st)
                r.houses = [(h, [r.street]) for h in houses_of(get(p, "ADDRESSBLOCKHOUSENUMBER", "BLK_NO", "HOUSE_BLK_NO", "BLK_HSE_NO"))[:1]]
            if kind not in ("hawker", "monuments", "historic"):
                gov_unit(r, get(p, "ADDRESSFLOORNUMBER", "LEVEL_NO", "FLOOR_NO"), get(p, "ADDRESSUNITNUMBER", "UNIT_NO"))
            out.append(r)
    ids = Counter()
    for r in out:
        ids[r.id] += 1
        if ids[r.id] > 1:
            r.id += f".{ids[r.id]}"
    return out


def legacy_index(cache, stats):
    idx = {}
    for kind, ds in LEGACY.items():
        try:
            for n, post in fetch.dgs(cache, ds, reduce=legacy_rows(kind)):
                idx.setdefault(post, []).append((kind, tx.core(tx.strip_legal(n))))
        except Exception as e:
            print(f"warning: legacy {kind} unavailable ({e})")
    return idx
