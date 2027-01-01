"""Name cleaning, scripts, signage text, address and unit parsing."""
import html, re, unicodedata

# ---------- scripts
SCRIPTS = [  # ISO 15924
    ("Hani", "\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff"),
    ("Jpan", "\u3040-\u30ff\u31f0-\u31ff"),
    ("Kore", "\uac00-\ud7af\u1100-\u11ff\u3130-\u318f"),
    ("Taml", "\u0b80-\u0bff"),
    ("Thai", "\u0e00-\u0e7f"),
    ("Arab", "\u0600-\u06ff"),
    ("Deva", "\u0900-\u097f"),
    ("Mymr", "\u1000-\u109f"),
    ("Cyrl", "\u0400-\u04ff"),
]
SCRIPT_RE = [(s, re.compile(f"[{r}]")) for s, r in SCRIPTS]
HAN = "\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff"
KANA = "\u3040-\u30ff"
TAMIL = "\u0b80-\u0bff"
NONLATIN = "".join(r for _, r in SCRIPTS)
LATIN_RE = re.compile("[A-Za-z\u00c0-\u024f]")
CJK_RE = re.compile(f"[{HAN}{KANA}\uac00-\ud7af]")


def scripts(text):
    if not text:
        return []
    out = []
    if LATIN_RE.search(text):
        out.append("Latn")
    found = [s for s, r in SCRIPT_RE if r.search(text)]
    if "Jpan" in found and "Hani" in found:
        found.remove("Hani")
    return out + found


def is_zh(t):
    return bool(t) and bool(re.search(f"[{HAN}]", t)) and not re.search(f"[{KANA}\uac00-\ud7af]", t)


def is_ta(t):
    return bool(t) and bool(re.search(f"[{TAMIL}]", t))


def latin_only(t):
    return bool(t) and bool(LATIN_RE.search(t)) and not re.search(f"[{NONLATIN}]", t)


# ---------- cleaning
EMOJI = re.compile("[\U0001F000-\U0001FAFF\u2600-\u27bf\ufe0f\u200b-\u200f\u2060\ufeff\ue000-\uf8ff\u2b00-\u2bff]")
PHONE = re.compile(r"(?:\+?65[\s-]?)?\b[689]\d{3}[\s-]?\d{4}\b|\b1[89]00[\s-]?\d{3}[\s-]?\d{4}\b|\w{0,3}_?\d{9,}")
EMAIL = re.compile(r"\S+@\S+\.\w{2,}")
URL = re.compile(r"(?:https?://|www\.)\S+", re.I)
SMALL_WORDS = {"of", "and", "the", "at", "by", "in", "on", "de", "la", "le", "to", "for", "or", "&", "a", "with", "del", "di", "du"}
KEEP_UPPER = {"BBQ", "TCM", "KTV", "MRT", "CBD", "MBS", "SGH", "DBS", "OCBC", "UOB", "POSB", "HSBC", "KFC", "NTUC", "SG", "UK", "USA",
              "PSB", "SMU", "NUS", "NTU", "ABC", "II", "III", "IV", "XXI", "MBFC", "OUE", "UOL", "CDL", "SAFRA", "YMCA", "YWCA",
              "CHIJ", "NPC", "HDB", "LTA", "URA", "IRAS", "ICA", "MOE", "MOH", "MAS", "PCF", "DJ", "TV", "IT", "VR", "NY", "HK",
              "JP", "KL", "ACS", "STPI", "TCC", "VIP", "SCC", "IOI", "CSC", "NLB", "SAM", "NHB", "NAC", "BP", "SPC", "GG"} - {"PS"}


