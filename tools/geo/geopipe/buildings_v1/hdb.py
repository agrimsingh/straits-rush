"""Join HDB footprints (street code + block) to HDB property information (street name + block)."""
import collections, csv, io, json, re

import numpy as np
from scipy.optimize import linear_sum_assignment

from . import fetch
from .geo import gov_features

ABBR = {"ROAD": "RD", "STREET": "ST", "AVENUE": "AVE", "DRIVE": "DR", "BUKIT": "BT", "CRESCENT": "CRES", "JALAN": "JLN",
        "NORTH": "NTH", "SOUTH": "STH", "CENTRAL": "CTRL", "LORONG": "LOR", "CLOSE": "CL", "UPPER": "UPP", "PARK": "PK",
        "COMMONWEALTH": "C'WEALTH", "TERRACE": "TER", "PLACE": "PL", "KAMPONG": "KG", "KAMPUNG": "KG", "MARKET": "MKT",
        "GARDENS": "GDNS", "GARDEN": "GDN", "HEIGHTS": "HTS", "TANJONG": "TG", "SQUARE": "SQ", "INDUSTRIAL": "IND",
        "SAINT": "ST."}
LONG = {v: k for k, v in ABBR.items()}
TYPES = {"1room_sold": "1-room", "2room_sold": "2-room", "3room_sold": "3-room", "4room_sold": "4-room",
         "5room_sold": "5-room", "exec_sold": "executive", "multigen_sold": "multi-generation",
         "studio_apartment_sold": "studio", "1room_rental": "1-room", "2room_rental": "2-room",
         "3room_rental": "3-room", "other_room_rental": "other"}


def norm_street(s):
    s = (s or "").upper().replace("’", "'").strip()
    s = re.sub(r"^ST\.? ", "ST. ", s)
    return " ".join(ABBR.get(t, t) for t in s.split())


def long_street(s):
    return " ".join(LONG.get(t, t) for t in s.split())


def code_score(code, street):
    """HDB street codes start with two letters of the name and one of the street type."""
    full = long_street(street)
    words = full.replace("'", "").split()
    if code in (None, "") or not words:
        return 0.0
    if words[0] in ("JALAN", "LORONG") and len(words) > 1:
        words = [w for w in words[1:] if not w.isdigit()] + [words[0]]
    s = 0.0
    if words[0][:2] == code[:2]:
        s += 3
    elif code[:2] in (street[:2], words[0][0] + (words[1][0] if len(words) > 1 else "")):
        s += 1.5
    elif words[0][0] == code[0]:
        s += 0.5
    if any(w[0] == code[2:3] for w in words[1:]):
        s += 2
    elif code[2:3] in "".join(words)[2:]:
        s += 0.5
    return s


def assign(cache):
    """Map ST_COD -> HDB street by one-to-one assignment over the nationwide block sets."""
    info = list(csv.DictReader(io.StringIO(fetch.gov(cache, "hdb_info").decode("utf-8-sig"))))
    table = {(norm_street(r["street"]), r["blk_no"].upper()): r for r in info}
    streets = collections.defaultdict(set)
    town = {}
    for (s, b), r in table.items():
        streets[s].add(b)
        town[s] = r["bldg_contract_town"]
    codes, sector = collections.defaultdict(set), {}
    for f in json.loads(fetch.gov(cache, "hdb_footprints"))["features"]:
        p = f["properties"]
        codes[p["ST_COD"]].add((p["BLK_NO"] or "").upper())
        sector[p["ST_COD"]] = (p["POSTAL_COD"] or "")[:2]
    C, S = sorted(codes), sorted(streets)
    M = np.zeros((len(C), len(S)))
    by_blk = collections.defaultdict(list)
    for j, s in enumerate(S):
        for b in streets[s]:
            by_blk[b].append(j)
    for i, c in enumerate(C):
        cnt = collections.Counter(j for b in codes[c] for j in by_blk.get(b, ()))
        for j, n in cnt.items():
            jac = n / len(codes[c] | streets[S[j]])
            M[i, j] = 10 * jac + 2 * np.log1p(n) + code_score(c, S[j])
    out = _solve(C, S, M)
    # neighbouring street codes in one postal sector usually share an HDB town
    sec = collections.defaultdict(collections.Counter)
    for c, s in out.items():
        sec[sector[c]][town[s]] += len(codes[c] & streets[s])
    for i, c in enumerate(C):
        for j in np.nonzero(M[i])[0]:
            if sec[sector[c]][town[S[j]]] > 10:
                M[i, j] += 4
    return _solve(C, S, M), table


def _solve(C, S, M):
    r, k = linear_sum_assignment(-M)
    return {C[i]: S[j] for i, j in zip(r, k) if M[i, j] > 6}


def load(cache, area, layer_cls):
    """Layer of footprints with {block, postcode, street, row}."""
    feats = gov_features(cache, "hdb_footprints", area)
    mapping, table = assign(cache) if feats else ({}, {})
    out = []
    for g, p in feats:
        blk = (p["BLK_NO"] or "").upper()
        st = mapping.get(p["ST_COD"])
        out.append((g, {"block": blk, "postcode": p["POSTAL_COD"], "street": st, "row": table.get((st, blk))}))
    return layer_cls(out)


def summary(row):
    types = collections.Counter()
    for k, t in TYPES.items():
        n = int(row.get(k) or 0)
        if n:
            types[t] += n
    return {"units": int(row["total_dwelling_units"] or 0), "types": [t for t, _ in types.most_common()]}
