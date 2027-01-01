"""schedules.json: headways, run times, dwell and first/last trains from the GTFS feed."""
from collections import Counter, defaultdict
from statistics import median

from .gtfs import DAY_TYPES
from .network import hops

PERIODS = [("early", "05:00", "07:30"), ("amPeak", "07:30", "09:30"), ("midday", "09:30", "17:00"),
           ("pmPeak", "17:00", "19:30"), ("evening", "19:30", "22:00"), ("late", "22:00", "25:00")]
MD_DAYS = {"weekday": ("weekday", "weekday_saturday"), "saturday": ("saturday", "weekday_saturday"), "sunday": ("sunday_public_holiday",)}
DWELL = {"mrt": 35, "lrt": 20}


def hm(s):
    h, m = s.split(":")
    return int(h) * 3600 + int(m) * 60


def clock(t):
    """Service-day seconds -> 'HH:MM'; hours run past 24 after midnight."""
    m = int(t) // 60
    return f"{m // 60:02d}:{m % 60:02d}"


def day_secs(s):
    t = hm(s)
    return t + 86400 if t < 4 * 3600 else t


def model_run(dist, mode):
    """Departure-to-departure seconds for a hop with no timetable."""
    return 50 + dist / 9 if mode == "lrt" else 75 + dist / 20


def headway(times, a, b):
    """Mean seconds between departures inside [a, b), judging only the served part of the window."""
    if not times:
        return None
    lo, hi = max(a, times[0]), min(b, times[-1] + 1)
    w = [t for t in times if lo <= t < hi]
    if len(w) < 2 or hi - lo < 600:
        return None
    return int(round((w[-1] - w[0]) / (len(w) - 1))) if len(w) > 2 else int(round((hi - lo) / len(w)))


def local(evs):
    ts = [t for t, _ in evs]
    return {"amPeak": headway(ts, hm("07:30"), hm("09:30")), "midday": headway(ts, hm("10:30"), hm("16:30")), "pmPeak": headway(ts, hm("17:00"), hm("19:30"))}


def extrapolate(i, n, offsets, span, allowed=None):
    """Shift the nearest known span along the line by the run-time offset."""
    for k in sorted(range(n), key=lambda k: abs(k - i)):
        if allowed and not allowed(k):
            continue
        v = span(k)
        if v:
            dt = offsets[i] - offsets[k]
            return {"first": clock(v[0] + dt), "last": clock(v[1] + dt), "lastToTerminus": None, "estimated": True, "source": "extrapolated",
                    "headway": {"amPeak": None, "midday": None, "pmPeak": None}}
    return None