def title(s):
    words = s.split(" ")
    out = []
    for i, w in enumerate(words):
        core = re.sub(r"[^A-Za-z0-9]", "", w)
        if core in KEEP_UPPER or (len(core) <= 5 and core.isalpha() and not re.search("[AEIOUY]", core)) or re.search(r"\d|&", w) \
                or (len(core) <= 2 and core.isalpha() and core.lower() not in SMALL_WORDS | {"my", "mr", "dr", "st", "oh", "go", "be", "we", "so", "up", "me", "do", "ha", "ho", "no", "he", "yu", "li", "wu", "xu", "ah", "fu", "yi", "hi", "co", "ji", "ma", "bo", "ko", "su", "mi", "po", "lu", "gu", "hu", "si", "ke", "mo", "ta"}):
            out.append(w)
        elif i and w.lower() in SMALL_WORDS:
            out.append(w.lower())
        else:
            lw = re.sub(r"(^|[-/(])([a-z])", lambda m: m.group(1) + m.group(2).upper(), w.lower())
            lw = re.sub(r"^Mc([a-z])", lambda m: "Mc" + m.group(1).upper(), lw)
            out.append(lw.replace("'S", "'s"))
    return " ".join(out)


def clean_name(s, recase=False):
    if not s:
        return ""
    s = html.unescape(s).replace("\u00a0", " ").replace("（", "(").replace("）", ")")
    s = s.replace("’", "'")
    s = EMAIL.sub("", URL.sub("", s))
    s = EMOJI.sub("", s)
    if re.search(r"\d{4}", s):
        s = re.sub(r"\b(tel|call|whatsapp|hp|contact)\b[:.]?\s*(?=[+(\d])", "", s, flags=re.I)
        s = PHONE.sub("", s)
    s = re.sub(r"\s+", " ", s).strip(" ,;|-–—_:*~/")
    s = re.sub(r"'S\b", "'s", s) if not s.isupper() else s
    if recase and s.isupper() and len(s) > 3:
        s = title(s)
    return s


LEGAL_STRICT = re.compile(r"[\s,.]*\(?\b(?:(?:co|company)\.?,?\s*)?(?:pte\.?\s*\.?\s*(?:ltd|limited)?|private limited|pvt\.?\s*ltd|sdn\.?\s*bhd|"
                          r"llp|ltd|limited|llc|l\.l\.c|inc|incorporated|gmbh|berhad)\b\.?\)?\s*(?=$|[\s,(\-–@|])", re.I)


def strip_legal(s):
    t = LEGAL_STRICT.sub(" ", s)
    t = re.sub(r"\s+", " ", t).strip(" ,.-")
    t = re.sub(r"\(\s*\)", "", t).strip()
    return t if len(t) >= 2 else s


# ---------- bilingual split
def split_scripts(name):
    """{'latin':..., 'zh':..., 'ta':...} cut out of one real mixed-script name."""
    out = {}
    if not re.search(f"[{NONLATIN}]", name):
        if LATIN_RE.search(name):
            out["latin"] = name
        return out
    if is_zh(name):
        runs = re.findall(f"[{HAN}]+(?:(?:\\s|·|・|、)+[{HAN}]+)*", name)
        if runs:
            out["zh"] = " ".join(r.strip() for r in runs)
    if is_ta(name):
        runs = re.findall(f"[{TAMIL}]+(?:\\s+[{TAMIL}]+)*", name)
        out["ta"] = " ".join(runs)
    # Latin remainder: drop non-Latin runs and anything bracketed around them
    rest = re.sub(f"\\([^()a-zA-Z]*[{NONLATIN}][^()]*\\)", " ", name)
    rest = re.sub(f"[{NONLATIN}]+(?:(?:\\s|·|・|、|，|。)+[{NONLATIN}]+)*", "\x00", rest)
    parts = [re.sub(r"\s+", " ", p).strip(" ,;|-–—/:.&+") for p in rest.split("\x00")]
    parts = [p for p in parts if p]
    good = [p for p in parts if len(LATIN_RE.findall(p)) >= 2]
    if good and len(good) <= 1:
        p = good[0]
        m = re.fullmatch(r"\((.*)\)", p)
        if m:
            p = m.group(1)
        if p.count("(") == p.count(")") and len(p) >= 2:
            out["latin"] = p.strip()
    elif len(good) > 1 and len(good) == len(parts) and all(g.count("(") == g.count(")") for g in good):
        out["latin"] = max(good, key=len)
    for k in ("zh", "ta"):
        if k in out and not LATIN_RE.search(name):
            out[k] = name
    return out


# ---------- matching key
GENERIC = set("""the a an and of at by in on & restaurant restaurante cafe caffe coffee bar pub bistro eatery kitchen dining house shop
shops store stores outlet branch singapore sg singapore's pte ltd private limited co company group food foods
boutique clinic centre center eating grill""".split())


