"""Cached downloads of the open datasets used to fuse building attributes."""
import gzip, json, math, os, shutil, subprocess, sys, time, urllib.error, urllib.parse, urllib.request
from pathlib import Path

import numpy as np
import pyarrow.parquet as pq
import rasterio
from rasterio.enums import Resampling
from rasterio.transform import Affine
from rasterio.warp import reproject

from ..frame import LAT0, LON0, M_PER_DEG_LAT, M_PER_DEG_LON

UA = "geopipe-buildings/1.0 (offline geospatial research pipeline)"
GOV_API = "https://api-open.data.gov.sg/v1/public/api/datasets"
GOV = {  # key: (dataset id, extension)
    "hdb_info": ("d_17f5382f26140b1fdae0ba2ef6239d2f", "csv"),
    "hdb_footprints": ("d_16b157c52ed637edd6ba1232e026258d", "geojson"),
    "hdb_construction": ("d_e4aaf26891bfe398666f7a96fe81a972", "geojson"),
    "ura_landuse": ("d_a8c3546b26712e35021f3a681d0353ae", "geojson"),
    "ura_conserved": ("d_a328030a7344573a34fd92808cb5713c", "geojson"),
    "ura_conservation_area": ("d_71dde3cffb001759a26674bbde7d888b", "geojson"),
    "ura_monument": ("d_fd3080b6a60664d0712f394eae077d79", "geojson"),
    "ura_height": ("d_0720d955bce304046d173d9e2a309652", "geojson"),
    "ura_landed": ("d_70a5a4b67d9171dc0db6f6fd259a3215", "geojson"),
    "ura_subzone": ("d_704b5fbe9ee060fee8c73287ea023668", "geojson"),
    "nea_hawker": ("d_4a086da0a5553be1d89383cd90d07ecd", "geojson"),
    "jtc_buildings": ("d_db12567505086c5319ba8b95ff195ba2", "geojson"),
}
GEM = "https://storage.googleapis.com/climate-and-sustainability/gem-15_v1.1.0"


def http(url, data=None, headers=None, timeout=120, tries=7):
    h = {"User-Agent": UA, **(headers or {})}
    delay = 4
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, data=data, headers=h), timeout=timeout) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code not in (429, 500, 502, 503, 504) or i == tries - 1:
                raise
        except (urllib.error.URLError, TimeoutError, ConnectionError):
            if i == tries - 1:
                raise
        time.sleep(delay)
        delay = min(delay * 2, 60)


def store(path, blob):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = Path(f"{path}.tmp")
    tmp.write_bytes(gzip.compress(blob, 6) if path.suffix == ".gz" else blob)
    os.replace(tmp, path)


def load(path):
    b = Path(path).read_bytes()
    return gzip.decompress(b) if str(path).endswith(".gz") else b


def gov_path(cache, key):
    return Path(cache) / "gov" / f"{key}.{GOV[key][1]}.gz"


def gov_call(url):
    for _ in range(20):
        res = json.loads(http(url))
        if res.get("code") != 24:
            return res
        time.sleep(11)
    raise RuntimeError(f"rate limited: {url}")


def gov(cache, key):
    p = gov_path(cache, key)
    if not p.exists():
        did = GOV[key][0]
        res = gov_call(f"{GOV_API}/{did}/initiate-download")
        url = (res.get("data") or {}).get("url")
        for _ in range(60):
            if url:
                break
            time.sleep(6)
            res = gov_call(f"{GOV_API}/{did}/poll-download")
            url = (res.get("data") or {}).get("url")
        if not url:
            raise RuntimeError(f"download of {key} did not start: {res}")
        store(p, http(url, timeout=600))
        print(f"fetched {key} ({p.stat().st_size // 1024} KB)", flush=True)
        time.sleep(5)
    return load(p)


# ---- bbox-keyed caches: reuse any cached extract that covers the request

