"""Rule-based architectural typology."""
import collections, re

import shapely

from ..common import unshape

TYPOLOGIES = ("glass-tower", "brutalist", "colonial", "shophouse", "condo", "hdb", "modern-midrise", "worship",
              "hawker", "industrial", "landed", "canopy", "station", "construction", "utility", "mall")
KITS = ("glass", "concrete", "colonial", "shophouse", "condo", "hdb", "mall", "utility")

WORSHIP_T = {"church", "temple", "mosque", "chapel", "synagogue", "religious", "cathedral", "shrine"}
WORSHIP_N = re.compile(r"(temple|mosque|masjid|church|cathedral|synagogue|chapel|gurdwara|dargah|durgha|tabernacle|hong san see|"
                  r"thian hock keng|ying fo fui kun|keng teck whay|tan si chong su|tang gah beo|kiew lee tong|sian keng tong|"
                  r"koon seng ting|kuan yin)\b", re.I)
NOT_WORSHIP = re.compile(r"centre|center|school|archdiocese|office|caf|gallery|residence|court|hotel|building|car ?park|rectory|manse|parsonage", re.I)
HAWKER_N = re.compile(r"food cent(re|er)|food & beverage cent|hawker|market (and|&) food|\bwet market|lau pa sat|amoy street food|"
                      r"satay by the bay|makan place|food village|^[^|]*\bmarket$", re.I)
CANOPY_T = {"roof", "carport", "pavilion", "gazebo"}
UTIL_T = {"service", "toilets", "shed", "hut", "transformer_tower", "kiosk", "garage", "parking", "garages", "storage_tank", "bunker"}
UTIL_N = re.compile(r"(?<!the )substation|sub-station|car ?park|pumping|pump house|\butility|cooling plant|district cooling|vent(ilation)? (shaft|building)|"
                    r"toilet|guard ?house|guardhouse|bin cent|energy cent|incinerat|chiller", re.I)
HOUSE_T = {"house", "detached", "semidetached_house", "terrace", "bungalow"}
IND_T = {"industrial", "warehouse", "factory", "manufacture", "hangar"}
RES_T = {"residential", "apartments", "dormitory"}
COM_T = {"office", "commercial", "retail", "hotel", "government", "public", "civic", "hospital", "university", "school"}

BRUTAL_N = re.compile(r"golden mile complex|golden mile tower|golden mile food|people'?s park (complex|centre)|ocbc (centre|bank)|"
                      r"hong lim complex|subordinate courts|^state courts$|peninsula plaza|international plaza|singapore conference hall|"
                      r"jurong town hall|queensway shopping|textile centre|furama riverfront|change alley aerial|queenstown public library|"
                      r"jurong hill tower", re.I)
MALL_N = re.compile(r"\bmall\b|shopping (cent|compl|plaza)|\bshoppes\b|galleria|convention & exhibition|\bMICE\b|convention cent", re.I)
MALLISH = re.compile(r"chinatown point|clarke quay central|orchard gateway|tanjong pagar centre|funan|people'?s park (complex|centre)", re.I)
SIT = re.compile(r"TIONG BAHRU|KAMPONG SILAT|DAKOTA CRESCENT|TUDOR COURT|ENG HOON STREET", re.I)
GODOWN = re.compile(r"CLARKE QUAY|ROBERTSON QUAY|MAGAZINE ROAD", re.I)
SHOP_AREAS = re.compile(r"^(CHINATOWN|LITTLE INDIA|KAMPONG GLAM|BOAT QUAY|CHINA SQUARE|UPPER CIRCULAR|JALAN BESAR|JOO CHIAT|GEYLANG|"
                        r"BLAIR PLAIN|BALESTIER|EMERALD HILL|RIVER VALLEY|BEACH ROAD$|TANJONG KATONG|TOWNERVILLE|CHEANG JIM CHWAN|"
                        r"CANTONMENT ROAD|ORCHARD ROAD NO|PASIR PANJANG ROAD NO|PENANG ROAD NO|ARMENIAN STREET|CAIRNHILL$|BRAS BASAH|"
                        r"ST GREGORY|SHORT STREET|BUKIT CHERMIN)", re.I)
BUNGALOW_AREAS = re.compile(r"HOLLAND PARK|CHATSWORTH|SOUTHERN RIDGES|SENTOSA|ADAM PARK|MOUNTBATTEN|NASSIM|PLEASANT|SELETAR|"
                            r"ROCHESTER PARK|JURONG KECHIL|MOUNT SOPHIA|MANSION|NEPAL PARK|TURF CLUB", re.I)


