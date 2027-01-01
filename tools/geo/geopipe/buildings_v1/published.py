"""Published tower heights from Wikipedia's tallest-buildings table and matching to footprints."""
import difflib, re

from shapely.geometry import Point

from ..frame import to_xz

LIST_TITLE = "List_of_tallest_buildings_in_Singapore"


def parse_coord(s):
    m = re.search(r"\{\{\s*coord\s*\|([^}]*)\}\}", s, re.I)
    if not m:
        return None
    t = [x.strip() for x in m.group(1).split("|")]
    t = [x for x in t if x and "=" not in x]
    try:
        if any(x in ("N", "S") for x in t):
            i = next(k for k, x in enumerate(t) if x in ("N", "S"))
            j = next(k for k, x in enumerate(t) if x in ("E", "W"))
            dms = lambda v: sum(float(a) / 60 ** k for k, a in enumerate(v))
            lat = dms(t[:i]) * (1 if t[i] == "N" else -1)
            lon = dms(t[i + 1:j]) * (1 if t[j] == "E" else -1)
        else:
            lat, lon = float(t[0]), float(t[1])
    except (ValueError, StopIteration, IndexError):
        return None
    return lat, lon


def clean(s):
    s = re.sub(r"<ref[^>]*/>", "", s)
    s = re.sub(r"<ref[\s\S]*?</ref>", "", s)
    s = re.sub(r'<span style="display:\s*none;?">[\s\S]*?</span>', "", s)
    s = re.sub(r"\[\[[^\]|]*\|([^\]]*)\]\]", r"\1", s)
    s = re.sub(r"\[\[([^\]]*)\]\]", r"\1", s)
    s = re.sub(r"<[^>]+>", "", s)
    return s.replace("'''", "").replace("''", "").replace("&nbsp;", " ").strip()


def cell(line):
    c = line[1:]
    m = re.match(r'\s*(?:(?:row|col)span\s*=|style\s*=|align\s*=)[^|\[]*\|(?!\|)(.*)', c)
    return m.group(1).strip() if m else c.strip()


def number(s):
    m = re.search(r"(\d+(?:\.\d+)?)", clean(s).replace(",", ""))
    return float(m.group(1)) if m else None


def parse_table(text, section):
    m = re.search(rf"==\s*{section}\s*==([\s\S]*?)(?=\n==[^=]|\Z)", text, re.I)
    if not m:
        return []
    body = re.sub(r"<ref[^>/]*>[\s\S]*?</ref>", "", m.group(1))
    body = re.sub(r"<ref[^>]*/>", "", body)
    rows = []
    for chunk in re.split(r"\n\|-[^\n]*", body):
        cells = []
        for ln in chunk.split("\n"):
            ln = ln.strip()
            if ln.startswith("|") and not ln.startswith("|}"):
                cells += [cell("|" + c) for c in ln[1:].split("||")]
        rows.append(cells)
    return rows


def raw_num(s):
    m = re.fullmatch(r"\s*~?(\d+(?:\.\d+)?)\s*(?:m)?\s*", clean(s).replace(",", ""))
    return float(m.group(1)) if m else None


def towers(text):
    """Completed towers: [{name, link, height, floors, year, lat, lon, note}]; lat/lon may be None."""
    out, spans = [], {}
    for cells in parse_table(text, "Tallest buildings"):
        hi = None
        for i in range(1, len(cells) - 1):
            m, f = raw_num(cells[i]), raw_num(cells[i + 1])
            if m and f and m > 100 and abs(m * 3.2808 - f) < max(12, 0.06 * f):
                hi = i
                break
        if hi is None:
            continue
        ni = hi - 1
        if ni > 0 and (re.search(r"\[\[(File|Image):", cells[ni], re.I) or clean(cells[ni]) in ("", "–", "-", "—", "N/A")):
            ni -= 1
        rest = cells[hi + 2:]
        nums = [raw_num(c) for c in rest[:2]]
        yr = next((int(v) for v in map(number, rest[:3]) if v and 1900 <= v <= 2100), None)
        fl = next((int(v) for v in nums[:1] if v and 10 <= v <= 165), None)
        ll = next((parse_coord(c) for c in cells if parse_coord(c)), None)
        link = re.search(r"\[\[([^\]|#]*)", cells[ni])
        link = link.group(1).replace("_", " ").strip() if link else None
        if ll and link:
            spans[link] = ll
        elif link in spans:
            ll = spans[link]
        out.append({"name": clean(cells[ni]), "link": link, "height": raw_num(cells[hi]), "floors": fl, "year": yr,
                    "lat": ll[0] if ll else None, "lon": ll[1] if ll else None, "note": clean(cells[-1])[:160]})
    return out