def build_schedules(net, cov, source="lta-datamall"):
    feed, sid = net.feed, lambda c: net.by_code[c].id
    mode = lambda d: net.lines[d.line]["mode"]
    run, dwell = defaultdict(list), defaultdict(list)
    whole, flat = defaultdict(Counter), defaultdict(Counter)
    trips = defaultdict(list)                    # (direction, day) -> trips
    dep_all = defaultdict(list)                  # (hop, day) -> [(t, trip index)] of any train
    dep_own = defaultdict(list)                  # (direction, hop, day) -> [(t, trip index)]
    cache = {}
    for ti, t in enumerate(feed.trips):
        st = t["stops"]
        key = tuple(c for c, *_ in st)
        if key not in cache:
            cache[key] = net.assign(t)
        d = cache[key]
        if d is None:
            continue
        trips[(d.id, t["day"])].append(t)
        for i, (a, b) in enumerate(zip(st, st[1:])):
            h = (a[0], b[0])
            if h not in net.hop_dirs:
                continue
            run[h].append(b[1] - a[2])
            if i > 0:
                dwell[a[0]].append(a[2] - a[1])
                flat[d.line][a[2] - a[1]] += 1
            whole[d.line][(b[1] - a[2]) % 60 == 0] += 1
            dep_all[(h, t["day"])].append((a[2], ti))
            dep_own[(d.id, h, t["day"])].append((a[2], ti))
    for v in (*dep_all.values(), *dep_own.values()):
        v.sort()
    # Lines whose timetable is a coarse template (flat dwell, whole-minute runs)
    coarse = {l for l in whole if whole[l][True] > 0.9 * sum(whole[l].values()) and flat[l] and sum(n for _, n in flat[l].most_common(2)) > 0.9 * sum(flat[l].values())}

    def published(d, c, day):
        for x in (net.by_code[c].src.get("firstLastTrain") or {}).get("services", []):
            if x["serviceId"] == d.service:
                for k in MD_DAYS[day]:
                    v = x["times"].get(k)
                    if v and v.get("firstTrain") and v.get("lastTrain"):
                        return day_secs(v["firstTrain"]), day_secs(v["lastTrain"])
        return None

    def raw_total(h):
        return median(run[h]) + (median(dwell[h[1]]) if dwell[h[1]] else 30) if run.get(h) else None

    # For coarse MRT lines, rescale against how one published last train progresses along the line.
    scale = {}
    for d in net.dirs:
        if d.line not in coarse or mode(d) != "mrt":
            continue
        acc, obs = 0.0, []
        for i, c in enumerate(d.codes):
            p = published(d, c, "weekday")
            if p:
                obs.append((acc, p[1]))
            if i + 1 < len(d.codes):
                r = raw_total((c, d.codes[i + 1]))
                if r is None:
                    break
                acc += r
        if len(obs) > 5 and obs[-1][0] > obs[0][0]:
            k = (obs[-1][1] - obs[0][1]) / (obs[-1][0] - obs[0][0])
            if 0.5 < k < 1.1:
                scale.setdefault(d.line, []).append(min(k, 1.0))
    scale = {l: sum(v) / len(v) for l, v in scale.items()}

    seg_len = {}
    for d in net.dirs:
        for i, h in enumerate(hops(d.codes)):
            seg_len.setdefault(h, d.pos[i + 1] - d.pos[i])
    # calibrate the fallback model on measured hops of each line
    ratio = defaultdict(list)

    def dwell_at(d, c):
        if d.line in scale or not dwell[c]:
            return DWELL[mode(d)] + (10 if mode(d) == "mrt" and len(net.by_code[c].codes) > 1 else 0), True
        return int(round(median(dwell[c]))), False

    for d in net.dirs:
        for h in hops(d.codes):
            if run.get(h):
                ratio[d.line].append(raw_total(h) * scale.get(d.line, 1) / model_run(seg_len[h], mode(d)))
    ratio = {l: median(v) for l, v in ratio.items()}

    def reaches(ti, d):
        t = feed.trips[ti]
        if d.circular:
            return False  # a loop has no terminus
        return t["stops"][-1][0] in (d.codes[-1], served[d.id])

    out = []
    windows = [(p, hm(a), hm(b)) for p, a, b in PERIODS]
    served = {}
    for d in net.dirs:
        served[d.id] = next((h[1] for h in reversed(hops(d.codes)) if run.get(h)), d.codes[-1])

    for d in net.dirs:
        hs = hops(d.codes)
        own = [h for h in hs if net.hop_dirs[h][0] is d] or hs
        # a branch counts only its own trains; otherwise every train running this way counts
        own_set, split = set(own), len(own) < len(hs)

        def events(h, day):
            return dep_own[(d.id, h, day)] if split else dep_all[(h, day)]

        def span(h, day):
            ev = events(h, day)
            return (ev[0][0], ev[-1][0]) if ev else published(d, h[0], day)

        count = {h: sum(len(events(h, day)) for day in DAY_TYPES) for h in own}
        top = max(count.values())
        typical = lambda group: min(group, key=lambda h: (abs(count[h] - median(count[g] for g in group)), abs(own.index(h) - len(own) / 2)))
        ref = typical([h for h in own if cov.contains(*net.xz(h[0]))] or own)

        segs = []
        for h in dict.fromkeys(hs):
            dw, dw_est = dwell_at(d, h[1])
            if run.get(h) and d.line not in scale:
                r, est = int(round(median(run[h]))), d.line in coarse
            elif run.get(h):
                r, est = int(round(max(45, raw_total(h) * scale[d.line] - dw))), True
            else:
                r, est = int(round(max(45, model_run(seg_len[h], mode(d)) * ratio.get(d.line, 1) - dw))), True
            segs.append({"from": sid(h[0]), "to": sid(h[1]), "fromCode": h[0], "toCode": h[1], "distance": round(seg_len[h]),
                         "runSeconds": r, "dwellSeconds": dw, "estimated": est, "dwellEstimated": dw_est})
        by_hop = {(s["fromCode"], s["toCode"]): s for s in segs}
        offsets = [0]
        for h in hs:
            offsets.append(offsets[-1] + by_hop[h]["runSeconds"] + by_hop[h]["dwellSeconds"])

        headways = {}
        for day in DAY_TYPES:
            ts = [t for t, _ in events(ref, day)]
            headways[day] = {p: headway(ts, a, b) for p, a, b in windows}

        stops = []
        for i, h in enumerate(hs):
            c = h[0]
            if c in d.codes[:i]:
                continue
            shared = h not in own_set
            row = {"station": sid(c), "code": c, "offsetSeconds": offsets[i], "firstLast": {}}
            for day in DAY_TYPES:
                evs = events(h, day)
                pub = published(d, c, day) if d.line in coarse or not evs else None
                if pub and not shared:
                    e = {"first": clock(pub[0]), "last": clock(pub[1]), "lastToTerminus": None if d.circular else clock(pub[1]), "estimated": False, "source": "mrtdown"}
                    e["headway"] = local(evs)
                elif evs:
                    full = [t for t, ti in evs if reaches(ti, d)]
                    e = {"first": clock(evs[0][0]), "last": clock(evs[-1][0]),
                         "lastToTerminus": clock(full[-1]) if full else None, "estimated": d.line in coarse, "source": "lta-gtfs", "headway": local(evs)}
                else:
                    # trains may simply skip the shared part of a branch on this day; only unserved track is filled in
                    e = None if shared else extrapolate(i, len(hs), offsets, lambda k: span(hs[k], day), lambda k: hs[k] in own_set)
                row["firstLast"][day] = e
            stops.append(row)

        workings = []
        patt = defaultdict(lambda: defaultdict(list))
        for day in DAY_TYPES:
            for t0, ti in dep_own[(d.id, ref, day)]:
                t = feed.trips[ti]
                patt[(t["stops"][0][0], t["stops"][-1][0], t["headsign"])][day].append(t0)
        size = lambda days: sum(map(len, days.values()))
        total = sum(map(size, patt.values()))
        for (a, b, sign), days in sorted(patt.items(), key=lambda kv: -size(kv[1])):
            if size(days) >= 0.05 * total and a in net.by_code and b in net.by_code:
                workings.append({"from": sid(a), "to": sid(b), "headsign": sign, "trips": {day: len(days.get(day, [])) for day in DAY_TYPES},
                                 "headways": {day: {p: headway(days.get(day, []), x, y) for p, x, y in windows} for day in DAY_TYPES}})

        out.append({"id": d.id, "line": d.line, "pattern": d.pattern, "direction": d.index, "name": d.name,
                    "referenceStation": sid(ref[0]), "headways": headways, "trips": {day: len(dep_own[(d.id, ref, day)]) for day in DAY_TYPES},
                    "workings": workings, "dwellSeconds": int(median(x["dwellSeconds"] for x in segs)),
                    "totalSeconds": offsets[-1] - by_hop[hs[-1]]["dwellSeconds"], "segments": segs, "stops": stops,
                    "estimated": d.line in coarse or top == 0, "source": source})
    return {"dayTypes": list(DAY_TYPES), "serviceDates": feed.dates, "periods": [{"id": p, "start": a, "end": b} for p, a, b in PERIODS],
            "feedVersion": feed.info.get("feed_version"), "directions": out}
