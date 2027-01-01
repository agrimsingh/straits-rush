"""Traffic volumes: LTA static traffic counts and the optional TrafficFlow API."""
import csv, datetime, functools, gzip, io, json, math, os, re, tempfile, zipfile
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np
import openpyxl
import pyogrio
import pyogrio.raw
import shapely
from shapely.geometry import Point

from ..common import r2
from ..frame import TILE, tile_id, to_lat, to_lon, to_xz
from .network import axis_diff, dir_diff, heading_of
from .sources import DATAMALL, download, svy_to_xz

COUNT_URL = f"{DATAMALL}/content/dam/datamall/datasets/Geospatial/Traffic_Count_Data.zip"
SLOT = re.compile(r"^\s*(\d{1,2}):?(\d{2})\s*(?:hrs)?\s*[-–to]+\s*(\d{1,2}):?(\d{2})")
MOVE = re.compile(r"^\s*[VP]\s*\d+\w*\s*$", re.I)


def vclass(h):
    h = re.sub(r"\s+", " ", str(h or "")).strip().lower()
    if h.startswith("car"): return "car"
    if h.startswith("taxi"): return "taxi"
    if h.startswith("lgv") or h.startswith("light"): return "lgv"
    if h.startswith(("hgv", "vhgv", "heavy")): return "hgv"
    if "private bus" in h: return "privateBus"
    if "public bus" in h: return "publicBus"
    if h.startswith("bus"): return "privateBus"
    if h in ("mc", "mcs") or h.startswith("motor"): return "motorcycle"
    if h in ("p", "ped", "peds") or h.startswith("pedestrian"): return "ped"
    return None


def _n(v):
    return float(v) if isinstance(v, (int, float)) else 0.0


def _hm(m):
    return f"{m // 60:02d}:{m % 60:02d}"


def parse_count(blob):
    """Summarise one traffic count workbook. Movement ids (V1..) are only explained by a picture."""
    wb = openpyxl.load_workbook(io.BytesIO(blob), data_only=True, read_only=True)
    res, lanes = None, {}
    for ws in wb.worksheets:
        name = ws.title.lower()
        if "queue" in name:
            continue
        rows = [r for r in ws.iter_rows(values_only=True)]
        if "lane" in name:
            for r in rows[1:]:
                if len(r) >= 3 and isinstance(r[1], str) and isinstance(r[2], (int, float)):
                    lanes[r[1].strip().upper()] = r[2]
            continue
        if res:
            continue
        for hi, r in enumerate(rows[:60]):
            tc = next((j for j, v in enumerate(r[:4]) if isinstance(v, str) and v.strip().lower().startswith("time")), None)
            if tc is not None and hi + 1 < len(rows):
                res = _parse_table(rows, hi, tc)
                if res:
                    break
    wb.close()
    if res and lanes:
        res["lanes"] = sum(v for k, v in lanes.items() if k in res["moves"])
    return res