def fold(s):
    s = unicodedata.normalize("NFKD", s)
    return "".join(c for c in s if not unicodedata.combining(c)).lower()


def norm(s):
    s = fold(s).replace("&", " and ").replace("'", "").replace("+", " and ")
    s = re.sub(rf"[^a-z0-9{NONLATIN}]+", " ", s)
    return s.strip()


def core(s):
    toks = norm(s).split()
    kept = [t for t in toks if t not in GENERIC]
    return " ".join(kept or toks)


def trim_name(s, limit=60):
    """Drop SEO tails from listing names."""
    head, bar, _ = s.partition("|")
    if bar and len(head.strip()) >= 3 and len(s) - len(head) > 12:
        s = head.strip()
    if len(s) <= limit:
        return s
    t = strip_loc(s)
    return t if len(t) <= limit + 10 else shorten(t, limit)


def strip_loc(s):
    """Name without trailing location or marketing clauses."""
    t = re.sub(r"\s*\|.*$", "", s)
    t = re.sub(r"\s*\([^)]*\)\s*", " ", t) if len(re.sub(r"\s*\([^)]*\)\s*", "", t).strip()) >= 3 else t
    t = re.sub(r"\[[^\]]*\]", " ", t)
    for pat in (r"\s*@\s+.*$", r"\s+@.*$", r"\s+[-–—~:]\s+.*$", r",\s+.*$"):
        u = re.sub(pat, "", t)
        if len(u.strip()) >= 3:
            t = u
    return re.sub(r"\s+", " ", t).strip(" -–,@") or s


def match_keys(names):
    keys = set()
    for n in names:
        if not n:
            continue
        parts = split_scripts(n)
        for p in parts.values():
            if latin_only(p) or not re.search(f"[{NONLATIN}]", p):
                k = core(strip_loc(strip_legal(p)))
                if k:
                    keys.add(k)
            else:
                k = re.sub(r"\(.*?\)|\s", "", p)
                if k:
                    keys.add(k)
        if not parts:
            k = norm(n)
            if k:
                keys.add(k)
    return sorted(keys)


# ---------- signage
def width(s):
    return sum(1.8 if CJK_RE.match(c) or re.match(f"[{TAMIL}]", c) else 1 for c in s)


SIGN_TAIL = re.compile(r"[\s,]*(?:\b(?:singapore|s'pore|sg)\b|\bsingapore outlet\b|\boutlet\b|\bbranch\b|\(?sg\)?)$", re.I)
SIGN_MAX = 26


def shorten(s, limit=SIGN_MAX):
    if width(s) <= limit:
        return s
    if " " not in s:
        out = ""
        for c in s:
            if width(out + c) > limit:
                break
            out += c
        return out
    for pat in (r"\s+[-–—/&+:]\s.*$", r"\s+(?:by|at|and|with|in|the)\s.*$", r"[,:].*$"):
        u = re.sub(pat, "", s, flags=re.I)
        if 4 <= len(u) and width(u) <= limit:
            return u.strip()
    out = ""
    for w in s.split(" "):
        if width((out + " " + w).strip()) > limit:
            break
        out = (out + " " + w).strip()
    words = out.split(" ")
    while len(words) > 1 and (words[-1].lower() in SMALL_WORDS or not re.search(r"\w", words[-1])):
        words.pop()
    out = " ".join(words).strip(" ,-&")
    return out if out else s[:limit]


def sign_text(name, brand=None, short=None):
    if short and 2 <= len(short) and width(short) <= SIGN_MAX:
        return short
    s = strip_legal(name)
    parts = split_scripts(s)
    mixed = "latin" in parts and len(parts) > 1
    if mixed:
        native = parts.get("zh") or parts.get("ta")
        lat = _sign_latin(parts["latin"], brand)
        whole = f"{native} {lat}" if s.find(native[:2]) < s.find(parts["latin"][:2]) else f"{lat} {native}"
        if width(whole) <= SIGN_MAX + 6:
            return whole
        return native if width(native) <= SIGN_MAX else shorten(lat)
    if re.search(f"[{NONLATIN}]", s):
        t = re.sub(r"\s*\([^)]*店\)\s*", "", s).strip() or s
        return shorten(t)
    return _sign_latin(s, brand)


