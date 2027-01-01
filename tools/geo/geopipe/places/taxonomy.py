"""Fixed category enum and mappings from OSM tags and the Overture taxonomy."""
import re

# category -> (base prominence, typical storefront width m, street-front priority)
CATEGORIES = {
    "cafe": (0.30, 7.0, 0.9),
    "restaurant": (0.30, 8.0, 0.9),
    "fast_food": (0.25, 6.0, 0.85),
    "bakery": (0.25, 6.0, 0.85),
    "hawker": (0.55, 20.0, 1.0),
    "bar": (0.28, 7.0, 0.85),
    "nightlife": (0.32, 8.0, 0.7),
    "convenience": (0.22, 7.0, 0.85),
    "supermarket": (0.32, 14.0, 0.9),
    "retail": (0.22, 7.0, 0.75),
    "fashion": (0.24, 7.0, 0.8),
    "mall": (0.50, 25.0, 0.0),
    "bank": (0.32, 10.0, 0.8),
    "finance": (0.16, 5.0, 0.55),
    "hotel": (0.40, 12.0, 0.75),
    "office": (0.10, 6.0, 0.15),
    "civic": (0.32, 14.0, 0.4),
    "worship": (0.45, 12.0, 0.7),
    "museum": (0.48, 16.0, 0.85),
    "culture": (0.35, 12.0, 0.7),
    "attraction": (0.42, 12.0, 0.0),
    "park": (0.38, 12.0, 0.0),
    "entertainment": (0.33, 10.0, 0.6),
    "fitness": (0.25, 9.0, 0.5),
    "clinic": (0.22, 7.0, 0.6),
    "pharmacy": (0.25, 7.0, 0.8),
    "beauty": (0.18, 6.0, 0.65),
    "education": (0.28, 10.0, 0.4),
    "services": (0.15, 5.0, 0.5),
    "transit": (0.55, 12.0, 0.0),
}

GROUP = {
    **dict.fromkeys(("cafe", "restaurant", "fast_food", "bakery", "bar", "nightlife", "hawker"), "food"),
    **dict.fromkeys(("convenience", "supermarket", "retail", "fashion", "pharmacy"), "shop"),
    **dict.fromkeys(("bank", "finance"), "money"),
    **dict.fromkeys(("office", "services", "civic"), "work"),
    **dict.fromkeys(("museum", "culture", "attraction", "park", "entertainment"), "visit"),
}


def group(cat):
    return GROUP.get(cat, cat)


# Share of these is usually run from an upstairs unit in multi-tenant buildings.
UPSTAIRS = {"office", "fitness", "education", "beauty", "clinic", "nightlife", "entertainment", "services", "culture"}
FOOD = {"cafe", "restaurant", "fast_food", "bakery"}
# Places that occupy a whole building when they are its namesake.
ANCHOR = {"hotel", "mall", "hawker", "worship", "museum", "civic", "education", "culture", "entertainment", "clinic", "bank",
          "supermarket", "fitness", "attraction", "transit"}


def _table(spec):
    out = {}
    for cat, vals in spec.items():
        for v in vals.split():
            out[v] = cat
    return out


OSM_AMENITY = _table({
    "cafe": "cafe internet_cafe",
    "restaurant": "restaurant canteen biergarten",
    "fast_food": "fast_food",
    "bakery": "ice_cream",
    "hawker": "food_court marketplace",
    "bar": "bar pub",
    "nightlife": "nightclub karaoke_box stripclub",
    "bank": "bank",
    "finance": "atm bureau_de_change money_transfer payment_centre",
    "clinic": "clinic doctors dentist hospital veterinary healthcare",
    "pharmacy": "pharmacy",
    "education": "school university college kindergarten childcare language_school music_school dancing_school prep_school "
                 "training driving_school research_institute cooking_school",
    "worship": "place_of_worship monastery",
    "culture": "theatre arts_centre concert_hall conference_centre exhibition_centre music_venue library planetarium",
    "civic": "community_centre police townhall courthouse fire_station social_facility public_building social_centre "
             "post_office embassy",
    "entertainment": "cinema events_venue casino gambling studio love_hotel",
    "fitness": "dojo",
    "beauty": "spa",
    "office": "coworking_space",
    "services": "fuel car_rental car_wash boat_rental post_depot",
    "transit": "bus_station ferry_terminal",
})
OSM_SHOP = _table({
    "convenience": "convenience kiosk general newsagent",
    "supermarket": "supermarket",
    "bakery": "bakery pastry confectionery chocolate dairy candy",
    "cafe": "tea bubble_tea",
    "fashion": "clothes shoes jewelry watches bag boutique fashion_accessories fashion leather tailor fabric hat wool "
               "bridal sewing perfumery",
    "beauty": "beauty hairdresser massage tattoo hairdresser_supply cosmetics",
    "pharmacy": "chemist medical_supply herbalist",
    "mall": "mall",
    "finance": "money_lender pawnbroker lottery bookmaker",
    "services": "travel_agency laundry dry_cleaning copyshop locksmith repair photo_studio funeral_directors estate_agent "
                "ticket storage_rental rental",
    "education": "childcare",
})
OSM_TOURISM = _table({
    "hotel": "hotel hostel guest_house motel apartment chalet",
    "museum": "museum",
    "culture": "gallery",
    "attraction": "attraction theme_park zoo aquarium viewpoint",
})
OSM_LEISURE = _table({
    "park": "park garden nature_reserve water_park",
    "fitness": "fitness_centre sports_centre sports_hall dance stadium ice_rink horse_riding golf_course marina climbing",
    "entertainment": "amusement_arcade bowling_alley escape_game indoor_play adult_gaming_centre hackerspace miniature_golf "
                     "trampoline_park",
    "nightlife": "karaoke dance_hall",
    "beauty": "sauna spa",
})
OSM_CRAFT = _table({"fashion": "tailor dressmaker jeweller", "bakery": "confectionery caterer", "retail": "brewery winery"})
OSM_BUILDING = _table({
    "worship": "church temple mosque cathedral chapel synagogue shrine",
    "hotel": "hotel",
    "education": "school university college kindergarten",
    "clinic": "hospital",
    "civic": "government public civic",
})
OSM_HISTORIC = set("monument memorial castle fort ruins archaeological_site manor tomb heritage memorial_hall "
                   "city_gate wayside_shrine building ship".split())