def under_construction(text):
    out = []
    for cells in parse_table(text, "Under construction"):
        if len(cells) >= 5 and number(cells[3]):
            yr = number(cells[4])
            out.append({"name": clean(cells[0]), "height": number(cells[1]), "floors": int(number(cells[3])),
                        "year": int(yr) if yr and yr > 2000 else None})
    return out


STOP = {"the", "tower", "towers", "singapore", "centre", "center", "building", "plaza", "at", "of", "block", "blk", "and"}
SYN = {"one": "1", "two": "2", "three": "3", "united": "uob", "centre": "center", "residences": "residence"}


def tokens(s):
    s = (s or "").lower().replace("&", " and ")
    return [SYN.get(t, t) for t in re.findall(r"[a-z0-9]+", s)]


def name_sim(a, b):
    ta, tb = tokens(a), tokens(b)
    if not ta or not tb:
        return 0.0
    if ta == tb:
        return 1.0
    na, nb = [t for t in ta if t.isdigit() and len(t) <= 2], [t for t in tb if t.isdigit() and len(t) <= 2]
    A, B = {t for t in ta if t not in STOP}, {t for t in tb if t not in STOP}
    # numeric prefixes ("1", "one") and compass words distinguish siblings
    ca, cb = set(ta) & {"north", "south", "east", "west"}, set(tb) & {"north", "south", "east", "west"}
    jac = len(A & B) / max(1, len(A | B))
    cover = len(A & B) / max(1, min(len(A), len(B)))
    ratio = difflib.SequenceMatcher(None, " ".join(ta), " ".join(tb)).ratio()
    s = max(jac, 0.85 * cover if min(len(A), len(B)) >= 1 else 0, ratio * 0.9 if ratio > 0.75 else 0)
    if na and nb and na != nb:
        s *= 0.5
    if ca and cb and ca != cb:
        s *= 0.5
    return s


def labels(b):
    out = [b.get("name"), b.get("site"), (b.get("address") or {}).get("houseName")]
    out += [p.get("name") for p in b["parts"]]
    a = b.get("address") or {}
    if a.get("houseNumber") and a.get("street"):
        out.append(f"{a['houseNumber']} {a['street']}")
    return [x for x in out if x]


def match(records, buildings, geoms, radius=160.0):
    """Greedy one-to-one-ish assignment of published towers to buildings. Returns {rec index: (building index, score)}."""
    pts = [Point(to_xz(r["lon"], r["lat"])) for r in records]
    cands = []
    for k, (r, p) in enumerate(zip(records, pts)):
        for i, b in enumerate(buildings):
            cx, cz = b["centroid"]
            if abs(cx - p.x) > radius + 250 or abs(cz - p.y) > radius + 250 or b["areaM2"] < 150:
                continue
            d = geoms[i].distance(p)
            if d > radius:
                continue
            own = max([name_sim(r["name"], x) for x in [b.get("name")] + [q.get("name") for q in b["parts"]] if x] or [0])
            other = max([name_sim(r["name"], x) for x in labels(b)] or [0])
            sim = max(own, other * 0.85)
            href = b["height"] if not b["heightEstimated"] else None
            herr = abs(href - r["height"]) / r["height"] if href else 0.5
            flerr = abs(b["levels"] - r["floors"]) / r["floors"] if b["levels"] and r.get("floors") else 0.3
            if href and href < 0.5 * r["height"] and sim < 0.8:
                continue
            if b["levels"] and r.get("floors") and flerr > 0.3 and (b["levels"] >= 6 or sim < 0.8):
                continue
            if href is None and sim < 0.6:
                continue
            if sim < 0.45 and (d > 60 or herr > 0.2):
                continue
            if own and own < 0.3 and b.get("name") and herr > 0.08:
                continue
            score = 2.0 * sim - d / 60 - 3 * min(herr, 1) - 1.5 * min(flerr, 1)
            cands.append((score, k, i))
    cands.sort(reverse=True)
    res, taken = {}, {}
    for score, k, i in cands:
        if k in res or i in taken:
            continue
        res[k] = (i, score)
        taken[i] = k
    # sibling towers inside one shared outline
    for score, k, i in cands:
        if k not in res and len(buildings[i]["parts"]) > 1 and score > 0.3 and records[taken[i]].get("link") and records[taken[i]]["link"] == records[k].get("link"):
            res[k] = (i, score)
    return res


