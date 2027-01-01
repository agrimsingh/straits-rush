"""Cached downloads: data.gov.sg layers and canopy / land-cover rasters."""
import glob, html, json, math, os, re, shutil, tempfile, time, urllib.error, urllib.request, warnings
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import rasterio
from rasterio.warp import Resampling
import shapely
from shapely.geometry import shape as gj_shape

from ..frame import Area
from ..osm import lonlat_to_xz
from .grid import Grid, save_raster, warp

warnings.filterwarnings("ignore", category=rasterio.errors.NotGeoreferencedWarning)
UA = {"User-Agent": "Mozilla/5.0 (geopipe)"}

DGS = {
    "parks": ("d_77d7ec97be83d44f61b85454f844382f", "NParks Parks and Nature Reserves", "National Parks Board"),
    "heritage": ("d_644ff187b6d14d6316f47284a4a6c81f", "Heritage Trees", "National Parks Board"),
    "pcn": ("d_a69ef89737379f231d2ae93fd1c5707f", "Park Connector Loop", "National Parks Board"),
    "tca": ("d_52b9eabe398353bd6acd9aee15b13f72", "Tree Conservation Area", "National Parks Board"),
    "natureways": ("d_af948e3f29cd12bc8b0caea19ae68286", "Nature Ways", "National Parks Board"),
    "heritageroads": ("d_9233bdb05de067c3b3db21b836467a6a", "Heritage Road Green Buffers", "National Parks Board"),
    "nature": ("d_4617a296298180aa9faf2369bc3ff1c9",
               "Master Plan 2025 SDCP Nature Reserve, National Park and Nature Area Boundary", "Urban Redevelopment Authority"),
    "uraparks": ("d_3fad8acbb848e6a3aad053cc438815da", "Master Plan 2025 SDCP Park layer NEW", "Urban Redevelopment Authority"),
}
DROP = re.compile(r"CONTACT|PHONE|TEL$|EMAIL|FMEL_UPD|INC_CRC|HYPERLINK|MORE_INFO", re.I)

META = "https://dataforgood-fb-data.s3.amazonaws.com/forests"
CHM2 = META + "/v2/global/dinov3_global_chm_v2_ml3/chm/{}.tif"
CHM1 = META + "/v1/alsgedi_global_v6_float/chm/{}.tif"
ETH = "https://cO8or7iOe5dT2Rt:x@libdrive.ethz.ch/public.php/webdav/3deg_cogs/ETH_GlobalCanopyHeight_10m_2020_{}_Map.tif"
NCS = "https://ndownloader.figshare.com/files/17280035"
STAC = "https://earth-search.aws.element84.com/v1/search"
ENV = dict(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", GDAL_HTTP_MAX_RETRY="5", GDAL_HTTP_RETRY_DELAY="2",
           CPL_VSIL_CURL_ALLOWED_EXTENSIONS=".tif", GDAL_HTTP_MERGE_CONSECUTIVE_RANGES="YES")


def http(url, body=None, tries=8):
    for i in range(tries):
        try:
            hdr = dict(UA, **({"Content-Type": "application/json"} if body else {}))
            with urllib.request.urlopen(urllib.request.Request(url, body and json.dumps(body).encode(), hdr), timeout=120) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code not in (429, 500, 502, 503, 504) or i == tries - 1:
                raise
        except OSError:
            if i == tries - 1:
                raise
        time.sleep(min(40, 6 * (1.5 ** i)))


def download(url, path):
    tmp = f"{path}.part"
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=300) as r, open(tmp, "wb") as f:
        shutil.copyfileobj(r, f, 1 << 22)
    os.replace(tmp, path)


def props(p):
    out = {k: v for k, v in p.items() if k != "Description"}
    d = p.get("Description")
    if isinstance(d, str):
        for k, v in re.findall(r"<th>(.*?)</th>\s*<td>(.*?)</td>", d, re.S):
            out[k] = html.unescape(v).strip()
    elif isinstance(p.get("DESCRIPTION"), str) and "<th>" in p["DESCRIPTION"]:
        out.pop("DESCRIPTION")
        for k, v in re.findall(r"<th>(.*?)</th>\s*<td>(.*?)</td>", p["DESCRIPTION"], re.S):
            out[k] = html.unescape(v).strip()
    return {k: v for k, v in out.items() if not DROP.search(k)}