SERVICED = re.compile(r"serviced (suites|apartments|residence)|\bascott\b|citadines|fraser (suites|residence)|somerset bencoolen|oakwood|lanting|"
                      r"^\w+ residences$", re.I)


def is_serviced(r):
    return bool(SERVICED.search(r.name or r.b.get("site") or "")) and r.area > 250


def is_res(r):
    k = r.tags.get("construction") if r.b["type"] == "construction" else None
    if k in RES_T | COM_T:
        return k in RES_T
    if is_serviced(r):
        return True
    t, s = r.b["type"], r.site
    res = (r.tags.get("residential") or "").lower()
    if res or r.tags.get("condo") == "yes" or t in RES_T:
        return True
    if t in COM_T or r.tags.get("tourism") in ("hotel",) or "office" in r.tags or r.tags.get("shop") == "mall":
        return False
    top = max(r.b["parts"], key=lambda p: p["height"])
    pt = r.ptags.get(top["id"], {})
    if pt.get("building:part") in RES_T or pt.get("building") in RES_T:
        return True
    if pt.get("building:part") in COM_T:
        return False
    z = r.zone or ""
    if z.startswith("RESIDENTIAL"):
        return True
    if z in ("COMMERCIAL", "HOTEL") or z.startswith("BUSINESS") or "INSTITUTION" in z:
        return bool(re.search(r"residence|condo|apartment", r.name, re.I))
    return s.get("landuse") == "residential" or bool(re.search(r"residence|condo|apartment|suites\b", r.name, re.I))


def is_hotel(r):
    if is_serviced(r):
        return False
    if r.b["type"] == "hotel" or r.tags.get("tourism") in ("hotel",) or \
            re.search(r"\bhotel|hilton|marriott|sheraton|hyatt|swiss[oô]tel|fairmont|parkroyal|pan pacific|mandarin oriental|ritz", r.name, re.I):
        return True
    # office towers often share a HOTEL parcel with their neighbours
    return r.zone == "HOTEL" and not ("office" in r.tags or r.b["type"] in ("office", "commercial"))


def heritage_kind(r, h, known):
    """Kind implied by conservation status, or None."""
    if r.monument:
        if BRUTAL_N.search(r.monument) or "CONFERENCE HALL" in r.monument:
            return "brutalist", 0.9, f"national monument: {r.monument.title()}"
        if "FORD FACTORY" in r.monument:
            return "industrial", 0.6, f"national monument: {r.monument.title()}"
        return "colonial", 0.9, f"national monument: {r.monument.title()}"
    if r.cons_name is None:
        return None
    n = r.cons_name.upper()
    why = f"URA conserved building ({n.title() or 'unnamed'})"
    if BRUTAL_N.search(n):
        return "brutalist", 0.95, why
    if "ASIA INSURANCE" in n:
        return "colonial", 0.6, why
    if SIT.search(n):
        return "hdb", 0.8, why + ", early public flats"
    if known and h > 30 and r.cons_frac < 0.85:
        return None  # retained facade in front of a modern tower
    if GODOWN.search(n):
        return ("shophouse", 0.75, why + ", riverside godowns") if "CLARKE" in n or r.cons_n >= 3 or r.cons_unit < 400 else ("colonial", 0.65, why + ", riverside godown")
    if SHOP_AREAS.match(n) or (not n and r.cons_unit < 300):
        if r.cons_n <= 2 and r.cons_unit > 550 and r.width > 14:
            return "colonial", 0.7, why + ", large single unit"
        return "shophouse", 0.95 if r.width < 12 else 0.85, why
    if BUNGALOW_AREAS.search(n):
        if (r.zone or "").startswith("RESIDENTIAL") and r.gpr_code == "LND":
            return "landed", 0.75, why
        return "colonial", 0.7, why
    if r.width < 9 and r.length > 1.8 * r.width and r.n_touch:
        return "shophouse", 0.6, why
    return "colonial", 0.75, why


