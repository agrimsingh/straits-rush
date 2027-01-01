"""ridership.json: average hourly taps per day from LTA monthly totals."""
import calendar, datetime, math
from collections import defaultdict

import numpy as np

from .util import read_csv

TYPES = {"WEEKDAY": "weekday", "WEEKENDS/HOLIDAY": "weekend"}


def day_counts(month, holidays):
    y, m = map(int, month.split("-"))
    days = [datetime.date(y, m, d) for d in range(1, calendar.monthrange(y, m)[1] + 1)]
    wd = sum(1 for d in days if d.weekday() < 5 and d.isoformat() not in holidays)
    return {"weekday": wd, "weekend": len(days) - wd}


def load(path, holidays, key):
    rows = read_csv(path)
    if not rows:
        return None, {}
    month = rows[0]["YEAR_MONTH"].strip()
    n = day_counts(month, holidays)
    acc, codes = {}, defaultdict(set)
    for r in rows:
        dt, code = TYPES.get(r["DAY_TYPE"].strip()), r["PT_CODE"].strip()
        k = key(code)
        if dt is None or k is None or not r["TIME_PER_HOUR"].strip():  # LTA files hold a few taps with no hour
            continue
        a = acc.setdefault(k, {t: np.zeros((2, 24)) for t in TYPES.values()})[dt]
        h = int(r["TIME_PER_HOUR"]) % 24
        a[0, h] += float(r["TOTAL_TAP_IN_VOLUME"]) / n[dt]
        a[1, h] += float(r["TOTAL_TAP_OUT_VOLUME"]) / n[dt]
        codes[k].add(code)
    return {"month": month, "days": n, "holidaysKnown": any(h.startswith(month[:4]) for h in holidays)}, (acc, codes)


def scale_of(acc):
    """99th percentile of non-zero hourly totals, island-wide."""
    v = np.concatenate([a.sum(0) for x in acc.values() for a in x.values()]) if acc else np.zeros(1)
    v = v[v > 0]
    return float(np.percentile(v, 99)) if len(v) else 1.0


def encode(x, ref):
    out = {}
    for dt, a in x.items():
        tot = a.sum(0)
        out[dt] = {"tapIn": [int(round(v)) for v in a[0]], "tapOut": [int(round(v)) for v in a[1]],
                   "crowd": [round(min(1.0, math.sqrt(v / ref)), 3) for v in tot], "daily": int(round(tot.sum()))}
    return out


def build_ridership(net, paths, meta, holidays, mrt, bus_ids):
    res = {"dayTypes": list(TYPES.values()), "months": {}, "normalisation": {"method": "min(1, sqrt((tapIn + tapOut) / reference))"}}

    def find(code):
        for c in code.split("/"):
            st = net.by_code.get(net.alias.get(c.strip(), c.strip()))
            if st:
                return st.id

    res["stations"], res["busStops"] = [], []
    if "pv-train.csv" in paths:
        info, (acc, codes) = load(paths["pv-train.csv"], holidays, find)
        ref = scale_of(acc)
        res["months"]["rail"] = info
        res["normalisation"]["railReference"] = round(ref)
        typical = {}
        for mode in ("mrt", "lrt"):
            group = [acc[s.id] for s in net.stations.values() if s.id in acc and len(s.codes) == 1 and net.lines[net.info[s.codes[0]]["line"]]["mode"] == mode]
            if group:
                typical[mode] = {dt: np.median([g[dt] for g in group], axis=0) for dt in TYPES.values()}
        for s in mrt["stations"]:
            st = net.stations[s["id"]]
            mode = net.lines[s["lines"][0]]["mode"]
            x = acc.get(s["id"])
            est = x is None
            if est:
                if mode not in typical:
                    continue
                x = typical[mode]
            res["stations"].append({"id": s["id"], "codes": sorted(codes.get(st.id, [])), "inArea": s["inArea"], **encode(x, ref),
                                    "estimated": est, "source": "network-median" if est else meta["rail"]})
    if "pv-bus.csv" in paths:
        info, (acc, _) = load(paths["pv-bus.csv"], holidays, lambda c: c.zfill(5))
        ref = scale_of(acc)
        res["months"]["bus"] = info
        res["normalisation"]["busReference"] = round(ref)
        res["busStops"] = [{"id": i, **encode(acc[i], ref), "estimated": False, "source": meta["bus"]} for i in sorted(bus_ids) if i in acc]
    return res
