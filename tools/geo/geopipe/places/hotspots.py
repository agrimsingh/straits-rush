"""Crowd hotspots with estimated hourly activity curves."""
import calendar, csv, io, math, re, zipfile
from collections import Counter, defaultdict

import numpy as np
from shapely.geometry import Point
from shapely.strtree import STRtree

from ..common import r2
from ..frame import tile_id, to_xz
from . import fetch, hours as hrs, sources, text as tx
from .city import layer
from .taxonomy import FOOD

#        0   1   2   3   4   5   6   7   8   9  10  11  12  13  14  15  16  17  18  19  20  21  22  23
C = {
    "hawker": ([0, 0, 0, 0, 0, 5, 15, 35, 45, 40, 40, 70, 100, 80, 45, 30, 30, 45, 70, 75, 55, 30, 12, 4],
               [0, 0, 0, 0, 0, 5, 15, 35, 55, 65, 65, 75, 90, 80, 60, 45, 45, 55, 70, 75, 60, 35, 15, 5]),
    "mall": ([0, 0, 0, 0, 0, 0, 2, 5, 10, 15, 25, 45, 75, 70, 50, 45, 50, 70, 95, 100, 80, 45, 12, 3],
             [2, 0, 0, 0, 0, 0, 1, 3, 5, 10, 25, 50, 70, 80, 85, 90, 92, 95, 95, 90, 75, 45, 15, 5]),
    "attraction": ([2, 1, 0, 0, 0, 0, 2, 8, 15, 30, 50, 60, 60, 60, 62, 65, 70, 75, 80, 85, 80, 55, 25, 10],
                   [5, 2, 1, 0, 0, 0, 3, 10, 20, 40, 60, 70, 72, 72, 75, 78, 82, 88, 95, 100, 95, 70, 35, 15]),
    "museum": ([0, 0, 0, 0, 0, 0, 0, 0, 2, 15, 50, 70, 75, 80, 85, 85, 80, 65, 40, 20, 8, 2, 0, 0],
               [0, 0, 0, 0, 0, 0, 0, 0, 3, 20, 65, 85, 90, 95, 100, 100, 95, 75, 45, 25, 10, 3, 0, 0]),
    "worship": ([0, 0, 0, 0, 0, 3, 15, 35, 50, 60, 70, 75, 65, 60, 60, 60, 55, 50, 40, 25, 10, 3, 0, 0],
                [0, 0, 0, 0, 0, 5, 25, 50, 70, 85, 100, 100, 85, 80, 80, 80, 75, 65, 50, 30, 12, 4, 0, 0]),
    "park": ([2, 1, 0, 0, 0, 5, 25, 50, 45, 40, 35, 30, 28, 25, 25, 30, 40, 60, 80, 80, 65, 45, 20, 8],
             [5, 2, 1, 0, 0, 5, 25, 55, 60, 60, 55, 45, 40, 35, 35, 45, 60, 80, 100, 95, 80, 55, 30, 12]),
    "evening": ([10, 3, 1, 0, 0, 0, 2, 5, 8, 12, 20, 35, 50, 45, 35, 35, 40, 55, 80, 100, 100, 75, 45, 20],
                [15, 5, 2, 0, 0, 0, 2, 6, 10, 18, 30, 45, 60, 55, 45, 45, 50, 65, 85, 100, 100, 85, 60, 30]),
    "show": ([0, 0, 0, 0, 0, 0, 0, 2, 3, 5, 8, 10, 10, 10, 10, 12, 15, 25, 45, 90, 100, 80, 20, 5],
             [0, 0, 0, 0, 0, 0, 0, 2, 4, 6, 10, 12, 12, 12, 12, 15, 20, 30, 50, 90, 100, 90, 40, 8]),
    "nightlife": ([60, 40, 22, 8, 2, 0, 0, 0, 0, 0, 0, 2, 5, 5, 5, 8, 12, 25, 50, 70, 85, 95, 100, 85],
                  [80, 65, 45, 20, 6, 1, 0, 0, 0, 0, 2, 5, 10, 10, 10, 12, 18, 30, 50, 70, 85, 95, 100, 95]),
    "dining": ([5, 2, 0, 0, 0, 0, 2, 10, 25, 25, 25, 60, 100, 80, 40, 25, 25, 40, 70, 80, 65, 40, 20, 10],
               [10, 5, 2, 0, 0, 0, 2, 8, 20, 35, 50, 65, 80, 80, 65, 55, 55, 65, 85, 95, 80, 55, 30, 18]),
    "shopping": ([3, 1, 0, 0, 0, 0, 1, 5, 12, 25, 45, 60, 70, 70, 70, 70, 70, 70, 75, 80, 75, 60, 30, 10],
                 [5, 2, 1, 0, 0, 0, 1, 5, 12, 30, 55, 75, 85, 90, 92, 95, 95, 95, 100, 100, 95, 75, 40, 15]),
    "office": ([0, 0, 0, 0, 0, 0, 3, 20, 80, 70, 25, 40, 90, 60, 25, 20, 25, 55, 100, 65, 30, 12, 5, 2],
               [1, 0, 0, 0, 0, 0, 1, 3, 6, 8, 10, 12, 14, 14, 12, 12, 12, 12, 12, 12, 10, 6, 3, 2]),
    "station": ([5, 0, 0, 0, 0, 5, 20, 55, 100, 65, 30, 30, 40, 38, 30, 30, 40, 75, 100, 70, 40, 30, 22, 12],
                [8, 1, 0, 0, 0, 3, 8, 15, 25, 35, 45, 52, 58, 58, 58, 60, 62, 68, 70, 65, 58, 50, 38, 20]),
    "venue": ([3, 0, 0, 0, 0, 0, 0, 2, 5, 10, 15, 20, 25, 25, 25, 25, 28, 35, 55, 100, 80, 75, 50, 12],
              [8, 2, 0, 0, 0, 0, 0, 2, 5, 12, 25, 35, 40, 50, 60, 55, 50, 55, 70, 100, 85, 80, 60, 20]),
}