def pre(r):
    """Height-independent class used to pick storey heights."""
    if r.cur.get("typology"):
        return r.cur["typology"], 0.9, "curated"
    t, tg, n = r.b["type"], r.tags, r.name
    am = tg.get("amenity")
    row = (r.hdb or {}).get("row")
    res = (tg.get("residential") or r.site.get("residential") or "").lower()
    if t in CANOPY_T or am in ("shelter", "fuel") or tg.get("man_made") == "canopy" or (tg.get("building:walls") == "no" and r.area < 5000 and not r.hawker):
        return "canopy", 0.9, f"OSM {'building=' + t if t in CANOPY_T else 'amenity/walls'}"
    if row and row["precinct_pavilion"] == "Y" and row["residential"] == "N":
        return "canopy", 0.85, "HDB precinct pavilion"
    if (t in ("train_station", "transportation") or tg.get("public_transport") == "station" or tg.get("railway") == "station"
            or r.zone in ("MASS RAPID TRANSIT", "LIGHT RAPID TRANSIT") and r.area < 6000) and not r.monument:
        return "station", 0.9 if t == "train_station" else 0.75, f"station structure ({t if t != 'yes' else r.zone})"
    if am == "bus_station":
        return "station", 0.6, "transport station"
    if r.hawker:
        floors = int(row["max_floor_lvl"]) if row else (r.b["levels"] or 1)
        if (floors <= 4 if row else (r.b["heightEstimated"] or r.b["height"] < 25)):
            return "hawker", 0.95, f"NEA hawker centre: {r.hawker['NAME']}"
    if row and row["market_hawker"] == "Y" and row["residential"] == "N":
        return "hawker", 0.9, "HDB market/hawker building"
    if (am in ("food_court", "marketplace") or HAWKER_N.search(n)) and not row and (r.b["levels"] or 1) <= 4 and r.area > 250 and r.cons_name is None:
        return "hawker", 0.8 if am else 0.7, "food centre / market tag or name"
    if t in WORSHIP_T or am == "place_of_worship":
        return "worship", 0.95, f"OSM {t if t in WORSHIP_T else 'place_of_worship'}"
    mon = r.monument or r.cons_name or ""
    if WORSHIP_N.search(mon) and (not n or WORSHIP_N.search(n)) and r.area > 100 and "KINDERGARTEN" not in mon and "CLASSROOM" not in mon.upper():
        return "worship", 0.85, f"heritage place of worship: {mon.title()}"
    if WORSHIP_N.search(n) and not NOT_WORSHIP.search(n) and not row:
        return "worship", 0.8, "place-of-worship name"
    if (r.zone == "PLACE OF WORSHIP" or r.enclosing.get("amenity") == "place_of_worship") and r.area > 200 and not row and not r.monument and r.cons_name is None \
            and not NOT_WORSHIP.search(n) and t not in UTIL_T:
        poi = any(p.get("amenity") == "place_of_worship" for p in r.pois)
        if poi or not r.b.get("site"):
            return "worship", 0.75 if poi else 0.55, "zoned place of worship"
    if t in UTIL_T or tg.get("power") or am in ("parking", "toilets") or tg.get("man_made") in ("storage_tank", "pumping_station", "water_tower") \
            or (row and row["multistorey_carpark"] == "Y" and row["residential"] == "N") or (UTIL_N.search(n) and not row):
        tower_above = r.multi and (r.b["levels"] or 0) >= 15
        if not tower_above and not (r.b["height"] > 60 and t == "garage") and (row or {}).get("residential") != "Y" and r.cons_name is None:
            return "utility", 0.85, f"utility/car park ({row and 'HDB' or tg.get('power') or am or t})"
    hk = heritage_kind(r, r.b["height"], r.b["heightSource"] != "estimated")
    if row and row["residential"] == "Y":
        return "hdb", 0.98, f"HDB block {r.hdb['block']} {r.hdb['street'].title()}"
    if hk:
        return hk
    if r.hdb_near and r.b["minHeight"] > 0 or SIT.search(r.b.get("site") or "") and t in ("yes", "residential"):
        return "hdb", 0.75, "on an HDB podium or in a historic public estate"
    if res == "hdb" and t not in COM_T and (r.tags.get("residential") or r.area > 200):
        return "hdb", 0.75, "OSM residential=HDB"
    if r.jtc or t in IND_T or ((r.zone or "").startswith("BUSINESS ") and "PARK" not in r.zone) or r.zone == "PORT / AIRPORT":
        if not is_hotel(r):
            return "industrial", 0.85 if (r.jtc or t in IND_T) else 0.65, f"industrial ({r.jtc or (t if t in IND_T else r.zone)})"
    if r.zone == "UTILITY" and not r.pub:
        return "utility", 0.75, "URA utility zoning"
    if r.cur.get("remodeled"):
        return None
    if any("brutal" in s.lower() for s in (r.wd or {}).get("styles", [])) and (r.year or 1975) < 1990 or BRUTAL_N.search(n):
        return "brutalist", 0.9, "known Brutalist building"
    if (t in HOUSE_T and (r.b["levels"] or 0) <= 5) or "house" in tg or r.gpr_code == "LND" or (r.landed and (r.zone or "").startswith("RESIDENTIAL")):
        return "landed", 0.9 if r.gpr_code == "LND" or r.landed else 0.7, "landed housing (URA/OSM)"
    if r.b["landuse"] == "industrial" and r.zone in (None, "RESERVE SITE", "SPECIAL USE"):
        return "industrial", 0.6, "OSM industrial land use"
    return None


