"""LTA GTFS Schedule (Train) reader."""
import csv, datetime, io, zipfile
from collections import defaultdict

DAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]
DAY_TYPES = {"weekday": 2, "saturday": 5, "sunday": 6}


def secs(t):
    h, m, s = t.split(":")
    return int(h) * 3600 + int(m) * 60 + int(s)


def ymd(s):
    return datetime.date(int(s[:4]), int(s[4:6]), int(s[6:8]))


class Feed:
    def __init__(self, path, today, holidays=()):
        z = zipfile.ZipFile(path)
        names = {n.rsplit("/", 1)[-1]: n for n in z.namelist()}
        rd = lambda n: csv.DictReader(io.TextIOWrapper(z.open(names[n + ".txt"]), "utf-8-sig", newline="")) if n + ".txt" in names else []
        self.stops = {r["stop_id"]: r for r in rd("stops")}
        self.routes = {r["route_id"]: r for r in rd("routes")}
        self.info = next(iter(rd("feed_info")), {})
        cal = list(rd("calendar"))
        exc = defaultdict(dict)
        for r in rd("calendar_dates"):
            exc[ymd(r["date"])][r["service_id"]] = r["exception_type"]
        trips = {r["trip_id"]: r for r in rd("trips")}
        freq = defaultdict(list)
        for r in rd("frequencies"):
            a, b, h = secs(r["start_time"]), secs(r["end_time"]), int(r["headway_secs"])
            freq[r["trip_id"]] += list(range(a, b, h))
        used = {t["service_id"] for t in trips.values()}
        cal = [c for c in cal if c["service_id"] in used]

        def active(d, ignore_exc=False):
            k = d.strftime("%Y%m%d")
            s = {c["service_id"] for c in cal if c[DAYS[d.weekday()]] == "1" and c["start_date"] <= k <= c["end_date"]}
            if not ignore_exc or not cal:
                for sid, e in exc.get(d, {}).items():
                    if sid in used:
                        (s.add if e == "1" else s.discard)(sid)
            return s

        lo = min([ymd(c["start_date"]) for c in cal] or list(exc))
        hi = max([ymd(c["end_date"]) for c in cal] or list(exc))
        ref = min(max(today, lo), hi)
        short = {c["service_id"]: (ymd(c["end_date"]) - ymd(c["start_date"])).days < 6 for c in cal}
        self.dates, chosen = {}, {}
        for dt, wd in DAY_TYPES.items():
            one = datetime.timedelta(days=1)
            # nearest ordinary day from today on, so newly introduced timetables are picked up
            scan = [ref + k * one for k in range(35)] + [ref - k * one for k in range(1, 35)]
            scan = [e for e in scan if e.weekday() == wd and lo <= e <= hi]
            plain = [e for e in scan if e not in exc and e.isoformat() not in holidays and active(e)
                     and not any(short.get(sid) for sid in active(e))]
            d = (plain or [e for e in scan if active(e)] or [ref])[0]
            self.dates[dt] = d.isoformat()
            for sid in active(d):
                chosen.setdefault(sid, []).append(dt)

        code = {i: (s.get("stop_code") or i.split("_")[0]).strip() for i, s in self.stops.items()}
        raw = defaultdict(list)
        for r in rd("stop_times"):
            t = trips.get(r["trip_id"])
            if t and t["service_id"] in chosen:
                a, b = r["arrival_time"] or r["departure_time"], r["departure_time"] or r["arrival_time"]
                if a:
                    raw[r["trip_id"]].append((int(r["stop_sequence"]), r["stop_id"], secs(a), secs(b)))
        self.trips = []  # dicts: route, headsign, day, stops [(code, arr, dep, platform)]
        for tid, rows in raw.items():
            if len(rows) < 2:
                continue
            rows.sort()
            t = trips[tid]
            seq = [(code[i], a, b, self.stops[i].get("platform_code") or "") for _, i, a, b in rows]
            shifts = [f - seq[0][2] for f in freq[tid]] if tid in freq else [0]
            for dt in chosen[t["service_id"]]:
                for sh in shifts:
                    self.trips.append({"route": t["route_id"], "headsign": t.get("trip_headsign") or "", "dir": t.get("direction_id", ""),
                                       "day": dt, "stops": seq if not sh else [(c, a + sh, b + sh, p) for c, a, b, p in seq]})
        self.codes = {}
        for t in self.trips:
            for c, *_ in t["stops"]:
                self.codes.setdefault(c, t["route"])
        self.place, self.exits = {}, []
        for i, s in self.stops.items():
            lt, ll = s.get("location_type") or "0", (float(s["stop_lon"] or 0), float(s["stop_lat"] or 0))
            if lt == "0" and code[i] in self.codes:
                self.place.setdefault(code[i], (s["stop_name"].strip(), *ll))
            elif lt == "2" and code[i] in self.codes:
                self.exits.append((code[i], s["stop_name"].strip(), *ll))
