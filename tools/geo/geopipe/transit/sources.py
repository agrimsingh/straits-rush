"""Download and cache every transit input.

Order of preference: a shared LTA API cache (--lta-cache), then the official API when
LTA_ACCOUNT_KEY is set, then community mirrors of the same DataMall files.
"""
import datetime, gzip, html, io, json, os, re, shutil, subprocess, tarfile, time, urllib.error, urllib.parse, urllib.request, zipfile
from pathlib import Path

from ..cli import GEOFABRIK
from ..common import read_json, write_json

UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36"
DATAMALL = "https://datamall.lta.gov.sg"
LTA_API = "https://datamall2.mytransport.sg/ltaodataservice"
MIRROR = "Plentk/LTA_DataMall_API_Output"
SGBUS = "https://raw.githubusercontent.com/cheeaun/sgbusdata/main/data/v1"
VORLD = "https://raw.githubusercontent.com/Vorld/singapore-gtfs/main/data/raw"
MRTDOWN = "https://codeload.github.com/foldaway/mrtdown-data/tar.gz/refs/heads/main"
DGS = {"dgs-exits": "d_b39d3a0871985372d7e1637193335da5", "dgs-railline": "d_6615da031916f656152eafa013748d73",
       "dgs-railstation": "d_6f5107a8cf6c9a32439cffbfa9013423"}
STATIC = {"busstop.zip": r"BusStopLocation[^\"/]*\.zip", "station.zip": r"TrainStation_[^\"/]*\.zip",
          "exit.zip": r"TrainStationExit[^\"/]*\.zip", "codes.zip": r"Train Station Codes[^\"/]*\.zip"}
GTFS_FILES = ("routes", "stops", "trips", "stop_times", "calendar", "calendar_dates", "feed_info")
OSM_FILTER = ["r/route=subway,light_rail,monorail,train,bus,ferry,boat", "r/route_master=subway,light_rail,monorail,bus,ferry",
              "r/public_transport=stop_area", "nwr/railway=subway,light_rail,monorail,rail,station,halt,stop,subway_entrance,"
              "train_station_entrance,platform,construction", "nwr/public_transport", "n/highway=bus_stop",
              "nwr/amenity=ferry_terminal,bus_station", "w/waterway=river,fairway,canal", "w/route=ferry"]
SG_BBOX = "103.55,1.15,104.15,1.49"  # the rail network is needed island-wide for the map, whatever the area


def fetch(url, headers=None, tries=4):
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA, **(headers or {})})
            with urllib.request.urlopen(req, timeout=180) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code in (400, 401, 403, 404) or i == tries - 1:
                raise
        except OSError:
            if i == tries - 1:
                raise
        time.sleep(5 * (i + 1))


def save(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + ".part")
    tmp.write_bytes(data)
    os.replace(tmp, path)


class Cache:
    def __init__(self, root, refresh=False, offline=False):
        self.root = Path(root)
        self.root.mkdir(parents=True, exist_ok=True)
        self.refresh, self.offline = refresh, offline
        mp = self.root / "sources.json"
        self.meta = read_json(mp) if mp.exists() else {}

    def note(self, key, url, kind):
        self.meta[key] = {"url": url, "kind": kind, "accessed": datetime.date.today().isoformat()}
        write_json(self.root / "sources.json", self.meta)

    def get(self, key, url, kind="mirror", make=None):
        """Cached file path, or None when unavailable."""
        p = self.root / key
        if p.exists() and not self.refresh:
            return p
        if self.offline:
            return p if p.exists() else None
        try:
            data = make() if make else fetch(url)
        except Exception as e:  # keep going on stale or fallback data
            print(f"warning: {key}: {type(e).__name__} {getattr(e, 'code', '') or str(e)[:120]}")
            return p if p.exists() else None
        save(p, data)
        self.note(key, url, kind)
        return p


def _dgs(dsid):
    base = f"https://api-open.data.gov.sg/v1/public/api/datasets/{dsid}"
    fetch(base + "/initiate-download")
    for _ in range(10):
        time.sleep(5)
        url = json.loads(fetch(base + "/poll-download")).get("data", {}).get("url")
        if url:
            return fetch(url)
    raise RuntimeError("data.gov.sg download not ready")


def _static(c):
    if c.offline or (not c.refresh and all((c.root / k).exists() for k in STATIC)):
        return
    page = f"{DATAMALL}/content/datamall/en/static-data.html"
    try:
        links = [html.unescape(u) for u in re.findall(r'(/content/dam/datamall/datasets/Geospatial/[^"]+)', fetch(page).decode("utf-8", "replace"))]
    except Exception as e:
        print("warning: LTA static listing unavailable:", e)
        return
    for key, pat in STATIC.items():
        hit = next((u for u in links if re.search("/" + pat + "$", u)), None)
        if hit:
            c.get(key, DATAMALL + urllib.parse.quote(hit), "official")


