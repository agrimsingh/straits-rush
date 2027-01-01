"""Parser for the common subset of OSM opening_hours."""
import re

DAYS = ["mo", "tu", "we", "th", "fr", "sa", "su"]
DAY_RULE = re.compile(r"^\s*((?:(?:mo|tu|we|th|fr|sa|su|ph|sh)\s*(?:-\s*(?:mo|tu|we|th|fr|sa|su))?\s*,?\s*)*)[:\s]*(.*)$")
SPAN = re.compile(r"(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})\+?")


def expand(sel):
    out = set()
    for part in sel.split(","):
        part = part.replace(" ", "")
        if not part or part in ("ph", "sh"):
            continue
        a, _, b = part.partition("-")
        if a not in DAYS or (b and b not in DAYS):
            return None
        i, j = DAYS.index(a), DAYS.index(b or a)
        while True:
            out.add(i)
            if i == j:
                break
            i = (i + 1) % 7
    return out


def clean_hours(raw):
    """Strip comments and anything that is not schedule syntax (comments may hold phone numbers)."""
    if not raw:
        return None
    s = re.sub(r'"[^"]*"?', "", raw)
    s = "; ".join(p.strip() for p in s.split(";") if p.strip() and (SPAN.search(p) or "24/7" in p or re.search(r"\b(off|closed)\b", p)))
    if not s or not re.fullmatch(r"[\w\s:;,.+\-\[\]/]*", s) or re.search(r"\d{6}", s):
        return None
    return s if len(s) <= 240 else None


def parse(s):
    """Seven lists (Monday first) of [open, close] in decimal hours; close may exceed 24. None if not understood."""
    if not s:
        return None
    t = s.lower().strip()
    if t == "24/7":
        return [[[0.0, 24.0]] for _ in DAYS]
    rules = re.split(r";|\|\||(?<=\d),\s*(?=(?:mo|tu|we|th|fr|sa|su)\b)", t)
    week = [[] for _ in DAYS]
    seen = False
    for r in rules:
        sel, rest = DAY_RULE.match(r).groups()
        rest = rest.strip()
        days = expand(sel.strip().rstrip(",")) if sel.strip() else set(range(7))
        if days is None:
            return None
        if not days:
            continue
        if rest in ("off", "closed"):
            spans = []
        elif rest == "24/7":
            spans = [[0.0, 24.0]]
        else:
            if SPAN.sub("", rest).strip(" ,"):
                return None
            spans = []
            for a, b, c, d in SPAN.findall(rest):
                o, e = int(a) + int(b) / 60, int(c) + int(d) / 60
                if e <= o:
                    e += 24
                spans.append([round(o, 2), round(e, 2)])
            if not spans:
                return None
            seen = True
        for d in days:
            week[d] = spans
    return week if seen else None