def _sign_latin(s, brand):
    s = strip_legal(s)
    if brand and 2 <= len(brand) and fold(s).startswith(fold(brand)) and len(brand) <= SIGN_MAX:
        return brand
    t = strip_loc(s) if (len(s) > 14 or re.search(r"\s@|@\s|\||\(", s)) else s
    for _ in range(2):
        u = SIGN_TAIL.sub("", t).strip(" -–,")
        if len(u) >= 3 and u.lower() not in ("bank of", "university of", "museum of", "the") and u.split(" ")[-1].lower() not in SMALL_WORDS:
            t = u
    t = re.sub(r"\s*\((?:s|sgp|singapore)\)", "", t, flags=re.I).strip()
    return shorten(t or s)


# ---------- units and levels
UNIT = re.compile(r"(?<![\w/.])(#\s*)?(B\s?\d?|LG|UG|M|\d{1,2})([A-Z]?)\s?[-–]\s?([A-Z]?\d{1,4}[A-Z]{0,2})((?:\s?(?:/|&|,|to|-)\s?#?\d{1,4}[A-Z]?)*)(?![\w])", re.I)


def floor_to_level(f):
    f = f.upper().replace(" ", "")
    if f.startswith("B"):
        return -int(f[1:] or 1)
    if f == "LG":
        return -1
    if f in ("UG", "G", "GF"):
        return 0
    if f == "M":
        return 0
    n = int(f)
    return n - 1 if n > 0 else n


def parse_unit(text, strict=True):
    """(unit '#01-23', level, order) or None. strict: bare 'nn-nn' needs a hash or zero padding."""
    if not text:
        return None
    for m in UNIT.finditer(text):
        hsh, f, fsfx, u, more = m.groups()
        fu = f.upper().replace(" ", "")
        if strict and not hsh:
            if fu == "M" or fu == "B":
                continue
            if fu.isdigit() and not (len(fu) == 2 and fu[0] == "0"):
                continue
        if fu.isdigit() and not (1 <= int(fu) <= 70 or (fu == "00" and hsh)):
            continue
        more = re.sub(r"\s+|\s*#", "", more or "").replace(",", "/").replace("&", "/")
        more = re.sub(r"to", "/", more, flags=re.I)[:16]
        flab = fu if not fu.isdigit() else fu.zfill(2)
        unit = f"#{flab}{fsfx.upper()}-{u.upper()}{more.upper()}"
        order = int(re.search(r"\d+", u).group())
        return unit, floor_to_level(fu), order
    return None


ORD = {"first": 1, "ground": 1, "second": 2, "third": 3, "fourth": 4, "fifth": 5, "lobby": 1}


def parse_level(text):
    if not text:
        return None
    t = text
    m = re.search(r"\b(?:basement)\s*(\d)?\b|\bbsmt\s*(\d)?\b|B([1-4])(?![\w])", t, re.I)
    if m:
        return -int(next((g for g in m.groups() if g), 1))
    m = re.search(r"\b(?:level|lvl|lvel|floor|storey)\.?\s*(\d{1,2})\b|\b(\d{1,2})\s?(?:st|nd|rd|th)\s*(?:floor|flr|storey|sty|level)\b|(?<![\w#])L(\d{1,2})(?![\w-])", t, re.I)
    if m:
        n = int(next(g for g in m.groups() if g))
        if 1 <= n <= 70:
            return n - 1
    m = re.search(r"\b(ground|second|third|fourth|fifth|lobby)\s*(?:floor|level)\b", t, re.I)
    if m:
        return ORD[m.group(1).lower()] - 1
    return None


ABBR = {"rd": "road", "st": "street", "ave": "avenue", "av": "avenue", "blvd": "boulevard", "dr": "drive", "ln": "lane", "cres": "crescent",
        "pl": "place", "ter": "terrace", "terr": "terrace", "jln": "jalan", "lor": "lorong", "upp": "upper", "upr": "upper", 
        "ctrl": "central", "pk": "park", "cl": "close", "hwy": "highway", "gdn": "garden", "gdns": "gardens", "hts": "heights",
        "n": "north", "s": "south", "e": "east", "w": "west", "qy": "quay", "bvd": "boulevard", 
        "bt": "bukit", "kg": "kampong", "kampung": "kampong", "tg": "tanjong", "c'wealth": "commonwealth", "lk": "link", "mkt": "market",
        "nth": "north", "sth": "south", "cir": "circle", "wy": "way", "wk": "walk", "hl": "hill", "cr": "crescent", "ctr": "centre", "center": "centre", "lwr": "lower"}