def _parse_table(rows, hi, tc):
    head = rows[hi]
    mrow = rows[hi - 1] if hi else ()
    unit, dur = "vehicles", None
    for r in rows[:hi]:
        cells = [v for v in r[:6] if v is not None]
        for k, v in enumerate(cells):
            s = str(v).lower()
            if s.startswith("unit") and "pcu" in " ".join(map(str, cells)).lower():
                unit = "pcu"
            if s.startswith("survey duration") and k + 1 < len(cells):
                dur = str(cells[k + 1])
    cls = [vclass(v) if j > tc else None for j, v in enumerate(head)]
    moves, cur = {}, None
    for j in range(tc + 1, len(head)):
        m = mrow[j] if j < len(mrow) else None
        if m is not None and str(m).strip():
            cur = str(m).replace(" ", "").upper() if MOVE.match(str(m)) else None
        if str(head[j] or "").strip().lower().startswith("total"):
            cur = None
            continue
        if cls[j] and cls[j] != "ped":
            moves.setdefault(cur or "_", []).append(j)
    if not moves:
        return None
    ped = [j for j, c in enumerate(cls) if c == "ped"]
    series, peds, mix, per = {}, defaultdict(float), Counter(), Counter()
    for r in rows[hi + 1:]:
        v = r[tc] if tc < len(r) else None
        m = SLOT.match(v) if isinstance(v, str) else None
        if not m:
            continue
        a, b = int(m[1]) * 60 + int(m[2]), int(m[3]) * 60 + int(m[4])
        if b - a != 15 or a in series:
            continue
        tot = 0.0
        for mv, js in moves.items():
            for j in js:
                x = _n(r[j]) if j < len(r) else 0.0
                tot += x; mix[cls[j]] += x; per[mv] += x
        series[a] = tot
        peds[a] = sum(_n(r[j]) for j in ped if j < len(r))
    total = sum(series.values())
    if len(series) < 4 or total <= 0:
        return None

    def peak(s):
        best = max(((sum(s[t + 15 * k] for k in range(4)), t) for t in s if all(t + 15 * k in s for k in range(4))), default=None)
        return best

    pk = peak(series)
    if not pk:
        return None
    hourly = defaultdict(float); cnt = Counter()
    for t, v in series.items():
        hourly[t // 60] += v; cnt[t // 60] += 1
    out = {"unit": unit, "window": dur, "hours": len(series) / 4, "total": round(total), "peakHour": round(pk[0]),
           "peakHourStart": _hm(pk[1]), "meanHour": round(total / (len(series) / 4)),
           "hourly": {f"{h:02d}": round(v) for h, v in sorted(hourly.items()) if cnt[h] == 4},
           "mix": {k: round(v / total, 3) for k, v in sorted(mix.items()) if v},
           "moves": {k: round(v / total, 3) for k, v in per.items()}}
    if ped:
        out["pedestrianPeakHour"] = round(peak(peds)[0])
    return out


def extract_counts(zip_path):
    """Condense the 500 MB geodatabase to the latest usable survey per site."""
    sites = []
    with tempfile.TemporaryDirectory(dir=os.path.dirname(zip_path)) as tmp:
        with zipfile.ZipFile(zip_path) as zf:
            zf.extractall(tmp)
        gdb = next(str(p) for p in Path(tmp).rglob("*.gdb"))
        layers = [l for l, _ in pyogrio.list_layers(gdb)]
        pts, att = next(l for l in layers if not l.endswith("__ATTACH")), next(l for l in layers if l.endswith("__ATTACH"))
        meta, fid, wkb, cols = pyogrio.raw.read(gdb, layer=pts, return_fids=True)
        cols = dict(zip(meta["fields"], (c.tolist() for c in cols)))
        meta, afid, _, acols = pyogrio.raw.read(gdb, layer=att, columns=["REL_OBJECTID", "ATT_NAME"], return_fids=True)
        acols = dict(zip(meta["fields"], (c.tolist() for c in acols)))
        by_site = defaultdict(list)
        for f, rel, n in zip(afid.tolist(), acols["REL_OBJECTID"], acols["ATT_NAME"]):
            m = re.search(r"(\d{4}-\d{2}-\d{2})", n or "")
            if m and n.lower().endswith(".xlsx"):
                by_site[rel].append((m[1], f))
        chosen = {}
        for rel, lst in by_site.items():
            lst.sort(reverse=True)
        todo = [(rel, lst[0]) for rel, lst in by_site.items()]
        for attempt in range(2):
            want = {f: (rel, d) for rel, (d, f) in todo}
            fids = sorted(want)
            for k in range(0, len(fids), 100):
                meta, ff, _, data = pyogrio.raw.read(gdb, layer=att, columns=["DATA"], fids=fids[k:k + 100], return_fids=True)
                for f, blob in zip(ff.tolist(), data[0]):
                    try:
                        r = parse_count(bytes(blob))
                    except Exception:
                        r = None
                    if r:
                        chosen[want[f][0]] = {**r, "date": want[f][1]}
            todo = [(rel, lst[1]) for rel, lst in by_site.items() if rel not in chosen and len(lst) > 1]
        for k, f in enumerate(fid.tolist()):
            if f in chosen and wkb[k] is not None:
                c = svy_to_xz(shapely.get_coordinates(shapely.from_wkb(wkb[k]))[:1])[0]
                sites.append({"site": str(cols["SiteID"][k]), "location": cols["Location"][k],
                              "lon": round(to_lon(c[0]), 7), "lat": round(to_lat(c[1]), 7), **chosen[f]})
    return sites


def load_counts(cache):
    path = Path(cache) / "traffic_counts.json.gz"
    if not path.exists():
        z = Path(cache) / "Traffic_Count_Data.zip"
        keep = z.exists()
        if not keep:
            print("downloading Traffic_Count_Data.zip (about 500 MB)")
            download(COUNT_URL, z)
        sites = extract_counts(str(z))
        with gzip.open(path, "wt", encoding="utf-8") as f:
            json.dump(sites, f, separators=(",", ":"))
        if not keep:
            z.unlink()
    with gzip.open(path, "rt", encoding="utf-8") as f:
        return json.load(f)


ABBR = {"rd": "road", "st": "street", "ave": "avenue", "jln": "jalan", "lor": "lorong", "dr": "drive", "cl": "close",
        "blvd": "boulevard", "cres": "crescent", "hwy": "highway", "bkt": "bukit", "upp": "upper", "tg": "tanjong",
        "kg": "kampong", "ln": "lane", "pl": "place", "quay": "quay", "expwy": "expressway", "mohd": "mohamed",
        "ctrl": "central", "cir": "circus", "ter": "terrace", "wk": "walk", "gdn": "gardens", "killinery": "killiney", "bouelvard": "boulevard"}
LINK = {"aye": "ayer rajah expressway", "cte": "central expressway", "ecp": "east coast parkway", "kpe": "kallang paya lebar expressway",
        "mce": "marina coastal expressway", "pie": "pan island expressway", "bke": "bukit timah expressway",
        "sle": "seletar expressway", "tpe": "tampines expressway", "kje": "kranji expressway", "nsc": "north south corridor"}


@functools.lru_cache(maxsize=None)
def norm(s):
    words = [ABBR.get(w, w) for w in re.sub(r"[^a-z0-9 ]+", " ", (s or "").lower()).split()]
    return " ".join(LINK.get(w, w) for w in words)


def edge_names(e):
    return {n for n in (norm(e.get("name")), norm(e.get("ref"))) if n}


def walk_along(net, i, limit=400.0, cross=False):
    """Edges continuing edge i in both directions while the name holds and no major road joins."""
    seen = {i: 0.0}
    e0 = net.edges[i]
    names = edge_names(e0)
    stack = [(i, n, 0.0) for n in (e0["from"], e0["to"])]
    while stack:
        cur, node, dist = stack.pop()
        cands = [j for j in net.at[node] if j != cur]
        same = []
        for j in cands:
            e = net.edges[j]
            g0, g1 = net.edges[cur], e
            a = net.tangent(cur, net.length(cur) if g0["to"] == node else 0)
            b = net.tangent(j, 0 if g1["from"] == node else net.length(j))
            if g0["from"] == node: a = -a
            if g1["to"] == node: b = -b
            if ((edge_names(e) & names) or (e0["link"] and not names and len(cands) == 1)) and a @ b > 0.7 and e["link"] == e0["link"]:
                same.append(j)
        major = [j for j in cands if j not in same and net.edges[j]["class"] not in ("service",) and not net.edges[j]["link"]]
        if cross and len(same) > 1:
            same = same[:1]
        if len(same) != 1 or (major and dist > 0 and not cross):
            continue
        j = same[0]
        if j in seen or dist > limit:
            continue
        seen[j] = dist + net.length(j) / 2
        e = net.edges[j]
        stack.append((j, e["to"] if e["from"] == node else e["from"], dist + net.length(j)))
    return seen


def junction_arms(net, x, z, loc, radius=40.0):
    """[(edge, incoming lanes)] crossing a ring around the junction."""
    ring = Point(x, z).buffer(radius).exterior
    arms = []
    for i in net.tree.query(ring, predicate="intersects").tolist():
        e = net.edges[i]
        if e["class"] == "service" or e["tunnel"]:
            continue
        names = edge_names(e)
        if not e["link"] and names and not any(n in loc or n.split()[0] in loc for n in names):
            continue
        if e["link"] or not names:
            continue
        for q in shapely.get_parts(ring.intersection(net.geoms[i])):
            if q.geom_type != "Point":
                continue
            t = net.tangent(i, net.project(i, q.x, q.y)[0])
            inward = t @ np.array([x - q.x, z - q.y]) > 0
            n = (e["lanes"] if inward else 0) if e["oneway"] else (e["lanesForward"] if inward else e["lanesBackward"])
            if n > 0:
                arms.append((i, n))
    return arms


def is_midblock(site):
    return (" between " in site["location"].lower() or not site["site"].upper().startswith("J")) and len(site["moves"]) <= 3


def assign_counts(net, sites, cov):
    """Returns (count site records, per-edge flow)."""
    recs, flow = [], {}

    def put(i, dist, rec):
        if i not in flow or dist < flow[i][0]:
            flow[i] = (dist, rec)

    priors = defaultdict(list)
    for s in sites:
        x, z = to_xz(s["lon"], s["lat"])
        if not cov.contains(x, z):
            continue
        mid = is_midblock(s)
        ramp = re.search(r"\b(exit|slip)", s["location"].split(",")[-1].lower()) and " between " not in s["location"].lower()
        loc = norm(s["location"])
        head = norm(re.split(r"\bbetween\b", s["location"], flags=re.I)[0])
        cands = net.near(Point(x, z), 45)
        named = [(d, i) for d, i in cands if any(re.search(rf"\b{re.escape(n)}\b", head if mid else loc) for n in edge_names(net.edges[i]))]
        if mid and ramp:
            named = [(d, i) for d, i in cands if net.edges[i]["link"]]
        else:
            named = [(d, i) for d, i in named if not net.edges[i]["link"]] or named
        if mid and not named:
            named = [(d, i) for d, i in cands if d < 15 and net.edges[i]["class"] != "service" and not net.edges[i]["link"]]
        sid = f"tc-{re.sub(r'[^A-Za-z0-9]+', '', s['site'])}"
        rec = {"id": sid, "x": r2(x), "z": r2(z), "kind": "midblock" if mid else "junction", "location": s["location"],
               **{k: s[k] for k in ("date", "unit", "hours", "total", "peakHour", "peakHourStart", "meanHour", "hourly", "mix")},
               "movements": len(s["moves"])}
        if "pedestrianPeakHour" in s:
            rec["pedestrianPeakHour"] = s["pedestrianPeakHour"]
        rec["edge"] = net.id((named or cands or [(0, None)])[0][1])
        recs.append(rec)
        if not named or s["unit"] != "vehicles":
            continue
        base = {"source": "lta-traffic-count", "site": sid, "date": s["date"]}
        if mid:
            i = named[0][1]
            e = net.edges[i]
            t0 = net.tangent(i, net.project(i, x, z)[0])
            shares = sorted(s["moves"].values(), reverse=True)
            opp = next((j for d, j in named if net.edges[j]["oneway"] and net.tangent(j, net.project(j, x, z)[0]) @ t0 < -0.7), None)
            if not e["oneway"] or len(shares) == 1:
                targets = [(i, s["peakHour"], False)]
                if not e["link"]:
                    priors[e["class"]].append(s["peakHour"] / max(1, e["lanes"]))
            elif opp is not None and len(shares) == 2:
                # direction of V1/V2 is only in a picture, so each carriageway gets half
                targets = [(i, s["peakHour"] / 2, True), (opp, s["peakHour"] / 2, True)]
                priors[e["class"]].append(s["peakHour"] / max(1, e["lanes"] + net.edges[opp]["lanes"]))
            elif opp is None and len(shares) <= 3 and s.get("lanes"):
                targets = [(i, s["peakHour"], True)]
            else:
                continue
            for j, v, split in targets:
                for k, dist in walk_along(net, j).items():
                    put(k, dist + 0.01, {"vehiclesPerHour": round(v), **base, "estimated": bool(split or dist > 60),
                                         "method": "midblock-split" if split else "midblock"})
        else:
            # junction total spread over the incoming approaches in proportion to their lanes
            arms = junction_arms(net, x, z, loc)
            tot = sum(n for _, n in arms)
            if tot < 1:
                continue
            den = max(s["lanes"], 1) if s.get("lanes") else tot
            per_lane = min(s["peakHour"] / max(den, tot * 0.6), 1500)
            for i, n in arms:
                e = net.edges[i]
                v = per_lane * (n if e["oneway"] else max(1, e["lanes"]))
                for k, dist in walk_along(net, i, 150).items():
                    put(k, 100 + dist, {"vehiclesPerHour": round(v * net.edges[k]["lanes"] / max(1, e["lanes"])), **base,
                                        "estimated": True, "method": "junction-share"})
    return recs, {i: r for i, (_, r) in flow.items()}, dict(priors)


# Vehicles per lane in the peak hour, used only for classes with too few local counts.
DEFAULT_PER_LANE = {"motorway": 1200, "trunk": 600, "primary": 400, "secondary": 330, "tertiary": 250}


def estimate_rest(net, flow, priors):
    med = {}
    for c, d in DEFAULT_PER_LANE.items():
        v = priors.get(c, [])
        w = len(v) / (len(v) + 5)  # shrink toward the default when few counts exist
        med[c] = w * float(np.median(v)) + (1 - w) * d if v else d
    for i, e in enumerate(net.edges):
        c = e["class"].replace("_link", "")
        if i in flow or c not in med:
            continue
        v = med[c] * max(1, e["lanes"]) * (0.6 if e["link"] else 1.0)
        flow[i] = {"vehiclesPerHour": int(round(v, -1)), "source": "estimate", "estimated": True, "method": "class-per-lane"}
    return {c: round(v) for c, v in med.items()}




def _f(v):
    try:
        return float(str(v).replace(",", ""))
    except ValueError:
        return None


def _low(r):
    return {k.lower().replace("_", ""): v for k, v in r.items()}


def _pick(r, *ks):
    return next((r[k] for k in ks if r.get(k) is not None), None)


def records(data):
    if isinstance(data, dict):
        return next((v for v in data.values() if isinstance(v, list)), [])
    return data or []


def _ends(r):
    c = [_f(_pick(r, *ks)) for ks in (("startlon", "startlong", "startlng", "startlongitude"), ("startlat", "startlatitude"),
                                      ("endlon", "endlong", "endlng", "endlongitude"), ("endlat", "endlatitude"))]
    if any(q is None for q in c):
        return None
    return np.array(to_xz(c[0], c[1])), np.array(to_xz(c[2], c[3]))


def index_names(net):
    net.names = [edge_names(e) for e in net.edges]


def match_link(net, a, b, cat=None, name=None):
    """[(edge, 0 forward | 1 backward)] lying along a directed LTA link."""
    L = math.dist(a, b)
    if L < 1:
        return []
    u = (b - a) / L
    h = heading_of(*u)
    reach = min(40.0, 18 + L * 0.04)
    slip = cat in ("SLIP_ROAD", "F", "6")
    expwy = cat in ("CATA", "CAT1", "A", "1")
    n = max(1, int(L // 12))
    want = norm(name)
    found = Counter()
    for k in range(n):
        p = a + u * L * (k + 0.5) / n
        best = None
        for d, i in net.near(Point(p), reach):
            e = net.edges[i]
            if e["class"] == "service" or (expwy and e["class"] not in ("motorway", "trunk")):
                continue
            eh = heading_of(*net.tangent(i, net.project(i, *p)[0], 5))
            if e["oneway"]:
                ang, side = dir_diff(h, eh), 0
            else:
                ang, side = axis_diff(h, eh), (0 if dir_diff(h, eh) < math.pi / 2 else 1)
            if ang > 0.7:
                continue
            sc = d + ang * 15
            if cat:
                sc += (15 if slip != e["link"] else 0) + (25 if not slip and expwy != (e["class"] == "motorway") else 0)
            if want and want in net.names[i]:
                sc -= 4
            if best is None or sc < best[0]:
                best = (sc, i, side)
        if best:
            found[best[1:3]] += 1
    # drop edges clipped only at the link ends
    return [k for k, c in found.items() if c * (L / n) >= min(0.3 * L, 0.4 * net.length(k[0])) or found.most_common(1)[0][0] == k]


def _links(rows, value_keys):
    out = {}
    for r in rows:
        r = _low(r)
        ends = _ends(r)
        v = _f(_pick(r, *value_keys))
        if ends is None or v is None:
            continue
        key = str(_pick(r, "linkid", "id") or tuple(ends[0]))
        rec = out.get(key)
        if rec is None:
            cat = _pick(r, "roadcat", "roadcategory")
            rec = out[key] = {"a": ends[0], "b": ends[1], "v": [], "rows": [], "cat": str(cat) if cat is not None else None,
                              "name": _pick(r, "roadname")}
        rec["v"].append(v); rec["rows"].append(r)
    return out


def _clip(rows, cov):
    w, s, e, n = cov.grow(500).lonlat_bbox()
    out = []
    for r in rows:
        lon, lat = _f(r.get("StartLon")), _f(r.get("StartLat"))
        if lon is not None and lat is not None and w <= lon <= e and s <= lat <= n:
            out.append(r)
    return out


def _day(s):
    for f in ("%d/%m/%Y", "%Y-%m-%d"):
        try:
            return datetime.datetime.strptime(str(s)[:10], f).date()
        except ValueError:
            pass
    return None


def assign_traffic_flow(net, rows, cov):
    """Weekday mean and weekend mean of the 07:00-09:00 hourly volumes."""
    index_names(net)
    links = _links(_clip(rows, cov), ("volume",))
    area = cov.grow(50)
    acc, days = defaultdict(lambda: defaultdict(list)), {}
    for l in links.values():
        if not area.contains(*((l["a"] + l["b"]) / 2)):
            continue
        wd, we, month = [], [], None
        for v, r in zip(l["v"], l["rows"]):
            ds = r.get("date")
            if ds not in days:
                days[ds] = _day(ds)
            day = days[ds]
            (we if day and day.weekday() >= 5 else wd).append(v)
            month = month or (day.strftime("%Y-%m") if day else None)
        if not wd and not we:
            continue
        val = (float(np.mean(wd or we)), float(np.mean(we)) if we else None, month)
        for i, side in match_link(net, l["a"], l["b"], l["cat"], l["name"]):
            acc[i][side].append(val)
    flow = {}
    for i, sides in acc.items():
        tot = lambda k: sum(np.mean([q[k] for q in s if q[k] is not None] or [0]) for s in sides.values())
        rec = {"vehiclesPerHour": round(float(tot(0))), "source": "lta-trafficflow", "estimated": False, "method": "api"}
        if tot(1):
            rec["weekend"] = round(float(tot(1)))
        if next(iter(sides.values()))[0][2]:
            rec["date"] = next(iter(sides.values()))[0][2]
        flow[i] = rec
    return flow


def spread_flow(net, flow, limit=600.0):
    """Carry measured flow along the same road."""
    best = {}
    seed = [(i, f) for i, f in flow.items() if f["method"] in ("api", "midblock", "midblock-split")]
    for i, f in seed:
        e = net.edges[i]
        if e["link"]:
            continue
        for k, dist in walk_along(net, i, limit, cross=True).items():
            if k in flow and flow[k]["method"] != "junction-share":
                continue
            if (k not in flow or dist < 250) and (k not in best or dist < best[k][0]):
                v = f["vehiclesPerHour"] * min(1.25, max(0.8, net.edges[k]["lanes"] / max(1, e["lanes"])))
                best[k] = (dist, {"vehiclesPerHour": int(round(v, -1)), "source": "estimate", "estimated": True,
                                  "method": "along-road", "from": e["id"]})
    flow.update({k: v for k, (_, v) in best.items()})


def priors_from(net, flow, priors):
    seen = set()
    for i, f in flow.items():
        e = net.edges[i]
        if f["method"] == "api" and not e["link"] and f["vehiclesPerHour"] not in seen:
            seen.add(f["vehiclesPerHour"])
            priors.setdefault(e["class"], []).append(f["vehiclesPerHour"] / max(1, e["lanes"]))


def _squash(s):
    return re.sub(r"[^a-z0-9]", "", str(s).lower())


def records_of(name, blob):
    txt = blob.decode("utf-8-sig", "replace").strip()
    if txt[:1] in "[{":
        try:
            return records(json.loads(txt))
        except ValueError:
            return [json.loads(l) for l in txt.splitlines() if l.strip()]
    return list(csv.DictReader(io.StringIO(txt))) if name.lower().endswith((".csv", ".txt")) or "," in txt[:200] else []


class ApiCache:
    """Reads the LTA API cache (schema geo.lta-api-cache). Never calls the API."""

    def __init__(self, cache, where=None):
        cands = [where, os.environ.get("LTA_API_CACHE"), os.path.join(cache, "lta-api"), os.path.join(cache, "..", "lta-api")]
        self.dir = next((Path(c).resolve() for c in cands if c and (Path(c) / "index.json").exists()), None)
        self.entries = []
        if self.dir:
            ents = json.loads((self.dir / "index.json").read_text()).get("entries", {})
            self.entries = [e for e in (ents.values() if isinstance(ents, dict) else ents)
                            if e.get("status") == "ok" and e.get("file") and (self.dir / e["file"]).exists()]

    @property
    def state(self):
        if not self.dir:
            return "missing"
        return "done" if (self.dir / "DONE").exists() else "bulk" if (self.dir / "BULK_READY").exists() else "partial"

    def samples(self, endpoint):
        """[(capturedAt, records)] for every cached response of an API endpoint, oldest first."""
        res = []
        want = endpoint.lower()
        for e in self.entries:
            if (e.get("endpoint") or "").rstrip("/").rsplit("/", 1)[-1].lower() != want:
                continue
            p = self.dir / e["file"]
            fmt = e.get("format") or p.name
            try:
                blob = gzip.decompress(p.read_bytes()) if fmt.endswith(".gz") else p.read_bytes()
                if fmt.endswith("zip") or blob[:2] == b"PK":
                    rows = []
                    with zipfile.ZipFile(io.BytesIO(blob)) as z:
                        for n in z.namelist():
                            if not n.endswith("/"):
                                rows += records_of(n, z.read(n))
                elif fmt.startswith("bundle"):
                    rows = [r for q in json.loads(blob)["responses"] for r in records(q["body"])]
                else:
                    rows = records_of(e.get("sourceName") or p.name, blob)
            except Exception as err:
                print(f"warning: cannot read {p.name}: {type(err).__name__}")
                continue
            res.append((e.get("capturedAt") or "", rows))
        return sorted(res, key=lambda s: s[0])

    def latest(self, endpoint):
        s = self.samples(endpoint)
        return s[-1][1] if s else []

    def bus_stops(self):
        out = {str(r["BusStopCode"]): {"name": r.get("Description"), "services": set()} for r in self.latest("BusStops") if "BusStopCode" in r}
        for r in self.latest("BusRoutes"):
            if str(r.get("BusStopCode")) in out:
                out[str(r["BusStopCode"])]["services"].add(str(r["ServiceNo"]))
        for v in out.values():
            v["services"] = sorted(v["services"], key=lambda s: (int(re.match(r"\d*", s)[0] or 0), s))
        return out

    def taxi_stands(self):
        return {str(r["TaxiCode"]): r for r in self.latest("TaxiStands") if r.get("TaxiCode")}


def sampled_speeds(net, samples, cov):
    if not samples:
        return {}, []
    index_names(net)
    area, per, cache = cov.grow(50), defaultdict(lambda: defaultdict(list)), {}
    for n, (_, rows) in enumerate(samples):
        for key, l in _links(_clip(rows, cov), ("speedband",)).items():
            if min(l["v"]) < 1 or not area.contains(*((l["a"] + l["b"]) / 2)):
                continue
            if key not in cache:
                cache[key] = match_link(net, l["a"], l["b"], l["cat"], l["name"])
            for i, _ in cache[key]:
                per[i][n].append(float(np.mean(l["v"])))
    out = {}
    for i, s in per.items():
        bands = [round(float(np.mean(s[n])), 1) if n in s else None for n in range(len(samples))]
        got = [v for v in bands if v is not None]
        out[i] = {"band": round(float(np.mean(got)), 1), "speedKmh": round(float(np.mean(got)) * 10 - 5), "samples": bands}
    return out, [ts for ts, _ in samples]


def works_owner(dept):
    d = (dept or "").upper()
    for keys, kind in ((("LAND TRANSPORT",), "lta"), (("PRIVATE",), "private"), (("PUB", "PUBLIC UTILITIES"), "water"),
                       (("POWER", "SP GROUP", "GAS"), "power"), (("TOWNSHIP",), "infrastructure"),
                       (("SINGTEL", "SINGAPORE TELECOM", "NETLINK", "STARHUB", "TEL", "COMM", "LWS", "NETWORK", "M1"), "telecom")):
        if any(k in d for k in keys):
            return kind
    return "other"


def road_works(net, api):
    by_name = defaultdict(list)
    for i, e in enumerate(net.edges):
        if e["class"] != "service":
            for n in edge_names(e):
                by_name[n].append(i)
    out, roads, seen = [], {}, set()
    for endpoint, kind in (("RoadWorks", "works"), ("RoadOpenings", "opening")):
        for r in api.latest(endpoint):
            r = _low(r)
            name = norm(r.get("roadname"))
            wid = f"rw-{r.get('eventid')}-{_squash(name)}"
            if name in by_name and wid not in seen:
                seen.add(wid)
                rid = _squash(name)
                roads.setdefault(rid, sorted(net.id(i) for i in by_name[name]))
                out.append({"id": wid, "kind": kind, "road": r["roadname"].title(), "roadKey": rid, "start": r.get("startdate"),
                            "end": r.get("enddate"), "owner": works_owner(r.get("svcdept"))})
    return sorted(out, key=lambda w: w["id"]), dict(sorted(roads.items()))


def taxi_density(samples, cov):
    if not samples:
        return None
    cells, totals = Counter(), []
    for _, rows in samples:
        n = 0
        for r in rows:
            r = _low(r)
            lon, lat = _f(_pick(r, "longitude", "lon", "lng")), _f(_pick(r, "latitude", "lat"))
            if lon is None or lat is None:
                continue
            x, z = to_xz(lon, lat)
            if cov.contains(x, z):
                cells[tile_id(x, z)] += 1; n += 1
        totals.append(n)
    k = len(samples)
    return {"cellSize": TILE, "samples": [{"time": ts, "count": t} for (ts, _), t in zip(samples, totals)],
            "meanCount": round(sum(totals) / k, 1), "cells": {c: round(v / k, 2) for c, v in sorted(cells.items())}}


def build_layer(net, api, cov, flow, sites, per_lane, allowed):
    speeds, times = sampled_speeds(net, api.samples("TrafficSpeedBands"), cov)
    works, work_edges = road_works(net, api)
    taxis = taxi_density(api.samples("Taxi-Availability"), cov)
    items = []
    for i in sorted(set(flow) | set(speeds)):
        eid = net.id(i)
        if eid not in allowed:
            continue
        rec = {"id": eid, "edge": eid}
        if i in flow:
            rec["flow"] = flow[i]
        if i in speeds:
            rec["speed"] = speeds[i]
        items.append(rec)
    used_api = bool(speeds or works or taxis or any(f["source"] == "lta-trafficflow" for f in flow.values()))
    body = {"speedSamples": times, "classFlowPerLane": per_lane, "countSites": sites, "roadWorks": works, "roadWorksEdges": work_edges, "taxiDensity": taxis, "items": items}
    stats = {"apiCache": api.state, "countSites": len(sites), "apiFlowEdges": sum(f["source"] == "lta-trafficflow" for f in flow.values()),
             "speedEdges": len(speeds), "speedSamples": len(times), "roadWorks": len(works), "taxiSamples": len(taxis["samples"]) if taxis else 0}
    return body, ["lta-datamall", "openstreetmap"] + (["lta-datamall-api"] if used_api else []), stats