def _osm(c):
    out = c.root / "osm-transit.osm.pbf"
    if (out.exists() and not c.refresh) or c.offline:
        return
    if not shutil.which("osmium"):
        raise SystemExit("osmium-tool is required to prepare the island-wide transit extract")
    full, clip = c.root / "msb.osm.pbf", c.root / "sg.osm.pbf"
    print("downloading", GEOFABRIK)
    with urllib.request.urlopen(GEOFABRIK) as r, open(full, "wb") as f:
        shutil.copyfileobj(r, f)
    subprocess.run(["osmium", "extract", "-b", SG_BBOX, str(full), "-o", str(clip), "--overwrite"], check=True)
    subprocess.run(["osmium", "tags-filter", str(clip), *OSM_FILTER, "-o", str(out), "--overwrite"], check=True)
    full.unlink(); clip.unlink()
    c.note(out.name, GEOFABRIK, "osm")


def _mrtdown():
    out = {k: {} for k in ("line", "service", "station", "public-holiday")}
    with tarfile.open(fileobj=io.BytesIO(fetch(MRTDOWN))) as t:
        for m in t:
            parts = m.name.split("/")
            if len(parts) == 4 and parts[1] == "data" and parts[2] in out and parts[3].endswith(".json"):
                out[parts[2]][parts[3][:-5]] = json.load(t.extractfile(m))
    return json.dumps(out, ensure_ascii=False).encode()


def _latest_month(folder, prefix):
    """Newest monthly passenger-volume file in the mirror."""
    try:
        listing = json.loads(fetch(f"https://api.github.com/repos/{MIRROR}/contents/{folder}", tries=2))
        months = [m.group(1) for f in listing if (m := re.fullmatch(prefix + r"_(\d{6})\.csv", f["name"]))]
        if months:
            return max(months)
    except Exception:
        pass
    d = datetime.date.today().replace(day=1)
    for _ in range(12):
        d = (d - datetime.timedelta(days=1)).replace(day=1)
        try:
            urllib.request.urlopen(urllib.request.Request(f"https://raw.githubusercontent.com/{MIRROR}/main/{folder}/{prefix}_{d:%Y%m}.csv",
                                                         method="HEAD"), timeout=30).close()
            return f"{d:%Y%m}"
        except OSError:
            continue
    raise RuntimeError("no mirrored passenger-volume month found")


def _mirror(c, have=()):
    raw = f"https://raw.githubusercontent.com/{MIRROR}/main"
    get = lambda k, *a, **kw: True if k in have else c.get(k, *a, **kw)
    get("bus-routes.json", f"{SGBUS}/raw/bus-routes.datamall.json") or get("bus-routes.json", f"{raw}/bus_routes.json")
    get("bus-stops.json", f"{SGBUS}/raw/bus-stops.datamall.json") or get("bus-stops.json", f"{raw}/bus_stops.json")
    get("bus-services.json", f"{raw}/bus_services.json")
    if "bus-services.json" not in have:
        get("bus-services-older.csv", f"{VORLD}/datamall-bus/BusServices.csv")

    def gtfs():
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
            for f in GTFS_FILES:
                z.writestr(f + ".txt", fetch(f"{raw}/gtfs_schedule/{f}.txt"))
        return buf.getvalue()
    get("gtfs-train.zip", f"https://github.com/{MIRROR}/tree/main/gtfs_schedule", make=gtfs)
    for kind, folder in (("train", "pv_train"), ("bus", "pv_busstops")):
        key, pre = f"pv-{kind}.csv", f"transport_node_{kind}"
        if key in have or ((c.root / key).exists() and not c.refresh):
            continue
        try:
            month = None if c.offline else _latest_month(folder, pre)
        except RuntimeError as e:
            print("warning:", e); continue
        if month:
            get(key, f"{raw}/{folder}/{pre}_{month}.csv")
    c.get("mrtdown.json", "https://github.com/foldaway/mrtdown-data", "cc-by", _mrtdown)


def _api(path, key, **q):
    url = f"{LTA_API}/{path}" + ("?" + "&".join(f"{k}={v}" for k, v in q.items()) if q else "")
    return json.loads(fetch(url, {"AccountKey": key, "accept": "application/json"})).get("value", [])


def _paged(path, key):
    rows, skip = [], 0
    while True:
        page = _api(path, key, **{"$skip": skip})
        if not page:
            return json.dumps(rows).encode()
        rows += page
        skip += len(page)