def is_mall(r):
    shop = r.tags.get("shop")
    if shop in ("mall", "department_store"):
        return 0.9, f"OSM shop={shop}"
    if "retail" in r.b["type"] and (r.area > 2500 or r.area > 1200 and (r.b["levels"] or 9) <= 4) or MALL_N.search(r.name) and r.area > 1500:
        return 0.75, "large retail building"
    if "shopping center" in (r.wd or {}).get("types", []) and r.area > 1500:
        return 0.75, "Wikidata shopping centre"
    return None


def classify(r, h):
    k = r.construction
    if k and not (k["planned"] and k["progress"] >= 1):
        return "construction", 0.9, k["why"]
    p = pre(r)
    if p and p[0] == "shophouse" and (r.storeys or 0) >= 9 and h >= 28 and r.src in ("measured", "osm-levels") and not r.cur.get("typology"):
        r.front_kept, p = True, None  # a modern block rises behind a conserved front
    if p:
        return p
    t, tg, n = r.b["type"], r.tags, r.name
    if t == "construction":
        t = tg.get("construction") or "yes"
    y = r.year or (k and k.get("expect")) or None
    m = is_mall(r)
    if m and (h <= 55 or (r.b["levels"] or 99) <= 13 and not r.b["heightEstimated"]):
        return "mall", *m
    styles = " ".join((r.wd or {}).get("styles", [])).lower()
    mat = tg.get("building:material") or next((pt.get("building:material") for pt in r.ptags.values() if pt.get("building:material")), None)
    res = is_res(r)
    sres = (tg.get("residential") or r.site.get("residential") or "").lower()
    if r.area < 35 and h < 8:
        return "utility", 0.5, "very small structure"
    if r.entrance and h < 10 and r.area < 900 and t == "yes" and not (r.b.get("address") or {}).get("houseNumber"):
        return "station", 0.7, "covers an MRT entrance"
    if re.search(r"neoclassic|palladian|gothic|edwardian|renaissance|georgian|colonial|baroque", styles) and h < 60:
        return "colonial", 0.85, f"Wikidata style: {styles}"
    if y and y < 1946 and h < 30 and not (r.year_bulk and (h > 20 or r.n_touch or t == "office")):
        if r.width < 10 and r.length > 1.8 * r.width and r.n_touch >= 1:
            return "shophouse", 0.55, f"pre-war ({y}) terraced form"
        if r.area > 150:
            return "colonial", 0.5 if r.year_bulk else 0.65, f"pre-war building ({y})"
    if r.gpr_code == "EVA" and r.zone == "COMMERCIAL" and r.width < 8 and r.length > 2.2 * r.width and r.n_touch >= 1 and h < 22 \
            and (y is None or y < 1985) and t not in ("office", "commercial"):
        return "shophouse", 0.45, "narrow terraced commercial form in an evaluated (low-rise) zone"
    if y and 1965 <= y <= 1982 and h >= 14 and mat != "glass" and r.area > 250 and not r.cur.get("remodeled") and not res:
        if not (is_hotel(r) and y > 1980):
            return "brutalist", 0.7 if 1970 <= y <= 1979 else 0.6, f"built {y} ({r.year_src}), 1970s-era block"
    if res and not is_hotel(r):
        explicit = sres in ("condominium", "apartments") or tg.get("condo") == "yes"
        if h < 12 and r.b.get("site") and sres == "condominium" and r.area < 400:
            return "modern-midrise", 0.4, "low amenity block in a condominium"
        if h >= 9 or r.area > 300:
            if h < 9:
                return ("modern-midrise", 0.4, "low podium in an estate") if r.area > 800 else ("landed", 0.4, "low residential")
            return "condo", 0.9 if explicit else 0.75, "private apartments (OSM)" if explicit or t in RES_T else f"residential use ({(r.zone or r.b['landuse'] or 'name').lower()})"
        return ("landed", 0.45, "low small residential") if r.area > 60 else ("utility", 0.4, "ancillary structure in estate")
    if mat == "glass" and h >= 40:
        return "glass-tower", 0.9, "OSM glass material, tall"
    inst = t in ("hospital", "university", "school") or "INSTITUTION" in (r.zone or "") or r.zone == "HEALTH & MEDICAL CARE"
    if h >= 55 and not (inst and h < 120 and not r.pub):
        conf = 0.8 if (y or 0) >= 1995 or r.pub else 0.6
        return "glass-tower", conf, f"tall non-residential ({h:.0f} m{', ' + str(y) if y else ''})"
    if h >= 45 and (y or 0) >= 2005 and t in ("office", "commercial", "yes") and not inst and r.src != "estimated" \
            and not (tg.get("tourism") or tg.get("amenity")):
        return "glass-tower", 0.6, f"recent mid-high commercial ({y})"
    if r.zone == "PARK" and h < 6 and r.area < 150:
        return "utility", 0.4, "small park structure"
    if r.hdb:
        return "modern-midrise", 0.6, "HDB non-residential building"
    conf = 0.65 if (t in COM_T or r.zone in ("COMMERCIAL", "HOTEL") or "INSTITUTION" in (r.zone or "")) else 0.45
    return "modern-midrise", conf, f"low/mid-rise {t if t != 'yes' else (r.zone or 'building').lower()}"