def fetch_dgs(key, cache):
    did = DGS[key][0]
    path = Path(cache) / f"{key}.geojson"
    if path.exists():
        return path
    base = f"https://api-open.data.gov.sg/v1/public/api/datasets/{did}/"
    url = (json.loads(http(base + "initiate-download")).get("data") or {}).get("url")
    for _ in range(20):
        if url:
            break
        time.sleep(5)
        url = (json.loads(http(base + "poll-download")).get("data") or {}).get("url")
    if not url:
        raise RuntimeError(f"no download for {key}")
    fc = json.loads(http(url))
    for f in fc["features"]:
        f["properties"] = props(f["properties"] or {})
    if key == "heritage":  # keep only the common name from free text
        for f in fc["features"]:
            m = re.match(r"\s*Common Name\s*:\s*(.+?)(?:\.\s|\.?\s*Found|$)", f["properties"].get("DESCRIPTION") or "")
            f["properties"]["COMMON"] = m.group(1).strip(" .") if m else None
            f["properties"].pop("DESCRIPTION", None)
    Path(f"{path}.tmp").write_text(json.dumps(fc))
    os.replace(f"{path}.tmp", path)
    return path


def load_dgs(key, cache, area: Area, pad=50):
    """[(properties, shapely geometry in world x/z)] intersecting the area."""
    fc = json.loads(fetch_dgs(key, cache).read_text())
    a = area.grow(pad)
    w, s, e, n = a.lonlat_bbox()
    out = []
    for f in fc["features"]:
        if not f.get("geometry"):
            continue
        g = gj_shape(f["geometry"])
        b = g.bounds
        if g.is_empty or b[2] < w or b[0] > e or b[3] < s or b[1] > n:
            continue
        g = lonlat_to_xz(shapely.force_2d(g))
        if not g.is_valid:
            g = shapely.make_valid(g)
        out.append((f["properties"], g))
    return out


def cached_raster(name, cache, grid, build):
    """Reuse any cached raster with the same resolution covering `grid`, else build and cache it."""
    for p in sorted(glob.glob(os.path.join(cache, f"{name}__*.tif"))):
        with rasterio.open(p) as s:
            t = s.tags()
            g = Grid(float(t["x0"]), float(t["z0"]), float(t["res"]), s.width, s.height)
            c, r = (grid.x0 - g.x0) / g.res, (grid.z0 - g.z0) / g.res
            if g.res == grid.res and c == int(c) and r == int(r) and min(c, r) >= 0 and c + grid.w <= g.w and r + grid.h <= g.h:
                return s.read(1, window=rasterio.windows.Window(int(c), int(r), grid.w, grid.h))
    a = build(grid)
    path = os.path.join(cache, f"{name}__{grid.x0:g}_{grid.z0:g}.tif")
    os.replace(save_raster(path, a, grid), path)
    return a