# Approximate people present at activity 1.0, per kind.
PEAK = {"hawker": 500, "mall": 1500, "attraction": 500, "museum": 250, "worship": 200, "park": 250, "nightlife": 400,
        "dining": 250, "shopping": 600, "office": 400, "station": 150, "venue": 500}


MINOR = {"monument", "memorial", "national_monument", "historic_building", "historic_site", "artwork", "castle"}


def curve(kind):
    wd, we = C[kind]
    return [round(v / 100, 2) for v in wd], [round(v / 100, 2) for v in we]


def blend(a, b, t):
    return [round(x * (1 - t) + y * t, 2) for x, y in zip(a, b)]


def mask(c, week, days):
    open_h = np.zeros(24)
    for d in days:
        for o, e in week[d]:
            for h in range(24):
                for base in (h, h + 24):
                    open_h[h] += max(0.0, min(e, base + 1) - max(o, base))
        for o, e in week[(d - 1) % 7]:
            for h in range(24):
                if e > 24:
                    open_h[h] += max(0.0, min(e - 24, h + 1) - h)
    open_h = open_h / len(days)
    # shoulders keep a little footfall around opening
    soft = np.maximum(open_h, 0.25 * np.maximum(np.roll(open_h, 1), np.roll(open_h, -1)))
    out = np.array(c) * np.maximum(soft, 0.03)
    peak = out.max()
    if peak <= 0:
        return c
    k = min(2.0, max(c) / peak)
    return [round(float(min(1, v * k)), 2) for v in out]


def hot(hid, kind, name, x, z, radius, intensity, srcs, profile=None, places=(), week=None, curves=None, src_prof=None):
    wd, we = curves or curve(profile or kind)
    if week:
        wd, we = mask(wd, week, range(5)), mask(we, week, (5, 6))
    return {"id": f"hs-{hid}", "kind": kind, "name": name, "x": r2(x), "z": r2(z), "tile": tile_id(x, z), "radius": round(radius),
            "intensity": round(min(1.0, max(0.05, intensity)), 2), "peakPeople": int(round(PEAK[kind] * (0.3 + 1.4 * min(intensity, 1)) / 10) * 10),
            "profile": profile or kind, "weekday": wd, "weekend": we, "estimated": True,
            "activitySource": src_prof or "estimated", "places": list(places)[:12], "sources": sorted(set(srcs))}