def norm_street(s):
    toks = re.sub(r"[^a-z0-9' ]", " ", fold(s or "")).split()
    out = []
    for i, t in enumerate(toks):
        if t == "st" and i == 0:
            out.append("saint")
        elif t in ("n", "s", "e", "w") and len(toks) < 2:
            out.append(t)
        else:
            out.append(ABBR.get(t, t))
    return " ".join(out).replace("hong kong st", "hongkong st")


def norm_house(h):
    m = re.search(r"(\d{1,4})\s*([A-Za-z])?\b", h or "")
    return (m.group(1).lstrip("0") + (m.group(2) or "").upper()) if m else None


HOUSE = re.compile(r"(?<![\w#/-])(?:no\.?\s*|blk\.?\s*|block\s*)?(\d{1,4})([A-Za-z])?((?:\s?[/&,-]\s?\d{1,4}[A-Za-z]?)*),?\s+((?:[A-Za-z][A-Za-z'.]*)(?:\s+[A-Za-z0-9][A-Za-z'.]*){0,6})", re.I)


def parse_houses(text):
    """Candidate (house, norm street-prefix list) pairs found in free text."""
    out = []
    for m in HOUSE.finditer(text or ""):
        house = m.group(1).lstrip("0") + (m.group(2) or "").upper()
        toks = m.group(4).split()
        out.append((house, [norm_street(" ".join(toks[:k])) for k in range(len(toks), 0, -1)]))
    return out


def extra_houses(text):
    """Further house numbers named in a multi-lot address."""
    m = HOUSE.search(text or "")
    if not m or not m.group(3):
        return []
    a = int(m.group(1))
    rest = [int(v) for v in re.findall(r"\d+", m.group(3))]
    if rest and all(abs(v - a) <= 12 for v in rest):
        if "-" in m.group(3) and len(rest) == 1 and rest[0] > a:
            return [str(v) for v in range(a + (2 if (rest[0] - a) % 2 == 0 else 1), rest[0] + 1, 2 if (rest[0] - a) % 2 == 0 else 1)]
        return [str(v) for v in rest]
    return []


def find_postcode(text):
    m = re.findall(r"(?<![\d#-])(\d{6})(?![\d-])", text or "")
    return m[-1] if m else None


# ---------- junk
CLOSED = re.compile(r"permanently closed|temporarily closed|\(closed\)|\[closed\]|- closed\b|closed down|\bdefunct\b|\(defunct|"
                    r"\bhas moved\b|\bwe(?:'ve| have) moved\b|\(moved\)|\bcoming soon\b|\bopening soon\b|\(?\b(?:former|old|previous) (?:location|address|site|outlet)\b\)?|\(former\)|\brelocated\b|"
                    r"已关闭|已结业|暂停营业|\bfor rent\b|\bfor lease\b|\bto let\b", re.I)