def _linked(path, key):
    v = (_api(path, key) or [{}])[0]
    link = v.get("Link") or v.get("link")
    if not link:
        raise RuntimeError(f"{path}: no download link")
    data = fetch(link)  # signed link: never store it
    if path.startswith("PV/") and data[:2] == b"PK":
        with zipfile.ZipFile(io.BytesIO(data)) as z:
            return z.read(next(n for n in z.namelist() if n.lower().endswith(".csv")))
    return data


def _official(c, key, have=(), max_age_days=7):
    jobs = {"bus-routes.json": ("BusRoutes", _paged), "bus-stops.json": ("BusStops", _paged),
            "bus-services.json": ("BusServices", _paged), "gtfs-train.zip": ("GTFSScheduleTrain", _linked),
            "pv-train.csv": ("PV/Train", _linked), "pv-bus.csv": ("PV/Bus", _linked)}
    for name, (ep, fn) in jobs.items():
        p = c.root / "official" / name
        if name in have or c.offline or (p.exists() and not c.refresh and time.time() - p.stat().st_mtime < max_age_days * 86400):
            continue
        try:
            save(p, fn(ep, key))
            c.note(f"official/{name}", f"{LTA_API}/{ep}", "official")
            print("fetched official", ep)
        except Exception as e:
            print(f"warning: official {ep} failed ({type(e).__name__} {getattr(e, 'code', '')}); using fallback")


def _shared(c, root):
    """Normalise a shared LTA API cache (index.json + files) into this cache's layout."""
    root, out = Path(root), set()
    if not (root / "index.json").exists():
        print(f"warning: no LTA cache index in {root}")
        return out
    for e in read_json(root / "index.json").get("entries", {}).values():
        ds = e.get("dataset")
        if e.get("status") != "ok" or ds not in SHARED:
            continue
        src, name = root / e["file"], SHARED[ds]
        data = gzip.decompress(src.read_bytes()) if src.suffix == ".gz" else src.read_bytes()
        if name.endswith(".json"):
            body = json.loads(data)
            data = json.dumps(body["value"] if isinstance(body, dict) else body).encode()
        elif name.endswith(".csv") and data[:2] == b"PK":
            with zipfile.ZipFile(io.BytesIO(data)) as z:
                data = z.read(next(n for n in z.namelist() if n.lower().endswith(".csv")))
        save(c.root / "official" / name, data)
        c.meta[f"official/{name}"] = {"url": e.get("endpoint"), "kind": "official", "accessed": (e.get("capturedAt") or "")[:10]}
        write_json(c.root / "sources.json", c.meta)
        out.add(name)
    return out


SHARED = {"gtfs-train": "gtfs-train.zip", "bus-stops": "bus-stops.json", "bus-services": "bus-services.json",
          "bus-routes": "bus-routes.json", "pv-train": "pv-train.csv", "pv-bus": "pv-bus.csv"}


def gather(root, refresh=False, offline=False, lta_cache=None):
    """Returns (paths, meta): resolved input files, official copies preferred."""
    c = Cache(root, refresh, offline)
    have = _shared(c, lta_cache) if lta_cache else set()
    key = os.environ.get("LTA_ACCOUNT_KEY", "").strip()
    if key:
        _official(c, key, have)
    _static(c)
    for k, ds in DGS.items():
        c.get(k + ".geojson", f"https://data.gov.sg/datasets/{ds}/view", "official", lambda ds=ds: _dgs(ds))
    _osm(c)
    _mirror(c, have | {n for n in SHARED.values() if (c.root / "official" / n).exists()})
    names = [*STATIC, *(k + ".geojson" for k in DGS), "osm-transit.osm.pbf", "bus-routes.json", "bus-stops.json",
             "bus-services.json", "bus-services-older.csv", "gtfs-train.zip", "pv-train.csv", "pv-bus.csv", "mrtdown.json"]
    paths, meta = {}, {}
    for n in names:
        rel = f"official/{n}" if (c.root / "official" / n).exists() else n
        if (c.root / rel).exists():
            paths[n] = c.root / rel
            meta[n] = {**c.meta.get(rel, {}), "official": rel.startswith("official/") or c.meta.get(rel, {}).get("kind") == "official"}
    if meta.get("bus-services.json", {}).get("official"):
        paths.pop("bus-services-older.csv", None)
    for n in ("osm-transit.osm.pbf", "gtfs-train.zip", "bus-routes.json", "bus-stops.json"):
        if n not in paths:
            raise SystemExit(f"missing required input {n}")
    return paths, meta