def quadkeys(bbox, z):
    def t(lon, lat):
        n = 2 ** z
        return int((lon + 180) / 360 * n), int((1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n)
    w, s, e, n = bbox
    (x0, y0), (x1, y1) = t(w, n), t(e, s)
    return ["".join(str(((x >> i) & 1) + 2 * ((y >> i) & 1)) for i in range(z - 1, -1, -1))
            for x in range(x0, x1 + 1) for y in range(y0, y1 + 1)]


def mosaic(urls, grid, resampling=Resampling.nearest, **kw):
    out, got = np.zeros(grid.shape, np.uint8), 0
    with rasterio.Env(**ENV):
        for u in urls:
            try:
                s = rasterio.open(u)
            except rasterio.errors.RasterioIOError as e:
                if "404" in str(e) or "does not exist" in str(e):
                    continue
                raise
            with s:
                a = warp(s, grid, resampling, **kw)
            np.maximum(out, np.where(a == 255, 0, a).astype(np.uint8), out=out)
            got += 1
    if not got:
        raise RuntimeError(f"no tiles for {urls}")
    return out


def chm(cache, grid):
    bb = grid.area.lonlat_bbox()
    try:
        return cached_raster("chmv2", cache, grid, lambda g: mosaic([CHM2.format(q) for q in quadkeys(bb, 10)], g)), "meta-chmv2"
    except Exception as e:
        print("CHMv2 unavailable, falling back to CHMv1:", e)
    return cached_raster("chmv1", cache, grid, lambda g: mosaic([CHM1.format(q) for q in quadkeys(bb, 9)], g)), "meta-chmv1"


def eth_tiles(bbox):
    w, s, e, n = bbox
    f = lambda v, a, b: f"{a if v >= 0 else b}{abs(v):0{2 if a == 'N' else 3}d}"
    return [f(la, "N", "S") + f(lo, "E", "W") for la in range(math.floor(s / 3) * 3, math.floor(n / 3) * 3 + 1, 3)
            for lo in range(math.floor(w / 3) * 3, math.floor(e / 3) * 3 + 1, 3)]


def eth(cache, grid):
    bb = grid.area.lonlat_bbox()
    return cached_raster("eth10", cache, grid, lambda g: mosaic([ETH.format(t) for t in eth_tiles(bb)], g))


def ncs(cache, grid):
    w, s, e, n = grid.area.lonlat_bbox()
    if e < 103.5 or w > 104.2 or n < 1.1 or s > 1.5:
        return np.zeros(grid.shape, np.uint8)

    def build(g):
        src = os.environ.get("GREENERY_NCS_TIF")
        with tempfile.TemporaryDirectory() as td:
            if not src:
                src = os.path.join(td, "ncs.tif")
                print("downloading Natural Capital Singapore map (570 MB)")
                download(NCS, src)
            with rasterio.open(src) as ds:
                return warp(ds, g, Resampling.nearest, fill=0, dtype="uint8", overview=max(1, g.res / 0.6), strip=1024)
    return cached_raster("ncs", cache, grid, build)


def ndvi(cache, grid, scenes=10, window="2025-01-01T00:00:00Z/2026-12-31T00:00:00Z"):
    """Cloud-masked median NDVI, stored as uint8 (ndvi+1)*127; 0 = no data."""
    def build(g):
        q = {"collections": ["sentinel-2-l2a"], "bbox": list(g.area.lonlat_bbox()), "datetime": window,
             "query": {"eo:cloud_cover": {"lt": 30}, "s2:nodata_pixel_percentage": {"lt": 20}},
             "sortby": [{"field": "properties.eo:cloud_cover", "direction": "asc"}], "limit": scenes}
        feats = json.loads(http(STAC, q))["features"]
        if not feats:
            raise RuntimeError("no Sentinel-2 scenes")

        def one(f):
            A = f["assets"]
            with rasterio.Env(**ENV):
                b = []
                for k, rs in (("red", Resampling.bilinear), ("nir", Resampling.bilinear), ("scl", Resampling.nearest)):
                    with rasterio.open(A[k]["href"]) as s:
                        b.append(warp(s, g, rs, dtype="float32"))
            off = 0 if f["properties"].get("earthsearch:boa_offset_applied") else 1000 * (float(f["properties"].get("s2:processing_baseline", "4")) >= 4)
            r, n = np.maximum(b[0] - off, 1), np.maximum(b[1] - off, 1)
            v = (n - r) / (n + r)
            v[(b[0] == 0) | ~np.isin(b[2].astype(int), (4, 5, 6, 7))] = np.nan
            return v
        with ThreadPoolExecutor(6) as ex:
            stack = np.stack(list(ex.map(one, feats)))
        with warnings.catch_warnings():
            warnings.simplefilter("ignore", RuntimeWarning)
            m = np.nanmedian(stack, axis=0)
        return np.where(np.isnan(m), 0, np.clip((m + 1) * 127, 1, 255).round()).astype(np.uint8)
    a = cached_raster("ndvi", cache, grid, build)
    return np.where(a == 0, np.nan, a / 127.0 - 1).astype(np.float32)