def covering(cache, kind, bbox, ext):
    d = Path(cache) / kind
    if d.exists():
        for p in sorted(d.glob(f"*{ext}")):
            try:
                w, s, e, n = (float(v) for v in p.name[: -len(ext)].split("_"))
            except ValueError:
                continue
            if w <= bbox[0] and s <= bbox[1] and e >= bbox[2] and n >= bbox[3]:
                return p, False
    # round outward so nearby reruns hit the same file
    q = 0.02
    w, s = (math.floor(v / q) * q for v in bbox[:2])
    e, n = (math.ceil(v / q) * q for v in bbox[2:])
    d.mkdir(parents=True, exist_ok=True)
    return d / ("_".join(f"{v:.2f}" for v in (w, s, e, n)) + ext), True


def bbox_of(p, ext):
    return tuple(float(v) for v in p.name[: -len(ext)].split("_"))


def overture(cache, bbox, kind="building"):
    p, new = covering(cache, f"overture-{kind.replace('_', '-')}", bbox, ".parquet")
    if new:
        b = ",".join(f"{v}" for v in bbox_of(p, ".parquet"))
        exe = shutil.which("overturemaps") or str(Path(sys.executable).parent / "overturemaps")
        subprocess.run([exe, "download", f"--bbox={b}", "-f", "geoparquet", "-t", kind, "-o", str(p)], check=True)
        meta = Path(f"{p}.state")
        if meta.exists():
            os.replace(meta, p.with_suffix(".state.json"))
    return pq.read_table(p)


WD_QUERY = """
SELECT ?item ?coord ?h ?floors ?inc1 ?inc2 ?style ?gone WHERE {
  ?item wdt:P17 wd:Q334 ; wdt:P625 ?coord .
  OPTIONAL { ?item p:P2048/psn:P2048/wikibase:quantityAmount ?h . }
  OPTIONAL { ?item wdt:P1101 ?floors . }
  OPTIONAL { ?item wdt:P149 ?style . }
  OPTIONAL { ?item wdt:P571 ?inc1 . }
  OPTIONAL { ?item wdt:P1619 ?inc2 . }
  OPTIONAL { ?item wdt:P576 ?gone . }
  FILTER(BOUND(?h) || BOUND(?floors) || BOUND(?style) || BOUND(?inc1) || BOUND(?inc2))
}
"""
WD_META = """
SELECT ?item ?label ?typeLabel ?article WHERE {
  VALUES ?item { %s }
  OPTIONAL { ?item wdt:P31 ?type . ?type rdfs:label ?typeLabel . FILTER(LANG(?typeLabel) = "en") }
  OPTIONAL { ?article schema:about ?item ; schema:isPartOf <https://en.wikipedia.org/> . }
  OPTIONAL { ?item rdfs:label ?label . FILTER(LANG(?label) = "en") }
}
"""


def sparql(q):
    rows = json.loads(http("https://query.wikidata.org/sparql", data=urllib.parse.urlencode({"query": q}).encode(),
                           headers={"Accept": "application/sparql-results+json"}, timeout=90))["results"]["bindings"]
    return [{k: x["value"] for k, x in r.items()} for r in rows]