HAWKER_NAME = re.compile(
    r"food ?(court|cent(re|er)|hall|village|place|junction|republic|opera|dynasty|arena|hub|avenue|paradise|fare)|hawker|market|"
    r"kopitiam|koufu|coffee ?(shop|house)|eating house|coffeeshop|rasapura|foodgle|eatalley|eat ?at|foodfare|"
    r"makansutra|lau pa sat|tim ?bre|old airport road|美食阁|美食中心|小贩|熟食|zion riverside|people'?s park|satay by the bay|"
    r"canteen|makan place|food street|gourmet paradise|happy hawkers|food city|my kampung|malaysia boleh|"
    r"malaysia chiak|supertree dining|broadway foodcourt|ntuc foodfare", re.I)


BRIDAL = re.compile(r"\bbridal\b|\bweddings?\b(?!.*(venue|hall|chapel))|gown|婚纱|婚紗", re.I)
LENDER = re.compile(r"\bcredit\b(?! (?:agricole|suisse|mutuel))|money ?lend|\bloans?\b|lending|remit|money ?chang|money ?exchange|pawn|western union|moneylink", re.I)


def fix_category(cat, sub, name):
    """Name-based corrections for frequent mislabelling."""
    if cat in ("entertainment", "culture", "retail", "services", "beauty") and BRIDAL.search(name):
        return "fashion", "bridal"
    if cat == "bank":
        if LENDER.search(name) and not re.search(r"bank\b", name, re.I):
            return "finance", "bureau_de_change" if re.search(r"chang|exchange|western|remit", name, re.I) else "money_lender"
    elif LENDER.search(name) and re.search(r"western union|money ?lend", name, re.I) and cat not in ("office",):
        return "finance", "bureau_de_change" if "western" in name.lower() else "money_lender"
    return cat, sub


