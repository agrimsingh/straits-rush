"""Address parsing, normalization and display casing."""
import re

ABBR = {"RD": "ROAD", "AVE": "AVENUE", "ST": "STREET", "DR": "DRIVE", "CRES": "CRESCENT", "BT": "BUKIT",
        "UPP": "UPPER", "LOR": "LORONG", "JLN": "JALAN", "KG": "KAMPONG", "TG": "TANJONG", "C'WEALTH": "COMMONWEALTH",
        "CTRL": "CENTRAL", "PL": "PLACE", "TER": "TERRACE", "CL": "CLOSE", "PK": "PARK", "GDNS": "GARDENS", "GDN": "GARDEN",
        "HTS": "HEIGHTS", "NTH": "NORTH", "STH": "SOUTH", "CTR": "CENTRE", "MKT": "MARKET", "IND": "INDUSTRIAL",
        "EST": "ESTATE", "SQ": "SQUARE", "BLVD": "BOULEVARD", "LN": "LANE"}
EMPTY = {"", "NIL", "NULL", "NA", "N/A", "NONE", "-", "N.A."}


def clean(v):
    if v is None:
        return None
    v = re.sub(r"\s+", " ", str(v).replace("’", "'").replace("`", "'")).strip()
    return None if v.upper() in EMPTY else v


def postcode(v):
    v = clean(v)
    if not v:
        return None
    v = re.sub(r"\.0+$", "", v)
    if re.fullmatch(r"\d{5,6}", v):
        return v.zfill(6)
    return find_postcode(v)


def find_postcode(text):
    if not text:
        return None
    t = str(text).upper()
    m = re.findall(r"(?:SINGAPORE|S'PORE|S\(|\bS|POSTAL)\s*[(,: -]*\s*(\d{6})\b", t) or re.findall(r"(?<![\d#-])(\d{6})\s*\)?\s*$", t.strip())
    return m[-1] if m else None


def street(s):
    """Canonical uppercase street with HDB abbreviations expanded."""
    s = clean(s)
    if not s:
        return ""
    toks = [t for t in re.split(r"[\s,.]+", s.upper()) if t]
    out = []
    for i, t in enumerate(toks):
        if t == "ST" and i == 0 and len(toks) > 1:
            out.append("SAINT")
        else:
            out.append(ABBR.get(t, t))
    return " ".join(out)


def block(s):
    s = clean(s)
    if not s:
        return ""
    return re.sub(r"^(BLK|BLOCK|NO\.?)\s+", "", s.upper()).replace(" ", "")


def base_block(s):
    m = re.match(r"\d+", block(s))
    return m.group() if m else block(s)


def normalize(q):
    """Key for geocoded lookups: the postcode when one is present, else canonical '<BLOCK> <STREET>'."""
    q = clean(q) or ""
    pc = postcode(q)
    if pc:
        return pc
    q = q.upper()
    q = re.split(r"\bSTALL\s*(?:NO\b|#|\d)|#|\bLEVEL\s+\d|\b(?:\d+(?:ST|ND|RD|TH)|GROUND|FIRST)\s+(?:STOREY|FLOOR|LEVEL)", q)[0]
    q = re.sub(r"\([^)]*\)", " ", q).strip(" ,")
    m = re.match(r"^([A-Z].+?)[\s,]+(?:BLK|BLOCK)\s+(\d+[A-Z]?)\b", q)
    if m:
        return f"{block(m.group(2))} {street(m.group(1))}"
    m = re.match(r"^(?:(?:BLK|BLOCK|NO\.?)\s+)?(\d+[A-Z]?)[\s,]+(.+)$", q)
    if m:
        return f"{block(m.group(1))} {street(m.group(2))}"
    return street(q)


def split_key(k):
    m = re.match(r"^(\d+[A-Z]?) (.+)$", k)
    return m.groups() if m else ("", k)