def key(s):
    s = re.sub(r"\(.*?\)|, singapore", "", (s or "").lower())
    s = s.replace("è", "e").replace("ô", "o")
    return re.sub(r"[^a-z0-9]", "", re.sub(r"^the ", "", s))


BLOCK = re.compile(r"\b(?:block|blk)\s*(\w+)\s*$", re.I)
SIB = re.compile(r"\s*(?:tower|block|blk)?\s*(?:\d+|[ab]|north|south|east|west)?(?:\s*tower)?\s*$", re.I)


def by_name(r, buildings):
    """Strict name match for records without coordinates."""
    full = key(r["name"])
    blk = BLOCK.search(r["name"])
    stem = key(SIB.sub("", BLOCK.sub("", r["name"])))
    out = []
    for i, b in enumerate(buildings):
        if b["height"] < 80 or b["areaM2"] < 250:
            continue
        hn = ((b.get("address") or {}).get("houseNumber") or "").lower()
        if blk and hn != blk.group(1).lower():
            continue
        own, site = key(b.get("name")), key(b.get("site"))
        if not own and not site:
            continue
        if full in (own, site) or (len(stem) >= 4 and stem in (own, site)):
            same_floors = b["levels"] and r.get("floors") and abs(b["levels"] - r["floors"]) <= 2
            if same_floors or full == own or abs(b["height"] - r["height"]) < 15:
                err = abs((b["levels"] or 0) - (r.get("floors") or 0)) + abs(b["height"] - r["height"]) / 20
                out.append((err, i))
    return [i for _, i in sorted(out)]


def resolve(records, buildings, geoms, curated, wd):
    """{building index: [records]} and the list of unmatched records expected nearby."""
    idx = {b["id"]: i for i, b in enumerate(buildings)}
    by_art = {key(w["article"]): w for w in wd if w.get("article")}
    res, taken, left, rest = {}, set(), [], []
    for r in records:
        ids = curated.get(r["name"])
        if ids:
            for bid in ids:
                if bid in idx:
                    res.setdefault(idx[bid], []).append(r)
                    taken.add(idx[bid])
            continue
        if r["lat"] is None and r.get("link") and key(r["link"]) in by_art and key(SIB.sub("", r["name"])) == key(r["link"]):
            w = by_art[key(r["link"])]
            r = {**r, "lat": w["lat"], "lon": w["lon"]}
        rest.append(r)
    free = [i for i in range(len(buildings)) if i not in taken]
    withc = [r for r in rest if r["lat"] is not None]
    sub, subg = [buildings[i] for i in free], [geoms[i] for i in free]
    m = match(withc, sub, subg)
    for k, r in enumerate(withc):
        if k in m:
            i = free[m[k][0]]
            res.setdefault(i, []).append(r)
            taken.add(i)
        else:
            left.append(r)
    tall = [i for i in range(len(buildings)) if buildings[i]["height"] >= 80]
    for r in [r for r in rest if r["lat"] is None]:
        for j in by_name(r, [buildings[i] for i in tall]):
            if tall[j] not in taken:
                res.setdefault(tall[j], []).append(r)
                taken.add(tall[j])
                break
    return res, left