def osm_category(t):
    """(category, subcategory) for an OSM tag set, or None."""
    if any(k.startswith(("disused:", "abandoned:", "was:", "demolished:", "removed:")) and k.split(":")[1] in
           ("amenity", "shop", "tourism", "leisure", "office") for k in t) and not any(k in t for k in ("amenity", "shop")):
        return None
    if t.get("disused") == "yes" or t.get("abandoned") == "yes" or t.get("opening_hours") in ("closed",) \
            or "end_date" in t and not t.get("historic"):
        return None
    a, s, tr, le, o = (t.get(k, "").split(";")[0] or None for k in ("amenity", "shop", "tourism", "leisure", "office"))
    if s in ("vacant", "no", "erotic", "cannabis"):
        return None
    name = t.get("name", "")
    if a in OSM_AMENITY:
        cat, sub = OSM_AMENITY[a], a
        if a in ("stripclub", "love_hotel"):
            return None
        if a == "food_court" and "building" not in t and not HAWKER_NAME.search(name) and not t.get("_big"):
            cat, sub = "fast_food", "eatery"
        if a == "marketplace":
            if not HAWKER_NAME.search(name) or re.search(r"flea|night market|street market", name, re.I):
                cat = "mall"
        if cat in FOOD and t.get("cuisine"):
            sub = t["cuisine"].split(";")[0].strip()
        if a == "place_of_worship":
            sub = t.get("religion") or a
        if a == "dojo":
            sub = "martial_arts"
        return cat, sub
    if s:
        return OSM_SHOP.get(s, "retail"), ("shop" if s == "yes" else s)
    if "healthcare" in t and t["healthcare"] not in ("laboratory", "no"):
        return ("pharmacy" if t["healthcare"] == "pharmacy" else "clinic"), t["healthcare"]
    if tr in OSM_TOURISM:
        return OSM_TOURISM[tr], tr
    if t.get("attraction") in ("big_wheel", "amusement_ride", "roller_coaster", "water_slide"):
        return "attraction", t["attraction"]
    if t.get("tourism") == "artwork" and t.get("wikidata"):
        return "attraction", "artwork"
    if a == "fountain" and (t.get("wikidata") or t.get("tourism")):
        return "attraction", "fountain"
    if le in OSM_LEISURE:
        if le == "garden" and not (t.get("wikidata") or t.get("wikipedia") or t.get("fee") == "yes"):
            return None
        return OSM_LEISURE[le], (t.get("sport", "").split(";")[0] or le) if le in ("sports_centre", "fitness_centre") else le
    if o and o not in ("no", "vacant"):
        if o in ("government", "diplomatic", "administrative"):
            return "civic", o
        if o == "estate_agent":
            return "services", o
        return "office", ("office" if o == "yes" else o)
    c = t.get("craft")
    if c:
        return OSM_CRAFT.get(c, "services"), c
    h = t.get("historic")
    if h in OSM_HISTORIC and (t.get("wikidata") or h in ("monument", "castle", "fort", "city_gate")) and "building" not in t:
        return "attraction", h
    if h and t.get("wikidata") and "building" in t:
        return "attraction", "historic_building"
    if t.get("railway") == "station" or t.get("public_transport") == "station" and t.get("railway"):
        if t.get("station") in (None, "subway", "monorail", "light_rail") or t.get("subway") == "yes":
            return "transit", t.get("station", "subway")
        return None
    b = t.get("building")
    if b in OSM_BUILDING and not a and (t.get("wikidata") or b not in ("public", "civic", "government")):
        return OSM_BUILDING[b], b
    if t.get("club") == "sport":
        return "fitness", "sports_club"
    return None


# Overture taxonomy node -> category. Deepest match wins. None drops the record.
OVT = _table({
    "cafe": "casual_eatery cafe non_alcoholic_beverage_venue",
    "restaurant": "food_and_drink restaurant bistro diner fondue_restaurant tapas_bar delicatessen",
    "fast_food": "fast_food_restaurant food_truck_stand sandwich_shop bagel_shop street_vendor",
    "bakery": "bakery candy_store dessert_shop patisserie_cake_shop",
    "hawker": "food_court",
    "bar": "alcoholic_beverage_venue gastropub",
    "nightlife": "nightlife_venue karaoke_venue",
    "convenience": "convenience_store kiosk",
    "supermarket": "grocery_store superstore supermarket warehouse_club_store hypermarket",
    "retail": "shopping betting_center farmers_market market flea_market",
    "fashion": "fashion_and_apparel_store second_hand_clothing_store sewing_and_alterations",
    "mall": "shopping_mall",
    "bank": "bank_or_credit_union bank trust_bank savings_bank credit_union",
    "finance": "atm currency_exchange installment_loans pawn_shop lottery_vendor money_transfer_service check_cashing_payday_loans "
               "foreign_exchange check_cashing",
    "hotel": "lodging",
    "office": "services_and_business airline research_institute",
    "civic": "government_office public_safety_service community_center civic_center post_office",
    "worship": "place_of_worship religious_landmark",
    "museum": "museum",
    "culture": "art_gallery performing_arts_venue library cultural_center auditorium exhibition_and_trade_fair_venue event_venue",
    "attraction": "historic_site memorial_site amusement_attraction animal_attraction science_attraction sculpture_park",
    "park": "park garden national_park",
    "entertainment": "arts_and_entertainment gaming_venue movie_theater stadium_arena festival_venue bowling_alley escape_room "
                     "indoor_playcenter laser_tag miniature_golf_course pool_billiards adventure_sport sky_diving skating_rink",
    "fitness": "sport_or_fitness_facility sport_or_recreation_club sports_and_recreation martial_arts_club",
    "clinic": "health_care veterinary_care surgery",
    "pharmacy": "pharmacy_and_drug_store medical_supply_store",
    "beauty": "personal_or_beauty_service wellness_service",
    "education": "education",
    "services": "laundry_service printing_service shipping_or_delivery_service travel_service vehicle_service animal_or_pet_service "
                "rental_service gas_station fueling_station it_service_and_computer_repair shoe_repair employment_agency "
                "spiritual_advising recreational_equipment_rental dry_cleaning photography_service",
})
OVT_DROP = set("""geographic_entities private_lodging holiday_rental_home campground rv_park housing_or_property_service
adult_entertainment_venue adult_store gun_and_ammo_store smoke_and_vape_store home_health_care pet_breeder food_service
life_coach image_consultant health_coaching fitness_trainer golf_instructor sport_league sport_team sport_court sport_field
swimming_pool skate_park playground dog_park recreational_trail_or_path parking ground_transport_facility_or_service
air_transport_facility_or_service water_transport_facility_or_service ev_charging_station travel_and_transportation
military_site public_facility public_utility sculpture_statue street_art pop_up_store junkyard home_service agricultural_service
ambulance_or_ems_service medical_transportation abuse_and_addiction_treatment_center abortion_clinic homeless_shelter
vending_machine_supplier aircraft_dealer food_delivery_service""".split())
# Only used to corroborate OSM/official records; never added on their own.
OVT_CORROBORATE = set("""historic_site park monument cemetery sculpture_park amusement_attraction arts_and_entertainment
sports_and_recreation""".split())