KEEP = set("""ACG ACJC ACS AECOM AIA AIG AJC ANZ AXA AYE BCA BKE BOC CAAS CAG CEA CIMB ECA ECP EDB EMC ESR ESSO FHA GE GIC
IBM IBN ICA ICBC IDA IDC IES IFC IHH II III IKEA IMDA IMH IMM ING IOI IRAS IRDA ISCA ISEAS ISO ISOC ISP IST
ITE ITU IV IX KGI KPE KWE MAS MCE MCI MDIS MHA MOE MOF MOH MOM MSA MU MUIS NAC NEA NUH NUS OCBC OSA OUB OUE
PIE POSB PSA PUB RGE SAA SAC SAF SAFRA SAJC SCI SEC SIA SICC SICCI SIF SILE SIM SIT SLA SLE SPCA SSA SSI STA
SUSS SUTD TPE UE UEI UEM UIC UIS UOB UOC UOI UOL UOM URA URI UWC UWCSEA VI VII VIII VWO YHA YMCA YWCA APS MMI NAFA TAS""".split())
LOWER = {"AT", "OF", "THE", "AND", "ON", "BY", "IN", "FOR", "DE", "TO"}
SPECIAL = {"MCDONALD'S": "McDonald's", "MCDONALDS": "McDonalds", "MCKINSEY": "McKinsey", "MCNALLY": "McNally",
           "ONE-NORTH": "one-north", "BLK": "Blk", "S.E.A": "S.E.A", "CAPITASKY": "CapitaSky", "ARTSCIENCE": "ArtScience", "MASTERCARD": "Mastercard", "ST.ANDREW'S": "St. Andrew's"}


def _cap(w):
    return re.sub(r"[a-z]", lambda m: m.group().upper(), w.lower(), count=1)


def _word(w, first):
    m = re.fullmatch(r"([(\"]*)(.*?)([)\",:;]*)", w)
    pre, core, post = m.groups()
    first = first or "(" in pre
    if core in SPECIAL:
        core = SPECIAL[core]
    elif core in KEEP or re.fullmatch(r"\d+[A-Z]{0,3}", core) and not re.fullmatch(r"\d+(ST|ND|RD|TH)", core):
        pass
    elif re.fullmatch(r"\d+(ST|ND|RD|TH)", core):
        core = core.lower()
    elif not first and core in LOWER:
        core = core.lower()
    elif re.search(r"[-/@]", core[1:-1]):
        core = "".join(p if p in ("-", "/", "@") else _word(p, True) for p in re.split(r"([-/ @])", core))
    elif core.isalpha() and 2 <= len(core) <= 4 and not re.search(r"[AEIOUY]", core) and core not in ("ST", "RD", "DR", "MT", "JR"):
        pass
    else:
        core = _cap(core)
    return pre + core + post


def title(s):
    s = clean(s)
    if not s:
        return None
    s = re.sub(r"\s*\(U/C\)$", "", s, flags=re.I) or s
    if not s.isupper():
        return s
    return " ".join(_word(w, i == 0) for i, w in enumerate(s.split(" ")))


def street_title(s, known=None):
    """Prefer the spelling already used by OSM in this area."""
    k = street(s)
    if not k:
        return None
    return (known or {}).get(k) or " ".join(w.capitalize() if w != "ECP" else w for w in k.split(" "))


def v0_address(hn, st, pc, house=None):
    """Same shape and text rule as geopipe.buildings.address."""
    text = " ".join(v for v in (hn, st) if v)
    if pc:
        text = f"{text}, Singapore {pc}" if text else f"Singapore {pc}"
    return {"houseNumber": hn, "street": st, "postcode": pc, "houseName": house, "text": text or house}


GENERIC = re.compile(r"^((MULTI[- ]?STOREY|MULTI[- ]?STORY|MSCP)?\s*(CAR ?PARK|PARKING).*|BLOCK\s*\d+\w*|BLK\s*\d+\w*|BIN CENTRE|"
                     r".*ELECTR\w* SUB[- ]?STATION|SUB[- ]?STATION.*|(PRECINCT |COMMUNITY )?PAVILION|SHELTER|"
                     r"TEMPORARY .*|CONSTRUCTION SITE|WORKSITE|SITE OFFICE|VOID DECK|MULTI[- ]?PURPOSE HALL|DROP[- ]?OFF.*|"
                     r".*CONSERVATION AREA|MSCP\b.*|\d+[A-Z]?|.*LINK ?WAY|OVERHEAD BRIDGE|LOBBY.*|GUARD ?HOUSE|SWITCH ?ROOM|PUMP ?HOUSE|TOILETS?)$")
TENANT = re.compile(r"(EMBASSY|CONSULATE|HIGH COMMISSION|TRADE OFFICE|REPRESENTATIVE OFFICE|ECONOMIC AND CULTURAL OFFICE)")


def generic_name(n):
    return bool(n and GENERIC.match(n.upper()))