def material(r):
    """Material of the tallest substantial part, so a thin glass core does not decide for the whole tower."""
    parts = sorted(r.b["parts"], key=lambda p: -p["height"])
    top = parts[0]
    if len(parts) > 1:
        A = {p["id"]: shapely.area(unshape(p)) for p in parts}
        tall = [p for p in parts if p["height"] >= 0.8 * top["height"]]
        big = max(A[p["id"]] for p in tall)
        top = next(p for p in tall if A[p["id"]] >= 0.4 * big)
    return r.ptags.get(top["id"], {}).get("building:material") or r.tags.get("building:material") \
        or next((pt.get("building:material") for pt in r.ptags.values() if pt.get("building:material")), None)


def shop_count(r):
    return sum(1 for n in r.pois if "shop" in n or n.get("amenity") in ("restaurant", "cafe", "fast_food"))


def age(r):
    if r.construction:
        return r.construction.get("expect") or 2030
    return 2015 if r.cur.get("remodeled") else r.year


def kit_for(r, typo, h, mat=None):
    """Map a typology to the buildings team's kit enum."""
    fixed = {"colonial": "colonial", "shophouse": "shophouse", "condo": "condo", "hdb": "hdb", "landed": "condo", "mall": "mall",
             "hawker": "mall", "brutalist": "concrete"}
    if typo in fixed:
        return fixed[typo]
    if typo == "industrial" and h >= 25:
        return "concrete"
    if typo == "utility" and h >= 8 and r.area > 800:
        return "concrete"
    if typo in ("industrial", "canopy", "station", "construction", "utility"):
        return "utility"
    y = age(r)
    if typo == "worship":
        label = r.name + " " + (r.monument or r.cons_name or "")
        western = r.b["type"] in ("church", "cathedral", "chapel", "synagogue") or re.search(r"church|cathedral|chapel|synagogue", label, re.I)
        if western and ((y or 2000) < 1960 or r.monument):
            return "colonial"
        heritage = r.monument or r.cons_name is not None
        if heritage and (y or 0) < 1960 or heritage and r.monument:
            # plastered Hindu, Muslim and Western fronts suit the colonial kit; Chinese halls the shophouse one
            rel = r.tags.get("religion") or r.enclosing.get("religion") or ""
            chinese = not western and (rel in ("chinese_folk", "taoist", "buddhist") or re.search(r"keng|fui kun|chong su| see\b|ting\b|tong\b|beo\b", label, re.I))
            return "shophouse" if chinese or not western and r.cons_name and r.width < 12 else "colonial"
        return "concrete"
    mat = mat or material(r)
    if mat == "glass":
        return "glass"
    if "INSTITUTION" in (r.zone or "") or r.zone == "HEALTH & MEDICAL CARE" or (r.b["type"] in ("school", "hospital", "university") or r.tags.get("construction") == "hospital"):
        return "concrete"
    if typo == "glass-tower":
        if y and y < 1984 or r.zone == "UTILITY" or r.tags.get("office") == "telecommunication" or is_hotel(r) and (y or 0) < 2005:
            return "concrete"
        # the concrete kit covers 1960s-90s blocks; the glass kit's framed style covers the tall, prominent ones of that era
        if h >= 120 or (y or 0) >= 1990:
            return "glass"
        return "concrete"
    if typo == "modern-midrise" and h <= 35 and r.zone in ("COMMERCIAL", "WHITE", "COMMERCIAL & RESIDENTIAL") and not is_hotel(r):
        if r.area > 4000 and r.inner > 0.1 and re.search(r"square|centre|financial|plaza|mall", r.name, re.I):
            return "mall"
        if r.area > 2800 and h <= 28 and shop_count(r) >= 8 and r.b["type"] != "office" and not is_res(r):
            return "mall"
    return "glass" if y and y >= 2008 and h >= 25 and mat in (None, "metal") and not is_hotel(r) else "concrete"


