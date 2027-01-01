"""Rail network model: lines, service patterns with two directions each, stations."""
import re
from collections import Counter, defaultdict
from dataclasses import dataclass, field

from ..frame import to_xz
from .util import curated, norm, slug

PREFIX = {"NS": "NSL", "EW": "EWL", "CG": "EWL", "NE": "NEL", "CC": "CCL", "DT": "DTL", "TE": "TEL", "CR": "CRL", "CP": "CRL",
          "JS": "JRL", "JE": "JRL", "JW": "JRL", "BP": "BPLRT", "SE": "SKLRT", "SW": "SKLRT", "STC": "SKLRT",
          "PE": "PGLRT", "PW": "PGLRT", "PTC": "PGLRT"}
LINE_ORDER = ["NSL", "EWL", "NEL", "CCL", "DTL", "TEL", "CRL", "JRL", "BPLRT", "SKLRT", "PGLRT"]
LANG = {"en-SG": "en", "zh-Hans": "zh", "ms": "ms", "ta": "ta"}
# MRTDown services folded into one canonical direction set. Keys match curated/stations.json (0 = ascending codes).
SKIP_SERVICES = {"EWL_MAIN_W_JKN"}
OPERATOR = {"SMRT_TRAINS": "SMRT", "SBS": "SBST"}


def line_of(code):
    return PREFIX.get(code) or PREFIX.get(re.match(r"[A-Z]*", code).group())


def code_num(code):
    m = re.search(r"(\d+)", code)
    return int(m.group(1)) if m else 0


def order_index(cs):
    """0 when travelling in ascending station-code order."""
    nums = [code_num(c) for c in cs if code_num(c)]
    up = sum(1 for a, b in zip(nums, nums[1:]) if 0 < b - a < 5)
    down = sum(1 for a, b in zip(nums, nums[1:]) if 0 < a - b < 5)
    return 0 if up > down else 1


def langs(d):
    return {LANG[k]: v for k, v in (d or {}).items() if k in LANG and v}


def hops(codes):
    return list(zip(codes, codes[1:]))


@dataclass
class Direction:
    id: str
    line: str
    pattern: str
    index: int
    codes: list
    name: str
    names: dict
    circular: bool
    service: str = None
    track: object = None   # Path2
    pos: list = field(default_factory=list)


@dataclass
class Station:
    id: str
    name: str
    names: dict
    x: float
    z: float
    codes: list
    abbr: str = None
    src: dict = field(default_factory=dict)