def wikidata(cache, bbox):
    """Country-wide extract of Wikidata items with height, floors, date or style, filtered to bbox."""
    p = Path(cache) / "wikidata" / "singapore.json.gz"
    if not p.exists():
        rows = [r for r in sparql(WD_QUERY) if "gone" not in r]
        ids = sorted({r[k].rsplit("/", 1)[1] for r in rows for k in ("item", "style") if k in r})
        meta = []
        for i in range(0, len(ids), 400):
            meta += sparql(WD_META % " ".join(f"wd:{q}" for q in ids[i:i + 400]))
        lab = {r["item"]: r["label"] for r in meta if "label" in r}
        for r in rows:
            r["inception"] = r.get("inc2") or r.get("inc1")
            r["styleLabel"] = lab.get(r.get("style"))
        have = {r["item"] for r in rows}
        rows += [r for r in meta if r["item"] in have]
        out = {}
        for r in rows:
            v = {k: x for k, x in r.items() if x}
            qid = v["item"].rsplit("/", 1)[1]
            o = out.setdefault(qid, {"id": qid, "types": [], "styles": []})
            c = v.get("coord", "")
            if c.startswith("Point("):
                o["lon"], o["lat"] = (float(t) for t in c[6:-1].split())
            for k in ("h", "floors"):
                if k in v:
                    o[k] = max(o.get(k, 0), float(v[k]))
            if "inception" in v:
                try:
                    o["year"] = min(o.get("year", 9999), int(v["inception"][:4]))
                except ValueError:
                    pass
            if "label" in v:
                o["label"] = v["label"]
            if "article" in v:
                o["article"] = urllib.parse.unquote(v["article"].rsplit("/wiki/", 1)[1]).replace("_", " ")
            for k, dst in (("typeLabel", "types"), ("styleLabel", "styles")):
                if k in v and v[k] not in o[dst]:
                    o[dst].append(v[k])
        store(p, json.dumps([out[k] for k in sorted(out)]).encode())
    w, s, e, n = bbox
    return [o for o in json.loads(load(p)) if "lon" in o and w <= o["lon"] <= e and s <= o["lat"] <= n]


def wikipedia_raw(cache, title):
    p = Path(cache) / "wikipedia" / (title.replace(" ", "_").replace("/", "_") + ".wiki.gz")
    if not p.exists():
        store(p, http(f"https://en.wikipedia.org/w/index.php?title={urllib.parse.quote(title)}&action=raw"))
    return load(p).decode()


def _sg(v, pos, neg):
    return f"{pos if v >= 0 else neg}{abs(v)}"


def _gem_cell(lon, lat):
    grp = f"{_sg(math.floor(lat / 10) * 10, 'p', 'm')}_{_sg(math.floor(lon / 10) * 10, 'p', 'm')}"
    return f"{GEM}/{grp}/w{_sg(lon, '', 'm')}s{_sg(lat, '', 'm')}"


def ndsm(cache, area, res=7.5):
    """(mean, p95) of GEM-15 DSM minus DTM on a north-up grid in world x/z. Returns (array[2,H,W], minX, minZ, res)."""
    bbox = area.lonlat_bbox()
    p, new = covering(cache, "ndsm", bbox, ".npz")
    if new:
        w, s, e, n = bbox_of(p, ".npz")
        x0, z0 = (w - LON0) * M_PER_DEG_LON, -(n - LAT0) * M_PER_DEG_LAT
        W, H = int((e - w) * M_PER_DEG_LON / res), int((n - s) * M_PER_DEG_LAT / res)
        # destination grid in degrees; rows run north to south like +z
        dst_t = Affine(res / M_PER_DEG_LON, 0, w, 0, -res / M_PER_DEG_LAT, n)
        out = np.full((2, H, W), np.nan, np.float32)
        with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", CPL_VSIL_CURL_ALLOWED_EXTENSIONS=".tif"):
            for lon in range(math.floor(w), math.floor(e) + 1):
                for lat in range(math.floor(s), math.floor(n) + 1):
                    cell = _gem_cell(lon, lat)
                    try:
                        bands = []
                        for kind, idx in (("dsm", [1, 4]), ("dtm", [1])):
                            with rasterio.open(f"/vsicurl/{cell}/{kind}/zall/mosaic.tif") as src:
                                for i in idx:
                                    dst = np.full((H, W), np.nan, np.float32)
                                    reproject(rasterio.band(src, i), dst, dst_transform=dst_t, dst_crs="EPSG:4326",
                                              src_nodata=np.nan, dst_nodata=np.nan, resampling=Resampling.bilinear)
                                    bands.append(dst)
                    except rasterio.errors.RasterioIOError:
                        continue
                    diff = np.stack([bands[0] - bands[2], bands[1] - bands[2]])
                    out = np.where(np.isnan(out), diff, out)
        np.savez_compressed(p, grid=(out * 10).astype(np.float16), origin=np.array([x0, z0, res]))
    z = np.load(p)
    return z["grid"].astype(np.float32) / 10, *[float(v) for v in z["origin"]]