JUNK = re.compile(
    r"\b(?:pte|pre|pt[e3])\.?\s*(?:ltd|limited)(?=[a-z-])|\bpre\.? ltd|\bltdto\b|\bstaff (?:gym|canteen|cafeteria|club|lounge|room)|\bcorporate (?:gym|cafeteria)|"
    r"^(?:gym|gymnasium|fitness|clubhouse|club house|function|bbq|tennis|pool|lobby|spa)\b.*\b(?:at|@)\b|"
    r"\b(?:residence|residences|residents'?|condo\w*|apartments?|condominium)\b.*\b(?:gym|club ?house|pool|lounge)\b|"
    r"\b(?:gym|club ?house|pool)\b.*\b(?:residences?|condo\w*|apartments?)\b|\bsingapoar|"
    r"^(?:asia|china ?town|cbd|downtown)$|"
    r"\bcharytat|\bstowarzyszenie|\b[sś]wi[aą]tecznej pomocy\b|\bcharity event|"
    r"^former\b|"
    r"\bcar ?park\b|\bparking\b|\bcarpark\b|\btoilet|\brestroom|\bwashroom|\bbus stop\b|\btaxi stand\b|\bloading bay\b|\bdrop[- ]?off\b|"
    r"\bpick[- ]?up point\b|\bmain entrance\b|\bentrance\b|\bexit [a-z0-9]\b|\bmeeting room|\bconference room|\bboard ?room|\bpantry\b|"
    r"\bstaff (?:canteen|cafeteria|lounge|room|dining)|\bteam (?:dining|member)|\bmortuary\b|\bmorgue\b|\boperating theat|\bward \d|"
    r"\blift lobby\b|\batrium$|\boverhead bridge\b|\bunderpass\b|\bvending\b|"
    r"\byear[- ]end party\b|\bdinner (?:and|&) dance\b|\bd&d\b|\bbirthday\b|\bwedding of\b|\bpop[- ]?up\b|\bfle[a]? market\b|"
    r"\bhome ?based\b|\bhomebak|\bhome[- ]bak|\bhome service|\bhome tutor|\bhome tuition|\bmobile (?:massage|nail|service|grooming)|"
    r"\bonline (?:shop|store)\b|\bdropship|\bwhatsapp\b|\bpre[- ]?order\b|\bself[- ]collection\b|\bby appointment only\b|"
    r"^(?:my|our|his|her) (?:home|house|office|place|room|condo|flat)\b|'s (?:condo|apartment)\b|"
    r"^(?:test|testing|asdf|untitled|unknown|n/?a|none|null|home|office|singapore|here|somewhere)\W*$|"
    r"\bmrt(?: station| stn)?\s*(?:\(|$)|\b(?:mrt|lrt) (?:station|stn|exit|interchange)|^bus \d|\bcondo(?:minium)?\b|"
    r"地铁站|地鐵站|停车场|停車場|\bescort|\binfinity pool\b|\bswimming pool\b|^pool\b|"
    r"\broom \d{2,}|\bfunction room\b|\bgrand ballroom\b|^ballroom\b|\bballroom\b|"
    r"^\d+[a-z]?\s+[a-z ]+\b(?:road|street|rd|st|avenue|ave|drive|lane|crescent|close|walk|boulevard|blvd|quay|link|place)\b",
    re.I)
GENERIC_ONLY = {"restaurant", "cafe", "café", "coffee shop", "bar", "shop", "store", "hotel", "gym", "fitness center", "fitness centre",
                "cafeteria", "canteen", "lobby", "reception", "office", "food court", "foodcourt", "temple", "church", "spa", "clinic",
                "museum", "gallery", "library", "stage", "toilet", "atm", "bakery", "salon", "market", "lounge", "kitchen",
                "food", "playground", "park", "garden", "roof garden", "roof terrace", "sky garden", "stock broker", "airport",
                "bank", "school", "supermarket", "minimart", "mini mart", "dentist", "pharmacy", "building", "room", "villa",
                "car park", "dining hall", "lounge bar", "gift shop", "souvenir shop", "main lobby", "hotel lobby", "rooftop",
                "coffeeshop", "eating house", "provision shop", "provision store", "barber", "hair salon", "massage", "pilates", "yoga", "bistro", "boutique",
                "eatery", "food stall", "dim sum", "hawker centre", "tapas", "karaoke", "the shop", "purses", "souvenirs"}


def junk_reason(name, strict=True):
    low = name.lower().strip()
    if low in ("the gift shop", "the bar", "the restaurant", "the lobby", "the gym", "the office", "the clinic"):
        return "junk"
    if len(re.sub(r"[\W_]", "", name)) < 2 and not re.search(f"[{HAN}]", name):
        return "junk"
    if name.isdigit():
        return "junk"
    if CLOSED.search(name):
        return "closed"
    if low in GENERIC_ONLY or low.endswith("..."):
        return "junk"
    if strict and (JUNK.search(name) or len(name) > 90 or (re.fullmatch(r"[\w-]+\.(?:com|sg|net|org|co|asia|biz)(?:\.sg)?", low))):
        return "junk"
    return None