# Weak, frequently-mislabelled or thin Overture branches get a higher confidence bar.
OVT_STRICT = set("""services_and_business community_and_government social_or_community_service civic_organization religious_organization
medical_service research_institute vehicle_dealer warehouse_club_store campus_building hospital travel_service music_venue
event_venue """.split())

WORSHIP_NAME = re.compile(r"temple|church|mosque|masjid|cathedral|chapel|kovil|koil|gurdwara|synagogue|kongsi|tokong|\b(tng|si|see|keng|bio)\b|教会|教堂|寺|庙|廟|宫|宮", re.I)
ASSOC_NAME = re.compile(r"association|huay kuan|huey kuan|wui kun|kongsi|clan|community (club|cent)|会馆|會館|公会|公會", re.I)
ANCHOR_HOSPITAL = re.compile(r"hospital|medical cent(re|er)|heart cent|cancer cent|eye cent|dental cent|polyclinic", re.I)


ATM_NAME = re.compile(r"\b(atm|cash ?point|axs|kiosk|smart ?teller|e-?lobby)\b", re.I)
MUSEUM_NAME = re.compile(r"museum|gallery|heritage|memorial|history centre|博物馆|纪念", re.I)


def overture_category(primary, hierarchy, name):
    """(category, subcategory, mode) with mode 'add' | 'strict' | 'corroborate'; or None."""
    h = list(hierarchy or [])
    if primary and (not h or h[-1] != primary):
        h.append(primary)
    if not h:
        return None
    leaf = h[-1]
    cat = node = None
    for n in reversed(h):
        if n in OVT_DROP:
            return None
        if n in OVT:
            cat, node = OVT[n], n
            break
    root = h[0]
    mode = "add"
    if "religious_organization" in h:
        if not WORSHIP_NAME.search(name):
            return None
        cat, node, mode = "worship", "religious_organization", "strict"
    elif root == "community_and_government" and cat is None:
        if not ASSOC_NAME.search(name):
            return None
        cat, node, mode = "civic", "association", "add"
        leaf = "association"
    if cat is None:
        return "office", leaf, "corroborate"
    if any(n in OVT_CORROBORATE for n in h) and node in OVT_CORROBORATE:
        mode = "corroborate"
    elif mode == "add" and len(h) == 1 and root not in ("food_and_drink", "shopping"):
        mode = "strict"
    elif any(n in OVT_STRICT for n in h) and cat in ("office", "civic", "supermarket", "retail", "education", "clinic", "services", "culture"):
        mode = "strict"
    if cat == "hawker" and not HAWKER_NAME.search(name):
        cat, leaf = "fast_food", "eatery"
    if cat == "clinic" and "hospital" in h and not ANCHOR_HOSPITAL.search(name):
        leaf, mode = "clinic", "add"
    if leaf == "atm" or cat == "bank" and ATM_NAME.search(name):
        return None
    if cat == "museum" and not MUSEUM_NAME.search(name):
        mode = "corroborate"
    if cat in ("mall", "hotel") or (leaf == "cafeteria" or cat == "hawker") and re.search(r"\b(canteen|cafeteria)$", name, re.I):
        mode = "corroborate"  # malls and hotels come from OSM and the official register
    if leaf in ("karaoke", "karaoke_venue"):
        cat = "nightlife"
    if "food_court" in h and cat == "hawker":
        leaf = "food_court"
    sub = leaf
    if cat == "restaurant":
        sub = re.sub(r"_restaurant$", "", leaf)
    elif cat == "worship":
        sub = re.sub(r"_place_of_worship$", "", leaf)
    elif cat in ("retail", "fashion") and sub.endswith("_store"):
        sub = sub[:-6]
    return cat, sub, mode