def part_classes(r):
    """{part id: (typology, kit)} for parts that differ from the building: towers of another use, and podiums."""
    b = r.b
    if r.keep_parts or len(b["parts"]) < 2 or r.typo not in ("glass-tower", "condo", "hdb", "brutalist", "modern-midrise", "mall"):
        return {}
    mall = is_mall(r)
    A = {p["id"]: shapely.area(unshape(p)) for p in b["parts"]}
    out = {}
    shops = shop_count(r)
    flats = ((r.hdb or {}).get("row") or {}).get("residential") == "Y" and r.typo != "hdb"
    for p in b["parts"]:
        t = r.ptags.get(p["id"], {})
        kind = t.get("building:part") or t.get("building")
        name = p.get("name") or ""
        h = p["height"]
        cls = None
        if flats and h >= 25:
            out[p["id"]] = ("hdb", "hdb")
            continue
        if r.front_kept and h <= 15:
            out[p["id"]] = ("shophouse", "shophouse")
            continue
        if h <= 40 and h <= 0.5 * b["height"] and b["height"] >= 45 and p["minHeight"] < 2 and r.area > 2000 \
                and (A[p["id"]] > 0.3 * r.area or mall and h >= 8 and A[p["id"]] > 1000 and not name):
            if mall or t.get("shop") == "mall" or kind == "retail":
                cls = "mall"
            elif MALLISH.search(r.name) or any(n.get("shop") == "mall" for n in r.pois):
                cls = "mall"
            elif r.typo == "condo" and r.zone in ("COMMERCIAL & RESIDENTIAL", "WHITE") and A[p["id"]] > 2500 and shops >= 8:
                cls = "mall"
            elif r.typo in ("glass-tower", "brutalist") and shops >= 15 and A[p["id"]] > 2500 and not is_hotel(r):
                cls = "mall"
            elif (t.get("amenity") or r.tags.get("amenity")) == "parking" and r.typo != "hdb":
                cls = "utility"
            elif kind in ("parking", "garage"):
                cls = "utility"
        elif h >= 35:
            if kind in RES_T:
                cls = "condo" if r.typo not in ("hdb", "brutalist") else None
            elif kind == "hotel" or t.get("tourism") == "hotel" or re.search(r"hotel|h[oô]tel|fairmont|hilton", name, re.I):
                cls = "brutalist" if r.typo == "brutalist" else "glass-tower" if h >= 55 else "modern-midrise"
                if cls == r.typo and t.get("building:material") in (None, material(r)):
                    cls = None
            elif kind in ("office", "commercial") and r.typo in ("condo", "mall"):
                cls = "glass-tower" if h >= 55 else "modern-midrise"
        if cls and cls != r.typo:
            kit = kit_for(r, cls, h, t.get("building:material"))
            if kit != r.kit:
                out[p["id"]] = (cls, kit)
    return out


def era(r, y=None):
    y = y or r.year
    if y is None:
        if r.typo in ("shophouse", "colonial"):
            return "pre-war"
        return None
    for lim, e in ((1946, "pre-war"), (1965, "post-war"), (1985, "1970s"), (2000, "1990s"), (2015, "2000s")):
        if y < lim:
            return e
    return "contemporary"


def check(typo):
    assert typo in TYPOLOGIES, typo
    return typo


def counts(recs):
    return dict(collections.Counter(r.typo for r in recs).most_common())