def cluster(points, radius, least):
    """Greedy density peaks. points: [(x, z, w, obj)]."""
    if not points:
        return []
    P = np.array([(p[0], p[1]) for p in points])
    W = np.array([p[2] for p in points])
    alive = np.ones(len(P), bool)
    cell = defaultdict(list)
    for i, (x, z) in enumerate(P):
        cell[(int(x // radius), int(z // radius))].append(i)

    def near(i, r):
        cx, cz = int(P[i, 0] // radius), int(P[i, 1] // radius)
        idx = np.array([j for a in (-1, 0, 1) for b in (-1, 0, 1) for j in cell.get((cx + a, cz + b), ())])
        d = np.hypot(P[idx, 0] - P[i, 0], P[idx, 1] - P[i, 1])
        return idx[d <= r]
    nb = [near(i, radius) for i in range(len(P))]
    out = []
    for i in sorted(range(len(P)), key=lambda i: (-W[nb[i]].sum(), i)):
        if not alive[i]:
            continue
        m = nb[i][alive[nb[i]]]
        s = W[m].sum()
        if s < least:
            continue
        c = (P[m] * W[m, None]).sum(0) / s
        alive[m] = False
        out.append((float(c[0]), float(c[1]), float(s), [points[j][3] for j in m]))
    return out


def lta_curves(cache):
    """Per station code: (weekday, weekend, daily volume) from LTA PV/Train when available."""
    path = fetch.lta_station_volume(cache)
    if not path:
        return {}
    acc = defaultdict(lambda: {"WEEKDAY": np.zeros(24), "WEEKENDS/HOLIDAY": np.zeros(24)})
    month = None
    with zipfile.ZipFile(path) as z:
        for n in z.namelist():
            if n.lower().endswith(".csv"):
                for r in csv.DictReader(io.TextIOWrapper(z.open(n), "utf-8-sig")):
                    month = month or r.get("YEAR_MONTH")
                    day = "WEEKDAY" if r["DAY_TYPE"].upper().startswith("WEEKDAY") else "WEEKENDS/HOLIDAY"
                    acc[r["PT_CODE"]][day][int(r["TIME_PER_HOUR"]) % 24] += \
                        float(r["TOTAL_TAP_IN_VOLUME"]) + float(r["TOTAL_TAP_OUT_VOLUME"])
    days = 30
    work = 21
    if month and re.fullmatch(r"\d{4}-\d\d", month):
        y, m = map(int, month.split("-"))
        days = calendar.monthrange(y, m)[1]
        work = sum(calendar.weekday(y, m, i) < 5 for i in range(1, days + 1))
    out = {}
    for code, v in acc.items():
        wd, we = v["WEEKDAY"] / work, v["WEEKENDS/HOLIDAY"] / (days - work)
        top = max(wd.max(), we.max()) or 1
        for c in code.split("/"):
            out[c] = ([round(float(a) / top, 2) for a in wd], [round(float(a) / top, 2) for a in we], float(wd.sum()), float(top))
    return out


def build_hotspots(places, city, base, cache, cov, curated):
    out = []
    pts = [Point(p.bx, p.bz) for p in places]
    tree = STRtree(pts)

    def around(x, z, r):
        return [places[int(i)] for i in tree.query(Point(x, z), predicate="dwithin", distance=r)]

    def officeness(x, z):
        near = around(x, z, 250)
        off = sum(1 for p in near if p.cat in ("office", "bank") or (p.building is not None and city.B[p.building].kind == "tower" and p.level > 2))
        return min(1.0, off / 120)

    # stations first: their positions come from LTA exits, else OSM
    stations = defaultdict(list)
    try:
        for pr, (lon, lat) in fetch.dgs(cache, sources.EXITS, ["STATION_NA", "EXIT_CODE"]):
            x, z = to_xz(lon, lat)
            if cov.grow(200).contains(x, z) and pr.get("STATION_NA"):
                stations[pr["STATION_NA"]].append((x, z, pr.get("EXIT_CODE") or ""))
        st_src = "gov:exits"
    except Exception as e:
        print("warning: station exits unavailable", e)
        st_src = "osm"
    transit = {tx.norm(p.name): p for p in places if p.cat == "transit"}
    if not stations:
        ents = [e for e in layer(base, "rail")["items"] if e.get("kind") == "entrance"]
        for e in ents:
            if transit:
                t = min(transit.values(), key=lambda t: math.hypot(t.x - e["x"], t.z - e["z"]))
                if math.hypot(t.x - e["x"], t.z - e["z"]) < 300:
                    stations[t.name].append((e["x"], e["z"], e.get("ref") or ""))
    refs = {}
    evening = {c["osm"] for c in curated if c.get("evening")}
    closed = {c["osm"] for c in curated if c.get("skip")}
    unopened = {tx.norm(r["name"]) for r in layer(base, "rail")["items"] if r["id"] in closed and r.get("name")}
    for r in layer(base, "rail")["items"]:
        if r.get("kind") == "station" and r.get("name") and r.get("ref"):
            refs.setdefault(tx.norm(r["name"]), []).extend(str(r["ref"]).replace("/", ";").split(";"))
    by_code = {r2_: r["name"] for r in layer(base, "rail")["items"] if r.get("kind") == "station" and r.get("name")
               for r2_ in str(r.get("ref") or "").replace("/", ";").split(";") if r2_}
    lta = lta_curves(cache)
    for st, ex in sorted(stations.items()):
        nm = tx.title(re.sub(r"\s+(MRT|LRT)( INTERCHANGE| STATION).*$", "", st).replace("@", " @ ")) if st.isupper() else st
        nm = re.sub(r"\s+@\s+", "@", nm)
        code = re.match(r"[A-Z]{2}\d+", st)
        if code and code[0] in by_code:
            nm = by_code[code[0]]
        key = tx.norm(nm)
        if key in unopened:
            continue
        t = transit.get(key)
        codes = refs.get(key, [])
        meas = max((lta[c] for c in codes if c in lta), key=lambda m: m[2], default=None)
        lines = len({re.match(r"[A-Z]+", c)[0] for c in codes if re.match(r"[A-Z]+", c)}) or 1
        cx, cz = np.mean([e[0] for e in ex]), np.mean([e[1] for e in ex])
        off = officeness(cx, cz)
        wd, we = curve("station")
        wd = blend(wd, curve("office")[0], 0.5 * off)
        we = blend(we, curve("office")[1], 0.6 * off)
        base_i = min(1.0, 0.4 + 0.2 * (lines - 1) + 0.04 * len(ex))
        if meas:
            wd, we = meas[0], meas[1]
            base_i = min(1.0, math.sqrt(meas[2] / 120000))
        groups = cluster([(x, z, 1.0, c) for x, z, c in ex], 70, 0.5)
        for gx, gz, n, cs in groups:
            cs = sorted(c.replace("Exit ", "") for c in cs if c)
            h = hot(f"stn-{key.replace(' ', '-')}-{cs[0] if cs else int(gx)}", "station",
                    f"{nm} MRT" + (f" Exit {'/'.join(cs)}" if cs else ""), gx, gz, 35 + 8 * min(n, 4),
                    base_i * (0.6 + 0.4 * n / len(ex)), [st_src], places=[t.id] if t else (), curves=(wd, we),
                    src_prof="lta" if meas else None)
            if meas:
                h["sources"].append("lta:pv-train")
                h["peakPeople"] = int(meas[3] * n / len(ex) / 30)  # passers-by in about two minutes
            out.append(h)

    inside = Counter(p.inside for p in places if p.inside)
    in_b = Counter(p.building for p in places if p.building is not None)
    taken = []

    def free(x, z, r):
        return all(math.hypot(x - a, z - b) > r for a, b in taken)

    for p in sorted(places, key=lambda p: -p.prom):
        b = city.B[p.building] if p.building is not None else None
        g = p.head.geom
        area = g.area if g is not None else b.area if b is not None else 1500
        rad = math.sqrt(area / math.pi)
        week = hrs.parse(p.hours)
        x, z = p.bx, p.bz
        n_in = inside.get(p.id, 0) or (in_b.get(p.building, 0) if b is not None else 0)
        prof, curves = None, None
        if p.cat == "hawker" and (p.size or p.prom >= 0.5):
            kind, r, inten = "hawker", max(25, rad), min(1, 0.3 + (p.size or 60) / 180)
            wd, we = curve("hawker")
            o = officeness(x, z)
            curves = (wd, [round(v * (1 - 0.6 * o), 2) for v in we])
        elif p.cat == "mall" and (p.prom >= 0.6 or n_in >= 40):
            kind, r, inten = "mall", max(30, min(rad, 120)), min(1.0, 0.1 + p.prom * 0.5 + min(n_in, 250) / 400)
        elif p.cat == "attraction" and (p.prom >= 0.65 and p.sub not in MINOR or p.head.prov == "curated") \
                and p.sub != "district" or p.cat == "hotel" and (p.size or 0) > 1500:
            kind, r, inten = "attraction", max(30, min(rad, 120)), p.prom
            prof = "show" if p.sub == "light_show" else "shopping" if p.sub == "street_market" else None
        elif p.cat == "museum" and p.prom >= 0.68:
            kind, r, inten = "museum", max(20, min(rad, 70)), p.prom * 0.8
        elif p.cat == "worship" and p.prom >= 0.72:
            kind, r, inten = "worship", max(20, min(rad, 50)), p.prom * 0.75
        elif p.cat == "park" and p.prom >= 0.58 and area > 5000:
            kind, r, inten = "park", min(rad * 0.7, 200), p.prom * 0.8
        elif (p.cat == "culture" and p.sub in ("theatre", "concert_hall", "theatre_venue", "arts_centre") or p.cat == "entertainment"
              or p.sub in ("stadium", "stadium_arena")) and p.prom >= 0.62:
            kind, r, inten = "venue", max(25, min(rad, 100)), p.prom * 0.8
        else:
            continue
        if p.id[4:] in evening:
            prof, curves = prof or "evening", None
        if kind in ("mall", "hawker"):
            taken.append((x, z))
        out.append(hot(p.id, kind, p.name, x, z, r, inten, p.sources, prof, [p.id], week, curves))

    def pos(p):
        return (p.frontage["x"], p.frontage["z"]) if p.frontage else (p.bx, p.bz)

    kinds = lambda ps: {p.building if p.building is not None else p.id for p in ps}

    def label(ps):
        c = Counter(p.frontage["street"] for p in ps if p.frontage and p.frontage["street"])
        if not c:
            c = Counter(city.B[p.building].d["name"] for p in ps if p.building is not None and city.B[p.building].d.get("name"))
        return c.most_common(1)[0][0] if c else max(ps, key=lambda p: p.prom).name

    hoods = [p for p in places if p.sub == "district"]

    def district(x, z):
        near = [p for p in hoods if math.hypot(p.x - x, p.z - z) < 150]
        return min(near, key=lambda p: math.hypot(p.x - x, p.z - z)).name if near else None

    specs = [
        ("nightlife", lambda p: p.cat in ("bar", "nightlife"), lambda p: (2.0 if p.cat == "nightlife" else 1.0), 80, 7),
        ("dining", lambda p: p.cat in FOOD and p.storefront, lambda p: 1.0, 70, 14),
        ("shopping", lambda p: p.cat in ("retail", "fashion") and p.storefront, lambda p: 1.0, 80, 7),
        ("office", lambda p: p.cat in ("office", "bank", "finance") and p.level > 1, lambda p: 1.0, 120, 18),
    ]
    for kind, f, w, R, least in specs:
        sel = [(*pos(p), w(p) * p.conf, p) for p in places if f(p)]
        for x, z, s, ps in cluster(sel, R, least):
            if kind in ("nightlife", "dining", "shopping") and len(kinds(ps)) < 4:
                continue
            if kind == "dining" and not free(x, z, 60):
                continue
            wd, we = curve(kind)
            if kind == "dining":
                o = officeness(x, z)
                we = [round(v * (1 - 0.6 * o), 2) for v in we]
            lead = sorted(ps, key=lambda p: (-p.prom, p.id))
            spread = float(np.mean([math.hypot(pos(p)[0] - x, pos(p)[1] - z) for p in ps]))
            out.append(hot(f"{kind}-{min(lead, key=lambda p: math.hypot(p.bx - x, p.bz - z)).id}", kind, district(x, z) or label(ps), x, z,
                           max(30, spread * 1.5), 0.3 + s / (least * 4), {s2 for p in ps for s2 in p.sources[:1]},
                           places=[p.id for p in lead], curves=(wd, we)))
    seen, res = set(), []
    for h in out:
        if cov.contains(h["x"], h["z"]) and h["id"] not in seen:
            seen.add(h["id"])
            res.append(h)
    return res