class Network:
    def __init__(self, feed, md, today):
        self.feed, self.cur = feed, curated("stations.json")
        day = today.isoformat()
        self.lines, self.dirs, self.stations, self.by_code, self.info, self.alias = {}, [], {}, {}, {}, dict(self.cur["aliases"])
        if md:
            self._from_mrtdown(md, day)
        else:
            self._from_feed()
        for t in feed.trips:
            if any(c in self.alias for c, *_ in t["stops"]):
                t["stops"] = [(self.alias.get(c, c), *r) for c, *r in t["stops"]]
        for c, p in feed.place.items():
            c = self.alias.get(c, c)
            if c in self.info:
                self.info[c]["xz"] = to_xz(p[1], p[2])
            elif line_of(c):
                print("warning: GTFS station not in network:", c)
        # a hop can belong to several directions (loop and branch): the first, primary one leads
        self.hop_dirs = defaultdict(list)
        for d in self.dirs:
            for h in hops(d.codes):
                self.hop_dirs[h].append(d)

    def _add_station(self, st):
        self.stations[st.id] = st
        for c in st.codes:
            self.by_code[c] = st

    def _from_mrtdown(self, md, day):
        live = lambda a, b: bool(a) and a <= day and (not b or b > day)
        services = {}
        for sid, sv in md["service"].items():
            rev = next((r for r in sv["revisions"] if live(r["startAt"], r["endAt"])), None)
            if rev and sid not in SKIP_SERVICES and "stations" in rev["path"]:
                services[sid] = (sv, [s["displayCode"] for s in rev["path"]["stations"]])
        used = {c for _, cs in services.values() for c in cs}
        for ab, s in md["station"].items():
            cs = [c for c in s["stationCodes"] if live(c["startedAt"], c["endedAt"]) and c["code"] in used]
            if not cs:
                continue
            cs.sort(key=lambda c: LINE_ORDER.index(c["lineId"]) if c["lineId"] in LINE_ORDER else 99)
            for c in cs:
                self.info[c["code"]] = {"line": c["lineId"], "structure": c.get("structureType"), "opened": min(o["startedAt"] for o in s["stationCodes"] if o["lineId"] == c["lineId"] and o["startedAt"]),
                                        "former": [o["code"] for o in s["stationCodes"] if o["lineId"] == c["lineId"] and o["endedAt"] and o["code"] != c["code"]]}
                for o in self.info[c["code"]]["former"]:
                    self.alias[o] = c["code"]
            nm = langs(s["name"])
            self._add_station(Station(slug(nm["en"]), nm["en"], nm, *to_xz(s["geo"]["longitude"], s["geo"]["latitude"]),
                                      [c["code"] for c in cs], ab, s))
        for lid in LINE_ORDER:
            if lid not in md["line"] or not any(sv["lineId"] == lid for sv, _ in services.values()):
                continue
            L = md["line"][lid]
            op = next((o["operatorId"] for o in L.get("operators", []) if not o.get("endedAt")), None)
            cars = max(L.get("trainCarCounts") or [0]) or None
            self.lines[lid] = {"id": lid, "names": langs(L["name"]), "colour": L["color"].lower(), "mode": "lrt" if L["type"] == "lrt" else "mrt",
                               "operator": OPERATOR.get(op, op), "cars": cars, "doors": L.get("platformDoorCount")}
        rank = lambda sid: (0 if re.search(r"_(LOOP|MAIN)_", sid) else 1, sid)
        for sid in sorted(services, key=rank):
            sv, cs = services[sid]
            pat = re.sub(r"_(N|S|E|W|CW|CCW)$", "", sid.replace("_LOOP", "") if sid.startswith("CCL") else sid)
            circ = cs[0] == cs[-1]
            nm = langs(sv["name"])
            m = re.search(r"\(([^)]+)\)", nm["en"])
            if sid.startswith("CCL"):
                idx = 0 if sid.endswith("_CCW") else 1
            elif sid.startswith("BPLRT"):
                idx = 0 if sid.endswith("_A") else 1
            else:
                idx = order_index(cs)
            self.dirs.append(Direction(f"{pat}:{idx}", sv["lineId"], pat, idx, self._rotate(pat, cs), m.group(1) if m else nm["en"], nm, circ, sid))
        self.dirs.sort(key=lambda d: (LINE_ORDER.index(d.line), d.pattern != d.line and "MAIN" not in d.pattern, d.pattern, d.index))

    @staticmethod
    def _rotate(pat, cs):
        """Start the Circle Line loop at its junction (Promenade), as the timetable does."""
        if pat == "CCL" and cs[0] == cs[-1]:
            r = cs[:-1]
            k = min(range(len(r)), key=lambda i: code_num(r[i]))
            r = r[k:] + r[:k]
            return r + r[:1]
        return cs

    def _from_feed(self):
        groups = defaultdict(list)
        for c, (n, lon, lat) in self.feed.place.items():
            c = self.alias.get(c, c)
            if line_of(c):
                groups[norm(n)].append((c, n, lon, lat))
                self.info[c] = {"line": line_of(c), "structure": None, "opened": None, "former": []}
        for g in groups.values():
            g.sort(key=lambda q: LINE_ORDER.index(line_of(q[0])))
            self._add_station(Station(slug(g[0][1]), g[0][1], {"en": g[0][1]}, *to_xz(g[0][2], g[0][3]), [q[0] for q in g]))
        pats = Counter()
        for t in self.feed.trips:
            pats[(t["route"], t["headsign"], tuple(self.alias.get(c, c) for c, *_ in t["stops"]))] += 1
        chosen = []
        for (r, hs, cs), n in sorted(pats.items(), key=lambda kv: (kv[0][2][0] != kv[0][2][-1], -len(kv[0][2]), -kv[1])):
            if n < 30 or not all(c in self.info for c in cs):
                continue
            if any(set(hops(cs)) <= o for o in chosen):
                continue
            chosen.append(set(hops(cs)))
            lid, R = line_of(cs[1]), self.feed.routes[r]
            self.lines.setdefault(lid, {"id": lid, "names": {"en": R.get("route_long_name") or lid}, "colour": "#" + (R.get("route_color") or "888888").lower(),
                                        "mode": "lrt" if lid.endswith("LRT") else "mrt", "operator": R.get("agency_id"), "cars": None, "doors": None})
            idx = order_index(cs) if lid != "BPLRT" else int(code_num(cs[6]) < 10)
            if lid == "CCL" and "clockwise" in hs.lower():
                idx = 0 if "anti" in hs.lower() else 1
            pre = re.match(r"[A-Z]+", cs[1]).group()
            pat = lid if pre in ("NS", "EW", "NE", "CC", "DT", "TE") and (cs[0] == cs[-1] or lid != "CCL") else f"{lid}_{pre}{'B' if lid == 'CCL' else ''}"
            self.dirs.append(Direction(f"{pat}:{idx}", lid, pat, idx, list(cs), hs, {"en": hs}, cs[0] == cs[-1]))

    def xz(self, code):
        st = self.by_code[code]
        return self.info[code].get("xz") or (st.x, st.z)

    def assign(self, trip):
        """Canonical direction a timetable trip runs in."""
        hs = hops([c for c, *_ in trip["stops"]])
        cnt = Counter(d.id for h in hs for d in self.hop_dirs.get(h, ()))
        if not cnt:
            return None
        best = max(cnt.values())
        return next(d for d in self.dirs if cnt[d.id] == best)
